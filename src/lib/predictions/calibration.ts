import { aggregateMetrics, calibrationBuckets, logLoss, type CalibrationBucket } from './metrics'
import { promotionAllowed } from './tune'

/**
 * Post-hoc calibration of a champion's probabilities.
 *
 * The fit for a match uses only scored matches with a strictly earlier calendar
 * date. Matches on the same date share one fit and do not train each other.
 * That is the same pre-match cutoff the walk-forward ratings use (`dayBefore`).
 * The window is expanding: every earlier scored match stays in the fit.
 * A new date refits; the fit is not carried across dates without a refit.
 */

const FLOOR = 1e-15
const LOGIT_CLIP = 1e-6
const PLATT_BOUND = 30
const TEMPERATURE_MIN = 0.05
const TEMPERATURE_MAX = 20

export const CALIBRATION_PROTOCOL = {
  window: 'expanding',
  informationSet:
    'Scored matches whose calendar date is strictly earlier than the match being predicted. Matches on the same date do not train each other.',
  minMatches: 200,
  minPerClass: 20,
  refit: 'Once per distinct match date, and only when the training prefix meets the warm-up. Every match on that date shares the fit.',
  logitClip: LOGIT_CLIP,
  probabilityFloor: FLOOR,
  plattBound: PLATT_BOUND,
  temperatureMin: TEMPERATURE_MIN,
  temperatureMax: TEMPERATURE_MAX,
  eceBins: 10,
  eceScheme: 'equal-width',
  eceOn:
    'Highest outcome probability (the favourite). Bins are calibrationBuckets: 10 equal-width bins on [0, 1], the last bin includes 1. ECE is the count-weighted mean absolute gap between mean predicted and observed. Empty bins add nothing.',
  bootstrapReplicates: 2000,
  bootstrapSeed: 20261206,
  bootstrapInterval: 'Hyndman-Fan type 7 percentile, 2.5% and 97.5%, paired by match',
  margin: 0.01,
  minimumCount: 2,
  improvementEpsilon: 1e-9,
} as const

export type CalibrationMatch = {
  id: string
  date: string
  probabilities: number[]
  actualIndex: number
}

export type PlattModel = { a: number; b: number }
export type IsotonicModel = { x: number[]; y: number[] }

export type WalkOptions = {
  minMatches: number
  minPerClass: number
  /** When true, each scored row keeps the training ids. The study run leaves this off. */
  audit?: boolean
}

const DATE = /^\d{4}-\d{2}-\d{2}$/

export function logit(probability: number): number {
  const clipped = Math.min(1 - LOGIT_CLIP, Math.max(LOGIT_CLIP, probability))
  return Math.log(clipped / (1 - clipped))
}

export function sigmoid(value: number): number {
  if (value >= 0) {
    const z = Math.exp(-value)
    return 1 / (1 + z)
  }
  const z = Math.exp(value)
  return z / (1 + z)
}

/**
 * Logistic regression of a 0/1 label on the logit. Unpenalised Newton on the
 * negative log likelihood, starting at the identity map (a = 0, b = 1).
 * A step that does not lower the loss is halved. Parameters are kept inside
 * ±PLATT_BOUND so a separated sample cannot run off to infinity.
 * If every logit is the same, b is unidentified and the fit is the base rate.
 */
