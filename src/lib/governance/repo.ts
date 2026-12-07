import { readFileSync } from 'node:fs'
import path from 'node:path'

const cache = new Map<string, unknown>()

/** Repository root. Tests and the Next server both start here. */
export function repoRoot(): string {
  return process.cwd()
}

export function readRepoText(relativePath: string): string {
  return readFileSync(path.join(repoRoot(), relativePath), 'utf8')
}

export function readRepoJson<T>(relativePath: string): T {
  const hit = cache.get(relativePath)
  if (hit) return hit as T
  const parsed = JSON.parse(readRepoText(relativePath)) as T
  cache.set(relativePath, parsed)
  return parsed
}

export const NOT_YET_MEASURED = 'not yet measured'

export type MetricSource = {
  file: string
  command: string
  commit: string
  /** Date stored in the report. Not the date this page was rendered. */
  date: string
  detail: string
}

export type MeasuredMetric = {
  status: 'measured'
  label: string
  counted: number
  accuracy: number
  brier: number
  logLoss: number
  source: MetricSource
  /** Calibration rows print the JSON numbers. Other rows keep the short display. */
  unrounded?: boolean
  ece?: number
  logLossGain?: number | null
  meetsMargin?: boolean | null
}

export type UnmeasuredMetric = {
  status: 'not_yet_measured'
  label: string
  reason: string
}

export type CardMetric = MeasuredMetric | UnmeasuredMetric

export function measured(
  label: string,
  row: { counted: number; accuracy: number; brier: number; logLoss: number; note?: string },
  source: Omit<MetricSource, 'detail'> & { detail?: string },
): MeasuredMetric {
  for (const key of ['counted', 'accuracy', 'brier', 'logLoss'] as const) {
    if (typeof row[key] !== 'number' || !Number.isFinite(row[key])) {
      throw new Error(`${source.file} ${label} is missing a finite ${key}`)
    }
  }
  return {
    status: 'measured',
    label,
    counted: row.counted,
    accuracy: row.accuracy,
    brier: row.brier,
    logLoss: row.logLoss,
    source: { ...source, detail: source.detail ?? row.note ?? '' },
  }
}

export function notMeasured(label: string, reason: string): UnmeasuredMetric {
  return { status: 'not_yet_measured', label, reason }
}
