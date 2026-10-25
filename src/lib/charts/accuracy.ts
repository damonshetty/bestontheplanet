import type { CalibrationBucket } from '../predictions/metrics'

export type AccuracyPoint = {
  date: string
  label: string
  correct: boolean
  n: number
  cumulative: number
}

/** Running hit rate in date order. A tie that was not counted as a hit stays a miss. */
export function cumulativeAccuracy(rows: { date: string; label: string; correct: boolean }[]): AccuracyPoint[] {
  const ordered = [...rows].sort((a, b) => a.date.localeCompare(b.date) || a.label.localeCompare(b.label))
  let hits = 0
  return ordered.map((row, index) => {
    if (row.correct) hits += 1
    const n = index + 1
    return { date: row.date, label: row.label, correct: row.correct, n, cumulative: hits / n }
  })
}

export type CalibrationPoint = {
  label: string
  predicted: number
  observed: number
  count: number
}

export function calibrationPoints(buckets: CalibrationBucket[]): CalibrationPoint[] {
  return buckets.flatMap((bucket) => {
    if (bucket.count === 0 || bucket.meanPredicted == null || bucket.observed == null) return []
    return [{ label: bucket.label, predicted: bucket.meanPredicted, observed: bucket.observed, count: bucket.count }]
  })
}