export function fitPlatt(probabilities: number[], labels: number[]): PlattModel {
  if (probabilities.length !== labels.length) throw new Error('Platt inputs differ in length.')
  const z = probabilities.map((probability) => logit(probability))
  const n = z.length
  if (n === 0) return { a: 0, b: 1 }
  let zMin = Infinity
  let zMax = -Infinity
  let positives = 0
  for (let index = 0; index < n; index += 1) {
    if (z[index] < zMin) zMin = z[index]
    if (z[index] > zMax) zMax = z[index]
    positives += labels[index]
  }
  if (zMax - zMin < 1e-8) {
    const rate = Math.min(1 - LOGIT_CLIP, Math.max(LOGIT_CLIP, positives / n))
    return { a: logit(rate), b: 0 }
  }
  let a = 0
  let b = 1
  const loss = (intercept: number, slope: number) => {
    let total = 0
    for (let index = 0; index < n; index += 1) {
      const probability = sigmoid(intercept + slope * z[index])
      total += labels[index] === 1 ? -Math.log(Math.max(probability, FLOOR)) : -Math.log(Math.max(1 - probability, FLOOR))
    }
    return total
  }
  for (let iteration = 0; iteration < 50; iteration += 1) {
    let g0 = 0
    let g1 = 0
    let h00 = 0
    let h01 = 0
    let h11 = 0
    for (let index = 0; index < n; index += 1) {
      const probability = sigmoid(a + b * z[index])
      const weight = probability * (1 - probability)
      const residual = probability - labels[index]
      g0 += residual
      g1 += residual * z[index]
      h00 += weight
      h01 += weight * z[index]
      h11 += weight * z[index] * z[index]
    }
    const determinant = h00 * h11 - h01 * h01
    if (!(determinant > 1e-18)) break
    const stepA = (h11 * g0 - h01 * g1) / determinant
    const stepB = (h00 * g1 - h01 * g0) / determinant
    if (Math.abs(stepA) < 1e-12 && Math.abs(stepB) < 1e-12) break
    const base = loss(a, b)
    let scale = 1
    let improved = false
    let nextA = a
    let nextB = b
    for (let line = 0; line < 30; line += 1) {
      nextA = a - scale * stepA
      nextB = b - scale * stepB
      if (Math.abs(nextA) > PLATT_BOUND || Math.abs(nextB) > PLATT_BOUND) {
        scale *= 0.5
        continue
      }
      if (loss(nextA, nextB) <= base + 1e-12) {
        improved = true
        break
      }
      scale *= 0.5
    }
    if (!improved) break
    a = nextA
    b = nextB
  }
  return { a, b }
}

export function predictPlatt(model: PlattModel, probability: number): number {
  return sigmoid(model.a + model.b * logit(probability))
}

/**
 * Pool-adjacent-violators isotonic regression.
 * Duplicate probabilities are averaged first. The fitted value is constant on
 * each pooled block. Prediction linearly interpolates between the block knots
 * and clips to the end knots outside the training range.
 */
export function fitIsotonic(probabilities: number[], labels: number[]): IsotonicModel {
  if (probabilities.length !== labels.length) throw new Error('Isotonic inputs differ in length.')
  const pairs = probabilities.map((probability, index) => ({ x: probability, y: labels[index] }))
  pairs.sort((left, right) => left.x - right.x)
  const collapsed: { x: number; sumY: number; w: number }[] = []
  for (const pair of pairs) {
    const last = collapsed[collapsed.length - 1]
    if (last && last.x === pair.x) {
      last.sumY += pair.y
      last.w += 1
    } else {
      collapsed.push({ x: pair.x, sumY: pair.y, w: 1 })
    }
  }
  type Block = { start: number; end: number; sumWY: number; sumW: number }
  const blocks: Block[] = []
  for (let index = 0; index < collapsed.length; index += 1) {
    blocks.push({
      start: index,
      end: index,
      sumWY: collapsed[index].sumY,
      sumW: collapsed[index].w,
    })
    while (blocks.length >= 2) {
      const right = blocks[blocks.length - 1]
      const left = blocks[blocks.length - 2]
      if (left.sumWY / left.sumW <= right.sumWY / right.sumW) break
      blocks.pop()
      blocks.pop()
      blocks.push({
        start: left.start,
        end: right.end,
        sumWY: left.sumWY + right.sumWY,
        sumW: left.sumW + right.sumW,
      })
    }
  }
  const y = collapsed.map(() => 0)
  for (const block of blocks) {
    const mean = block.sumWY / block.sumW
    for (let index = block.start; index <= block.end; index += 1) y[index] = mean
  }
  return { x: collapsed.map((point) => point.x), y }
}

