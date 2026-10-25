import type { EnginePerson, EngineResult, ScoringConfig } from '../scoring/types'
import { backtestHistory } from './backtest'
import type { AggregateMetrics } from './metrics'

export type TuneCandidate = {
  kFactor: number
  decayHalfLifeMonths: number
  recentWeightFactor: number
}

export type TuneResult = {
  current: { candidate: TuneCandidate; train: AggregateMetrics; heldOut: AggregateMetrics }
  best: { candidate: TuneCandidate; train: AggregateMetrics; heldOut: AggregateMetrics }
  improved: boolean
  trainDates: string[]
  heldOutDates: string[]
}

const IMPROVEMENT = 1e-9

/** The grid `npm run retune` searches. Held-out log loss decides; a tie keeps the current model. */
export const DEFAULT_TUNE_GRID: {
  kFactor: number[]
  decayHalfLifeMonths: number[]
  recentWeightFactor: number[]
} = {
  kFactor: [16, 24, 32],
  decayHalfLifeMonths: [4, 6, 9],
  recentWeightFactor: [0.8, 1, 1.25],
}

/** Job rule: ignore a one-event wobble and any held-out gain under 0.01 log loss. */
export function promotionAllowed(input: { improved: boolean; heldOutCount: number; gain: number }): boolean {
  return input.improved && input.heldOutCount >= 2 && input.gain >= 0.01
}

export function withCandidate(config: ScoringConfig, candidate: TuneCandidate): ScoringConfig {
  return {
    ...config,
    decayHalfLifeMonths: candidate.decayHalfLifeMonths,
    elo: { ...config.elo, kFactor: candidate.kFactor },
    forecast: { recentWeightFactor: candidate.recentWeightFactor },
  }
}

/** `0.2.0-draft` becomes `0.2.1-draft`. A label without three numeric parts gets a `-next` suffix. */
export function nextVersionLabel(current: string): string {
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(current)
  if (!match) return `${current}-next`
  const draft = current.includes('draft') ? '-draft' : ''
  return `${match[1]}.${match[2]}.${Number(match[3]) + 1}${draft}`
}

export function currentCandidate(config: ScoringConfig): TuneCandidate {
  return {
    kFactor: config.elo.kFactor,
    decayHalfLifeMonths: config.decayHalfLifeMonths,
    recentWeightFactor: config.forecast?.recentWeightFactor ?? 1,
  }
}

function sameCandidate(left: TuneCandidate, right: TuneCandidate): boolean {
  return (
    left.kFactor === right.kFactor &&
    left.decayHalfLifeMonths === right.decayHalfLifeMonths &&
    left.recentWeightFactor === right.recentWeightFactor
  )
}

function distance(candidate: TuneCandidate, current: TuneCandidate): number {
  return (
    Math.abs(candidate.kFactor - current.kFactor) / Math.max(1, current.kFactor) +
    Math.abs(candidate.decayHalfLifeMonths - current.decayHalfLifeMonths) / Math.max(0.1, current.decayHalfLifeMonths) +
    Math.abs(candidate.recentWeightFactor - current.recentWeightFactor) / Math.max(0.1, current.recentWeightFactor)
  )
}

/**
 * Grid search over K, decay half-life and the recent-form blend.
 * The grid is scored walk-forward on the training dates only.
 * A candidate becomes the challenger only when its held-out log loss is lower
 * than the current parameters. A tie keeps the current model.
 */
export function retuneParameters(input: {
  config: ScoringConfig
  people: EnginePerson[]
  results: EngineResult[]
  grid: { kFactor: number[]; decayHalfLifeMonths: number[]; recentWeightFactor: number[] }
  holdoutFraction?: number
  onProgress?: (update: { index: number; total: number; candidate: TuneCandidate }) => void
}): TuneResult {
  const dates = [...new Set(input.results.map((result) => result.eventDate))].sort()
  const fraction = input.holdoutFraction ?? 0.25
  const holdoutCount = Math.max(1, Math.round(dates.length * fraction))
  const current = currentCandidate(input.config)
  const empty = backtestHistory({ config: input.config, people: input.people, results: [] })
  if (dates.length < 2 || holdoutCount >= dates.length) {
    const report = { candidate: current, train: empty, heldOut: empty }
    return { current: report, best: report, improved: false, trainDates: dates, heldOutDates: [] }
  }
  const heldOutDates = dates.slice(-holdoutCount)
  const trainDates = dates.slice(0, -holdoutCount)
  const trainDateSet = new Set(trainDates)
  const heldOutDateSet = new Set(heldOutDates)
  const trainResults = input.results.filter((result) => trainDateSet.has(result.eventDate))

  const candidates: TuneCandidate[] = []
  for (const kFactor of input.grid.kFactor) {
    for (const decayHalfLifeMonths of input.grid.decayHalfLifeMonths) {
      for (const recentWeightFactor of input.grid.recentWeightFactor) {
        candidates.push({ kFactor, decayHalfLifeMonths, recentWeightFactor })
      }
    }
  }
  if (!candidates.some((candidate) => sameCandidate(candidate, current))) candidates.push(current)

  const scored: { candidate: TuneCandidate; train: AggregateMetrics }[] = []
  for (let index = 0; index < candidates.length; index += 1) {
    const candidate = candidates[index]
    input.onProgress?.({ index, total: candidates.length, candidate })
    const config = withCandidate(input.config, candidate)
    const train = backtestHistory({ config, people: input.people, results: trainResults })
    scored.push({ candidate, train })
  }
  scored.sort((a, b) => {
    const aLoss = a.train.logLoss ?? Number.POSITIVE_INFINITY
    const bLoss = b.train.logLoss ?? Number.POSITIVE_INFINITY
    if (aLoss !== bLoss) return aLoss - bLoss
    const gap = distance(a.candidate, current) - distance(b.candidate, current)
    if (gap !== 0) return gap
    return a.candidate.kFactor - b.candidate.kFactor
  })
  const selected = scored[0]
  const bestConfig = withCandidate(input.config, selected.candidate)
  const currentConfig = withCandidate(input.config, current)
  const bestHeldOut = backtestHistory({
    config: bestConfig,
    people: input.people,
    results: input.results,
    scoreDates: heldOutDateSet,
  })
  const currentHeldOut = backtestHistory({
    config: currentConfig,
    people: input.people,
    results: input.results,
    scoreDates: heldOutDateSet,
  })
  const currentTrain = scored.find((row) => sameCandidate(row.candidate, current))?.train ?? empty
  const improved =
    !sameCandidate(selected.candidate, current) &&
    bestHeldOut.logLoss != null &&
    currentHeldOut.logLoss != null &&
    bestHeldOut.logLoss < currentHeldOut.logLoss - IMPROVEMENT
  return {
    current: { candidate: current, train: currentTrain, heldOut: currentHeldOut },
    best: { candidate: selected.candidate, train: selected.train, heldOut: bestHeldOut },
    improved,
    trainDates,
    heldOutDates,
  }
}
