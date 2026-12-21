import { CALIBRATION_PATH } from '../monitoring/paths'
import type { ForecastSnapshot } from './bake'
import snapshot from './public-data.json'

/** The baked forecast snapshot. Regenerate with `npm run bake:forecasts`. */
export const FORECASTS = snapshot as unknown as ForecastSnapshot

export const FORECAST_DISCLAIMER = 'For demonstration only, not betting advice. 18+ if you gamble.'
export const BEGAMBLEAWARE_URL = 'https://www.begambleaware.org/'

/** Pages that show model probabilities or forecast scores. Each carries the disclaimer. */
export const FORECAST_PAGE_PATHS = [
  '/predictions',
  '/predictions/cricket',
  '/predictions/chess',
  '/predictions/model-card',
  '/methodology/forecasting',
  '/methodology/backtests',
  CALIBRATION_PATH,
  '/try-it-live',
] as const

export function fixed(value: number | null | undefined, digits = 3): string {
  return typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) : '—'
}

export function pct(value: number | null | undefined, digits = 1): string {
  return typeof value === 'number' && Number.isFinite(value) ? `${(value * 100).toFixed(digits)}%` : '—'
}

export function count(value: number): string {
  return value.toLocaleString('en-GB')
}