export function predictIsotonic(model: IsotonicModel, probability: number): number {
  const { x, y } = model
  if (x.length === 0) return probability
  if (probability <= x[0]) return y[0]
  const last = x.length - 1
  if (probability >= x[last]) return y[last]
  let lo = 0
  let hi = last
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (x[mid] <= probability) lo = mid
    else hi = mid
  }
  const span = x[hi] - x[lo]
  if (span === 0) return y[lo]
  const weight = (probability - x[lo]) / span
  return y[lo] + weight * (y[hi] - y[lo])
}

/**
 * One temperature on the log-probabilities. T = 1 leaves an interior
 * probability vector unchanged. T > 1 flattens it. The loss is convex in
 * β = 1/T, so Newton starts at β = 1 and keeps a step only when the loss falls.
 * T is kept inside [TEMPERATURE_MIN, TEMPERATURE_MAX].
 */
export function fitTemperature(rows: { probabilities: number[]; actualIndex: number }[]): number {
  const prepared = rows.map((row) => ({
    z: row.probabilities.map((probability) => Math.log(Math.min(1, Math.max(probability, FLOOR)))),
    y: row.actualIndex,
  }))
  const betaMin = 1 / TEMPERATURE_MAX
  const betaMax = 1 / TEMPERATURE_MIN
  const loss = (beta: number) => {
    let total = 0
    for (const row of prepared) {
      total += negativeLogSoftmax(row.z, row.y, beta)
    }
    return total
  }
  let beta = 1
  for (let iteration = 0; iteration < 40; iteration += 1) {
    let gradient = 0
    let hessian = 0
    for (const row of prepared) {
      const scaled = row.z.map((value) => beta * value)
      const probabilities = softmax(scaled)
      let mean = 0
      let second = 0
      for (let index = 0; index < probabilities.length; index += 1) {
        mean += probabilities[index] * row.z[index]
        second += probabilities[index] * row.z[index] * row.z[index]
      }
      gradient += mean - row.z[row.y]
      hessian += second - mean * mean
    }
    if (!(hessian > 1e-18)) break
    const step = gradient / hessian
    if (Math.abs(step) < 1e-14) break
    const base = loss(beta)
    let scale = 1
    let improved = false
    let next = beta
    for (let line = 0; line < 30; line += 1) {
      next = Math.min(betaMax, Math.max(betaMin, beta - scale * step))
      if (loss(next) <= base + 1e-12) {
        improved = true
        break
      }
      scale *= 0.5
    }
    if (!improved || Math.abs(next - beta) < 1e-14) break
    beta = next
  }
  return 1 / beta
}

export function applyTemperature(probabilities: number[], temperature: number): number[] {
  if (!(temperature > 0)) throw new Error('Temperature must be positive.')
  const beta = 1 / temperature
  const z = probabilities.map((probability) => beta * Math.log(Math.min(1, Math.max(probability, FLOOR))))
  return softmax(z)
}

function softmax(scaled: number[]): number[] {
  const peak = Math.max(...scaled)
  const weights = scaled.map((value) => Math.exp(value - peak))
  const sum = weights.reduce((total, value) => total + value, 0)
  return weights.map((value) => value / sum)
}

function negativeLogSoftmax(z: number[], actualIndex: number, beta: number): number {
  const scaled = z.map((value) => beta * value)
  const peak = Math.max(...scaled)
  let sum = 0
  for (const value of scaled) sum += Math.exp(value - peak)
  return -(scaled[actualIndex] - (peak + Math.log(sum)))
}

export function generalisation(classes: number): string {
  if (classes === 2) {
    return 'Binary. Platt scaling is one logistic regression of the 0/1 outcome on the logit of outcome 0, and the other outcome is the complement. Isotonic regression is the pool-adjacent-violators map of that same probability, with linear interpolation between knots. Temperature scaling divides both log-probabilities by one temperature and renormalises. Outcome 0 is the first entry in the champion vector.'
  }
  return 'More than two outcomes. Temperature scaling divides every class log-probability by one temperature and renormalises. Platt scaling and isotonic regression are one-versus-rest: each class is fit from its own probability against whether that class happened, then the class probabilities are clipped and divided so they sum to 1.'
}

