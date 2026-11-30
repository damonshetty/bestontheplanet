import { readFile } from 'node:fs/promises'
import path from 'node:path'

/**
 * The forecast service's public snapshot (services/forecast/snapshot/public.json),
 * trimmed to what the service's /forecasts/upcoming route returns. The players in
 * it are the service's synthetic test fixture, not real people.
 */
export type ServiceForecast = {
  matchId: string
  sport: string
  startsAt: string
  lockedAt: string
  modelName: string
  modelVersion: string
  sideA: string
  sideB: string
  outcomes: { id: string; probability: number }[]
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
      modelName: row.modelName,
      modelVersion: row.modelVersion,
      sideA: row.sideA,
      sideB: row.sideB,
      outcomes: row.outcomes.map((outcome) => ({ id: outcome.id, probability: outcome.probability })),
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
