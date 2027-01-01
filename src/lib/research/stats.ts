import { mulberry32 } from '../challengers/rng'
import {
  aggregateMetrics,
  logLoss,
  multiclassBrier,
  soleAccuracy,
  type AggregateMetrics,
} from '../predictions/metrics'
import { fitPlatt, logit } from '../predictions/calibration'

export const RESEARCH_BOOTSTRAP_SEED = 20261231
export const RESEARCH_BOOTSTRAP_REPLICATES = 2000

export type ScoredProbability = {
  probabilities: number[]
  actualIndex: number
}

export type MetricSummary = {
  n: number
  logLoss: number | null
  brier: number | null
  accuracy: number | null
}

export type Interval = {
  estimate: number
  low: number
  high: number
  replicates: number
  seed: number
}

export type CalibrationFit = {
  intercept: number
  slope: number
}

export type ReliabilityBin = {
  label: string
  lower: number
  upper: number
  count: number
  meanPredicted: number | null
  observed: number | null
}

function quantileType7(sorted: number[], p: number): number {
  if (sorted.length === 0) return Number.NaN
  if (sorted.length === 1) return sorted[0]
  const index = (sorted.length - 1) * p
  const lower = Math.floor(index)
  const upper = Math.ceil(index)
  if (lower === upper) return sorted[lower]
  const weight = index - lower
  return sorted[lower] * (1 - weight) + sorted[upper] * weight
}

export function summarise(rows: ScoredProbability[]): MetricSummary {
  const metrics: AggregateMetrics = aggregateMetrics(rows)
  return {
    n: metrics.counted,
    logLoss: metrics.logLoss,
    brier: metrics.brier,
    accuracy: metrics.accuracy,
  }
}

export function rowLogLoss(row: ScoredProbability): number {
  return logLoss(row.probabilities, row.actualIndex)
}

export function rowBrier(row: ScoredProbability): number {
  return multiclassBrier(row.probabilities, row.actualIndex)
}

export function rowHit(row: ScoredProbability): number {
  return soleAccuracy(row.probabilities, row.actualIndex)
}

export function mean(values: number[]): number | null {
  if (values.length === 0) return null
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

/** Paired bootstrap of mean(left − right). Positive means left is larger. */
export function pairedMeanDifference(
  left: number[],
  right: number[],
  replicates = RESEARCH_BOOTSTRAP_REPLICATES,
  seed = RESEARCH_BOOTSTRAP_SEED,
): Interval {
  if (left.length !== right.length) throw new Error('Paired bootstrap needs equal lengths.')
  if (left.length === 0) throw new Error('Paired bootstrap needs at least one pair.')
  const diffs = left.map((value, index) => value - right[index])
  const estimate = mean(diffs) ?? 0
  const random = mulberry32(seed)
  const samples: number[] = []
  for (let replicate = 0; replicate < replicates; replicate += 1) {
    let total = 0
    for (let draw = 0; draw < diffs.length; draw += 1) {
      total += diffs[Math.floor(random() * diffs.length)]
    }
    samples.push(total / diffs.length)
  }
  samples.sort((a, b) => a - b)
  return {
    estimate,
    low: quantileType7(samples, 0.025),
    high: quantileType7(samples, 0.975),
    replicates,
    seed,
  }
}

/**
 * Cox calibration: logit(P(Y=1)) = intercept + slope × logit(p).
 * Slope 1 and intercept 0 is perfect. Slope below 1 is overconfidence.
 */
export function calibrationSlope(probabilities: number[], labels: number[]): CalibrationFit {
  const fit = fitPlatt(probabilities, labels)
  return { intercept: fit.a, slope: fit.b }
}

export function favouriteProbability(probabilities: number[]): { index: number; probability: number } {
  let index = 0
  probabilities.forEach((probability, candidate) => {
    if (probability > probabilities[index]) index = candidate
  })
  return { index, probability: probabilities[index] }
}

export function reliability(
  rows: { predicted: number; hit: number }[],
  bins = 10,
): ReliabilityBin[] {
  const out: ReliabilityBin[] = []
  for (let index = 0; index < bins; index += 1) {
    out.push({
      label: `${(index / bins).toFixed(1)}–${((index + 1) / bins).toFixed(1)}`,
      lower: index / bins,
      upper: (index + 1) / bins,
      count: 0,
      meanPredicted: null,
      observed: null,
    })
  }
  const sums = out.map(() => ({ predicted: 0, hit: 0 }))
  for (const row of rows) {
    const clamped = Math.min(0.999999, Math.max(0, row.predicted))
    const index = Math.min(bins - 1, Math.floor(clamped * bins))
    out[index].count += 1
    sums[index].predicted += row.predicted
    sums[index].hit += row.hit
  }
  for (let index = 0; index < out.length; index += 1) {
    if (out[index].count === 0) continue
    out[index].meanPredicted = sums[index].predicted / out[index].count
    out[index].observed = sums[index].hit / out[index].count
  }
  return out
}

export function expectedCalibrationError(bins: ReliabilityBin[]): number | null {
  const counted = bins.reduce((sum, bin) => sum + bin.count, 0)
  if (counted === 0) return null
  let total = 0
  for (const bin of bins) {
    if (bin.count === 0 || bin.meanPredicted == null || bin.observed == null) continue
    total += bin.count * Math.abs(bin.meanPredicted - bin.observed)
  }
  return total / counted
}

export function clipProbability(probability: number, floor = 1e-6): number {
  return Math.min(1 - floor, Math.max(floor, probability))
}

export function binaryFromLogit(value: number): number[] {
  const probability = 1 / (1 + Math.exp(-value))
  const clipped = clipProbability(probability)
  return [clipped, 1 - clipped]
}

export function impliedLogit(probability: number): number {
  return logit(probability)
}

export function coin(classes: number): number[] {
  return Array.from({ length: classes }, () => 1 / classes)
}
