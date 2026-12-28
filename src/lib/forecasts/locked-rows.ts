import { FORECASTS } from '@/lib/forecasts/public'
import {
  sortResultRowsNewestFirst,
  toResultRows,
  unscoredDrawIds,
  type ForecastSport,
  type LockedForecast,
  type ResultRow,
} from '@/lib/forecasts/results-table'
import { loadTestDrawRecords } from '@/lib/forecasts/unscored-draws'

export const FORECAST_SPORTS = ['cricket', 'chess'] as const
export type { ForecastSport }

type SnapshotLocked = (typeof FORECASTS.locked)[number]

export function isForecastSport(value: string): value is ForecastSport {
  return (FORECAST_SPORTS as readonly string[]).includes(value)
}

export function lockedForecasts(sport?: ForecastSport): SnapshotLocked[] {
  return sport ? FORECASTS.locked.filter((row) => row.sport === sport) : [...FORECASTS.locked]
}

function asLockedForecast(row: SnapshotLocked): LockedForecast {
  return {
    id: row.id,
    sport: row.sport,
    fixture: row.fixture,
    event: row.event,
    format: row.format,
    venue: row.venue,
    startsAt: row.startsAt,
    modelVersion: row.modelVersion,
    probabilities: row.probabilities,
    evaluation: row.evaluation
      ? { correct: row.evaluation.correct, logLoss: row.evaluation.logLoss, brier: row.evaluation.brier }
      : null,
  }
}

/** Locked forecast rows for the public tables, newest match first. Pass a sport to keep that sport only. */
export function forecastResultRows(sport?: ForecastSport): ResultRow[] {
  const locked = lockedForecasts().map(asLockedForecast)
  const rows = sortResultRowsNewestFirst(toResultRows(locked, unscoredDrawIds(locked, loadTestDrawRecords())))
  return sport ? rows.filter((row) => row.sport === sport) : rows
}

export function sportForecastPath(sport: ForecastSport): `/predictions/${ForecastSport}` {
  return `/predictions/${sport}`
}