/** Ids of matches dated strictly before the match at `index`, in input order. */
export function earlierMatchIds(matches: readonly { id: string; date: string }[], index: number): string[] {
  const date = matches[index]?.date
  if (date == null) return []
  const ids: string[] = []
  for (let cursor = 0; cursor < matches.length; cursor += 1) {
    if (cursor === index) continue
    if (matches[cursor].date < date) ids.push(matches[cursor].id)
  }
  return ids
}

/**
 * The existing promotion rule: held-out log loss lower by at least 0.01 on at
 * least two matches. Sign-off is not part of this function.
 */
export function numericMarginMet(gain: number, counted: number): boolean {
  return promotionAllowed({
    improved: gain > CALIBRATION_PROTOCOL.improvementEpsilon,
    heldOutCount: counted,
    gain,
  })
}

export function expectedCalibrationError(buckets: CalibrationBucket[]): number | null {
  const counted = buckets.reduce((sum, bucket) => sum + bucket.count, 0)
  if (counted === 0) return null
  let error = 0
  for (const bucket of buckets) {
    if (bucket.count === 0 || bucket.meanPredicted == null || bucket.observed == null) continue
    error += (bucket.count / counted) * Math.abs(bucket.observed - bucket.meanPredicted)
  }
  return error
}

/** Numerical Recipes LCG. The state is a uint32. The output is in [0, 1). */
export function lcg(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return state / 4294967296
  }
}

/** Hyndman–Fan type 7. `sorted` must be ascending. `p` is in [0, 1]. */
export function percentileType7(sorted: number[], p: number): number {
  if (sorted.length === 0) throw new Error('Percentile of an empty sample.')
  if (sorted.length === 1) return sorted[0]
  const h = 1 + (sorted.length - 1) * p
  const lowerIndex = Math.floor(h)
  const upperIndex = Math.ceil(h)
  const lower = sorted[lowerIndex - 1]
  const upper = sorted[upperIndex - 1]
  if (lowerIndex === upperIndex) return lower
  return lower + (h - lowerIndex) * (upper - lower)
}

export type BootstrapGain = {
  gain: number
  low: number
  high: number
  replicates: number
  seed: number
}

/**
 * Paired bootstrap of champion log loss minus challenger log loss.
 * A positive gain means the challenger was less surprised.
 */
export function pairedBootstrapGain(
  championLoss: number[],
  challengerLoss: number[],
  options: { replicates: number; seed: number },
): BootstrapGain {
  if (championLoss.length !== challengerLoss.length || championLoss.length === 0) {
    throw new Error('Bootstrap inputs must be the same non-empty length.')
  }
  const counted = championLoss.length
  const gain = mean(championLoss) - mean(challengerLoss)
  const random = lcg(options.seed)
  const samples = new Array<number>(options.replicates)
  for (let replicate = 0; replicate < options.replicates; replicate += 1) {
    let champion = 0
    let challenger = 0
    for (let draw = 0; draw < counted; draw += 1) {
      const index = Math.floor(random() * counted)
      champion += championLoss[index]
      challenger += challengerLoss[index]
    }
    samples[replicate] = champion / counted - challenger / counted
  }
  samples.sort((left, right) => left - right)
  return {
    gain,
    low: percentileType7(samples, 0.025),
    high: percentileType7(samples, 0.975),
    replicates: options.replicates,
    seed: options.seed,
  }
}

function mean(values: number[]): number {
  let total = 0
  for (const value of values) total += value
  return total / values.length
}

type Fitted = {
  classes: number
  platt: PlattModel[]
  isotonic: IsotonicModel[]
  temperature: number
  ids: string[]
}

export type ScoredCalibrationRow = {
  id: string
  date: string
  actualIndex: number
  champion: number[]
  platt: number[]
  isotonic: number[]
  temperature: number[]
  trainedOn?: string[]
}

export type WalkForwardCalibration = {
  classes: number
  scored: ScoredCalibrationRow[]
  skipped: number
  refitCount: number
  trainingMatchesAtFirstScore: number | null
  firstScoredDate: string | null
  lastScoredDate: string | null
}

