/**
 * Calibration and drift metrics for locked forecasts.
 *
 * Brier, log loss and the ten probability bins stay in `src/lib/predictions/metrics.ts`.
 * This file adds the rolling windows and the population stability index.
 * The same definitions are in `services/forecast` `Drift.cs`.
 *
 * Population stability index (PSI), usual credit-risk thresholds:
 * - below 0.10: no significant shift
 * - from 0.10 up to but not including 0.25: moderate shift, recorded, no issue
 * - 0.25 or above: large shift
 *
 * PSI = sum (recentShare - referenceShare) * ln(recentShare / referenceShare).
 * The reference share is the training window. The recent share is the later window.
 *
 * Numeric bins are deciles of the reference (training) window only. Those cuts are
 * applied unchanged to the recent window. A recent value below the first cut, or
 * on and above the last cut, stays in the end bins. An empty bin is kept.
 * A bin share below 0.0001 is raised to 0.0001 before the logarithm, so an empty
 * bin is defined. Shares are not renormalised after that floor.
 *
 * The recent window has a per-sport minimum before PSI can open an issue.
 * Cricket needs 30 recent rows, the same floor as before. Chess needs 200.
 * Below that minimum the feature is insufficient data: the count is reported
 * and it does not alert. The reference window still needs 30 rows for every sport.
 *
 * Rolling Brier is the mean of the last 30 or last 90 resolved forecasts, oldest
 * first. The window is complete only when that many forecasts have resolved.
 * It alerts when a complete window is greater than the published walk-forward
 * Brier for that model by more than 0.05. Equal to the baseline plus 0.05 does
 * not alert. Lower is better.
 */

export const PSI_STABLE_BELOW = 0.1
export const PSI_ALERT_AT = 0.25
export const PSI_SHARE_FLOOR = 0.0001
/** Reference window, every sport. Cricket's recent window uses this same 30. */
export const PSI_MINIMUM_EACH_WINDOW = 30
/** Recent-window minimum before PSI can alert. Cricket stays at 30. Chess needs 200. */
export const PSI_RECENT_MINIMUM = {
  cricket: PSI_MINIMUM_EACH_WINDOW,
  chess: 200,
} as const

export type PsiSport = keyof typeof PSI_RECENT_MINIMUM
export const NUMERIC_BINS = 10
export const RECENT_DAYS = 90
export const ROLLING_WINDOWS = [30, 90] as const
export const BRIER_ALERT_MARGIN = 0.05

export type PsiBand = 'stable' | 'moderate' | 'shift'

export type RollingMean = {
  counted: number
  complete: boolean
  mean: number | null
}

/** Inclusive calendar window of `days` ending on `endDate` (`YYYY-MM-DD`). */
export function inclusiveStart(endDate: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(endDate)
  if (!match || days < 1) throw new Error(`Expected a calendar date and a positive length, received "${endDate}".`)
  const utc = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) - (days - 1) * 86_400_000
  return new Date(utc).toISOString().slice(0, 10)
}

export function psiBand(psi: number): PsiBand {
  if (psi < PSI_STABLE_BELOW) return 'stable'
  if (psi < PSI_ALERT_AT) return 'moderate'
  return 'shift'
}

/**
 * Interior quantile cuts of a sorted ascending sample.
 * Cut i is the value at index floor(i * n / bins), and a cut that repeats the
 * previous cut is dropped so tied values do not open an empty bin.
 */
export function quantileEdges(sortedAscending: number[], bins = NUMERIC_BINS): number[] {
  if (bins < 2) throw new Error('PSI needs at least two bins before edges are cut.')
  const edges: number[] = []
  for (let index = 1; index < bins; index += 1) {
    const at = Math.min(sortedAscending.length - 1, Math.floor((index * sortedAscending.length) / bins))
    const value = sortedAscending[at]
    if (value == null) continue
    if (edges.length === 0 || value > edges[edges.length - 1]!) edges.push(value)
  }
  return edges
}

/** Bin 0 is below the first edge. The last bin is the last edge and everything above it. */
export function assignBin(value: number, edges: number[]): number {
  let index = 0
  while (index < edges.length && value >= edges[index]!) index += 1
  return index
}

export function numericBinCounts(reference: number[], recent: number[], bins = NUMERIC_BINS): {
  edges: number[]
  reference: number[]
  recent: number[]
} {
  const edges = quantileEdges([...reference].sort((left, right) => left - right), bins)
  const width = edges.length + 1
  const referenceCounts = Array.from({ length: width }, () => 0)
  const recentCounts = Array.from({ length: width }, () => 0)
  for (const value of reference) referenceCounts[assignBin(value, edges)] += 1
  for (const value of recent) recentCounts[assignBin(value, edges)] += 1
  return { edges, reference: referenceCounts, recent: recentCounts }
}

export function categoricalBinCounts(reference: string[], recent: string[]): {
  keys: string[]
  reference: number[]
  recent: number[]
} {
  const keys = [...new Set([...reference, ...recent])].sort()
  const tally = (rows: string[]) => keys.map((key) => rows.filter((row) => row === key).length)
  return { keys, reference: tally(reference), recent: tally(recent) }
}

/** Null when either window has no rows. Lengths must match. */
export function populationStability(reference: number[], recent: number[]): number | null {
  if (reference.length !== recent.length || reference.length === 0) return null
  const referenceTotal = reference.reduce((sum, count) => sum + count, 0)
  const recentTotal = recent.reduce((sum, count) => sum + count, 0)
  if (referenceTotal <= 0 || recentTotal <= 0) return null
  let psi = 0
  for (let index = 0; index < reference.length; index += 1) {
    const expected = Math.max(reference[index]! / referenceTotal, PSI_SHARE_FLOOR)
    const actual = Math.max(recent[index]! / recentTotal, PSI_SHARE_FLOOR)
    psi += (actual - expected) * Math.log(actual / expected)
  }
  return psi
}

export function psiShouldAlert(input: {
  psi: number | null
  referenceCount: number
  recentCount: number
  /** Recent-window minimum. Defaults to cricket's 30. Chess passes 200. */
  minimumRecent?: number
}): boolean {
  const minimumRecent = input.minimumRecent ?? PSI_RECENT_MINIMUM.cricket
  if (input.psi == null || !Number.isFinite(input.psi)) return false
  if (input.referenceCount < PSI_MINIMUM_EACH_WINDOW || input.recentCount < minimumRecent) return false
  return input.psi >= PSI_ALERT_AT
}

/** `oldestFirst` is date order. The mean uses the tail of `window` rows. */
export function rollingMean(oldestFirst: number[], window: number): RollingMean {
  if (window < 1) throw new Error('A rolling window needs at least one forecast.')
  if (oldestFirst.length === 0) return { counted: 0, complete: false, mean: null }
  const slice = oldestFirst.slice(-window)
  const mean = slice.reduce((sum, value) => sum + value, 0) / slice.length
  return { counted: slice.length, complete: oldestFirst.length >= window, mean }
}

/**
 * True when the rolling mean is strictly greater than baseline + margin.
 * An incomplete window does not alert. Missing numbers do not alert.
 */
export function brierWorseThanBaseline(input: {
  mean: number | null
  complete: boolean
  baseline: number | null
  margin?: number
}): boolean {
  const margin = input.margin ?? BRIER_ALERT_MARGIN
  if (!input.complete || input.mean == null || input.baseline == null) return false
  if (!Number.isFinite(input.mean) || !Number.isFinite(input.baseline)) return false
  return input.mean > input.baseline + margin
}
