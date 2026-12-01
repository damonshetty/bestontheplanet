import { readFile } from 'node:fs/promises'
import path from 'node:path'

/**
 * The forecast service's public snapshot (services/forecast/snapshot/public.json).
 * The rows are the locked cricket forecasts the site publishes. Probabilities only.
 */
export type ServiceForecast = {
  matchId: string
  sport: string
  startsAt: string
  lockedAt: string
  status: string
  modelName: string
  modelVersion: string
  fixture: string | null
  format: string | null
  venue: string | null
  sideA: string
  sideB: string
  outcomes: { id: string; probability: number }[]
  correct: boolean | null
}

export type ServiceSnapshot = {
  generatedAt: string
  publication: string
  containsBookmakerOdds: boolean
  disclaimer: string
  disclaimerUrl: string
  upcoming: ServiceForecast[]
  calibration: { sport: string; modelName: string; counted: number; accuracy: number; brier: number; logLoss: number }[]
}

export async function loadServiceSnapshot(): Promise<ServiceSnapshot> {
  const file = path.join(process.cwd(), 'services', 'forecast', 'snapshot', 'public.json')
  const parsed = JSON.parse(await readFile(file, 'utf8')) as ServiceSnapshot & { upcoming: (ServiceForecast & Record<string, unknown>)[] }
  if (parsed.containsBookmakerOdds !== false) throw new Error('The forecast snapshot must not contain prices.')
  return {
    generatedAt: parsed.generatedAt,
    publication: parsed.publication,
    containsBookmakerOdds: false,
    disclaimer: parsed.disclaimer,
    disclaimerUrl: parsed.disclaimerUrl,
    upcoming: parsed.upcoming.map((row) => ({
      matchId: row.matchId,
      sport: row.sport,
      startsAt: row.startsAt,
      lockedAt: row.lockedAt,
      status: row.status,
      modelName: row.modelName,
      modelVersion: row.modelVersion,
      fixture: row.fixture ?? null,
      format: row.format ?? null,
      venue: row.venue ?? null,
      sideA: row.sideA,
      sideB: row.sideB,
      outcomes: row.outcomes.map((outcome) => ({ id: outcome.id, probability: outcome.probability })),
      correct: typeof row.correct === 'boolean' ? row.correct : null,
    })),
    calibration: parsed.calibration.map((row) => ({
      sport: row.sport,
      modelName: row.modelName,
      counted: row.counted,
      accuracy: row.accuracy,
      brier: row.brier,
      logLoss: row.logLoss,
    })),
  }
}

/** Where the static copy serves the baked /forecasts/upcoming answer. */
export const BAKED_UPCOMING_PATH = '/forecast-data/upcoming.json'