export function walkForwardCalibrate(matches: CalibrationMatch[], options: WalkOptions): WalkForwardCalibration {
  if (matches.length === 0) {
    return {
      classes: 0,
      scored: [],
      skipped: 0,
      refitCount: 0,
      trainingMatchesAtFirstScore: null,
      firstScoredDate: null,
      lastScoredDate: null,
    }
  }
  const ids = new Set<string>()
  for (const match of matches) {
    if (!DATE.test(match.date)) throw new Error(`Match ${match.id} has a non-ISO date ${match.date}.`)
    if (ids.has(match.id)) throw new Error(`Duplicate match id ${match.id}.`)
    ids.add(match.id)
    assertDistribution(match)
  }
  const ordered = [...matches].sort((left, right) => left.date.localeCompare(right.date) || left.id.localeCompare(right.id))
  const classes = ordered[0].probabilities.length
  for (const match of ordered) {
    if (match.probabilities.length !== classes) {
      throw new Error(`Match ${match.id} has ${match.probabilities.length} outcomes; the first match has ${classes}.`)
    }
  }
  const scored: ScoredCalibrationRow[] = []
  let trainEnd = 0
  let openDate = ''
  let fit: Fitted | null = null
  let refitCount = 0
  let trainingMatchesAtFirstScore: number | null = null
  for (let index = 0; index < ordered.length; index += 1) {
    const match = ordered[index]
    if (match.date !== openDate) {
      while (trainEnd < ordered.length && ordered[trainEnd].date < match.date) trainEnd += 1
      const prefix = ordered.slice(0, trainEnd)
      openDate = match.date
      fit = prefixReady(prefix, classes, options) ? fitCalibrators(prefix, classes) : null
      if (fit) refitCount += 1
    }
    if (!fit) continue
    if (trainingMatchesAtFirstScore == null) trainingMatchesAtFirstScore = fit.ids.length
    const applied = applyFitted(fit, match.probabilities)
    scored.push({
      id: match.id,
      date: match.date,
      actualIndex: match.actualIndex,
      champion: match.probabilities.slice(),
      platt: applied.platt,
      isotonic: applied.isotonic,
      temperature: applied.temperature,
      ...(options.audit ? { trainedOn: fit.ids.slice() } : {}),
    })
  }
  return {
    classes,
    scored,
    skipped: ordered.length - scored.length,
    refitCount,
    trainingMatchesAtFirstScore,
    firstScoredDate: scored[0]?.date ?? null,
    lastScoredDate: scored[scored.length - 1]?.date ?? null,
  }
}

function assertDistribution(match: CalibrationMatch): void {
  if (match.probabilities.length < 2) throw new Error(`Match ${match.id} needs at least two outcomes.`)
  if (match.actualIndex < 0 || match.actualIndex >= match.probabilities.length) {
    throw new Error(`Match ${match.id} has actual index ${match.actualIndex}.`)
  }
  let sum = 0
  for (const probability of match.probabilities) {
    if (!Number.isFinite(probability) || probability < 0 || probability > 1) {
      throw new Error(`Match ${match.id} has a probability outside [0, 1].`)
    }
    sum += probability
  }
  if (Math.abs(sum - 1) > 1e-8) throw new Error(`Match ${match.id} probabilities sum to ${sum}.`)
}

function prefixReady(prefix: CalibrationMatch[], classes: number, options: WalkOptions): boolean {
  if (prefix.length < options.minMatches) return false
  const counts = new Array<number>(classes).fill(0)
  for (const match of prefix) counts[match.actualIndex] += 1
  return counts.every((count) => count >= options.minPerClass)
}

function fitCalibrators(prefix: CalibrationMatch[], classes: number): Fitted {
  const temperature = fitTemperature(prefix)
  if (classes === 2) {
    const probabilities = prefix.map((match) => match.probabilities[0])
    const labels = prefix.map((match) => (match.actualIndex === 0 ? 1 : 0))
    return {
      classes,
      platt: [fitPlatt(probabilities, labels)],
      isotonic: [fitIsotonic(probabilities, labels)],
      temperature,
      ids: prefix.map((match) => match.id),
    }
  }
  const platt: PlattModel[] = []
  const isotonic: IsotonicModel[] = []
  for (let classIndex = 0; classIndex < classes; classIndex += 1) {
    const probabilities = prefix.map((match) => match.probabilities[classIndex])
    const labels = prefix.map((match) => (match.actualIndex === classIndex ? 1 : 0))
    platt.push(fitPlatt(probabilities, labels))
    isotonic.push(fitIsotonic(probabilities, labels))
  }
  return { classes, platt, isotonic, temperature, ids: prefix.map((match) => match.id) }
}

function applyFitted(fit: Fitted, probabilities: number[]): { platt: number[]; isotonic: number[]; temperature: number[] } {
  const temperature = applyTemperature(probabilities, fit.temperature)
  if (fit.classes === 2) {
    return {
      platt: complement(clipUnit(predictPlatt(fit.platt[0], probabilities[0]))),
      isotonic: complement(clipUnit(predictIsotonic(fit.isotonic[0], probabilities[0]))),
      temperature,
    }
  }
  return {
    platt: renormalize(fit.platt.map((model, index) => predictPlatt(model, probabilities[index]))),
    isotonic: renormalize(fit.isotonic.map((model, index) => predictIsotonic(model, probabilities[index]))),
    temperature,
  }
}

function clipUnit(probability: number): number {
  return Math.min(1 - FLOOR, Math.max(FLOOR, probability))
}

function complement(probability: number): number[] {
  return [probability, 1 - probability]
}

function renormalize(values: number[]): number[] {
  const clipped = values.map((value) => clipUnit(value))
  const sum = clipped.reduce((total, value) => total + value, 0)
  return clipped.map((value) => value / sum)
}

export type MethodName = 'champion' | 'platt' | 'isotonic' | 'temperature'

export type MethodSummary = {
  method: MethodName
  n: number
  logLoss: number
  brier: number
  accuracy: number
  ece: number
  reliability: CalibrationBucket[]
  logLossGain: number | null
  meetsMargin: boolean | null
  bootstrap: BootstrapGain | null
}

const METHOD_ORDER: MethodName[] = ['champion', 'platt', 'isotonic', 'temperature']

export function summariseCalibration(
  scored: ScoredCalibrationRow[],
  bootstrap: { replicates: number; seed: number },
): MethodSummary[] {
  if (scored.length === 0) throw new Error('No matches were scored after the warm-up.')
  const championLoss = scored.map((row) => logLoss(row.champion, row.actualIndex))
  return METHOD_ORDER.map((method) => {
    const rows = scored.map((row) => ({ probabilities: row[method], actualIndex: row.actualIndex }))
    const metrics = aggregateMetrics(rows)
    if (metrics.logLoss == null || metrics.brier == null || metrics.accuracy == null) {
      throw new Error(`${method} produced no score.`)
    }
    const ece = expectedCalibrationError(metrics.calibration)
    if (ece == null) throw new Error(`${method} produced no calibration bins.`)
    if (method === 'champion') {
      return {
        method,
        n: metrics.counted,
        logLoss: metrics.logLoss,
        brier: metrics.brier,
        accuracy: metrics.accuracy,
        ece,
        reliability: metrics.calibration,
        logLossGain: null,
        meetsMargin: null,
        bootstrap: null,
      }
    }
    const challengerLoss = rows.map((row) => logLoss(row.probabilities, row.actualIndex))
    const gain = mean(championLoss) - mean(challengerLoss)
    return {
      method,
      n: metrics.counted,
      logLoss: metrics.logLoss,
      brier: metrics.brier,
      accuracy: metrics.accuracy,
      ece,
      reliability: metrics.calibration,
      logLossGain: gain,
      meetsMargin: numericMarginMet(gain, metrics.counted),
      bootstrap: pairedBootstrapGain(championLoss, challengerLoss, bootstrap),
    }
  })
}
