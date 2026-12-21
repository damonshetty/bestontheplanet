import { aggregateMetrics, logLoss, type AggregateMetrics, type CalibrationBucket } from '../predictions/metrics'

const RATING_TIE = 1e-6

export type ProbabilityVector = {
  probabilities: number[]
  actualIndex: number
}

export type SeriesMetrics = AggregateMetrics & {
  meanProbabilityOfActual: number | null
}

export type BootstrapInterval = {
  samples: number
  seed: number
  /** Mean of per-match (model log loss − market log loss). Negative means the model is lower. */
  point: number
  low: number
  high: number
  method: string
}

/**
 * Unique pick is the higher pre-match site Elo on `forecast.ratings`, the same rule as
 * `higherRated` in `src/lib/backtests/baselines.ts`. Equal ratings (within 1e-6) split the
 * non-draw outcomes and are not a unique pick. A draw outcome, when one is present, stays at 0.
 */
export function higherRatedProbabilities(
  ratings: { personId: string; rating: number }[],
  outcomeIds: string[],
): number[] {
  if (outcomeIds.length === 0) return []
  if (ratings.length < 2) return outcomeIds.map(() => 1 / outcomeIds.length)
  const [left, right] = ratings
  if (Math.abs(left.rating - right.rating) <= RATING_TIE) {
    const live = outcomeIds.filter((id) => id !== 'draw')
    const share = live.length === 0 ? 0 : 1 / live.length
    return outcomeIds.map((id) => (id === 'draw' ? 0 : share))
  }
  const pick = left.rating > right.rating ? left.personId : right.personId
  return outcomeIds.map((id) => (id === pick ? 1 : 0))
}

/** Probability 1 on the venue home side. A neutral or unknown home stays at 1/n, with no unique pick. */
export function homeTeamProbabilities(
  outcomeIds: string[],
  homeId: string | null,
): { probabilities: number[]; identified: boolean } {
  const identified = Boolean(homeId && outcomeIds.includes(homeId))
  if (!identified) return { probabilities: outcomeIds.map(() => 1 / outcomeIds.length), identified: false }
  return { probabilities: outcomeIds.map((id) => (id === homeId ? 1 : 0)), identified: true }
}

export function coinFlipProbabilities(outcomeIds: string[]): number[] {
  if (outcomeIds.length === 0) return []
  return outcomeIds.map(() => 1 / outcomeIds.length)
}

export type AlignedForecast = {
  model: number[]
  market: number[]
  coin: number[]
  home: number[]
  higherRated: number[]
  actualIndex: number
  homeIdentified: boolean
}

/**
 * Put the market on the forecast's outcome order.
 * The listed-side probability is the published no-vig chance. The other side is 1 minus that.
 * An outcome id that is neither side (a draw) is refused: the file has no draw price.
 */
export function alignToForecast(input: {
  outcomes: { id: string; probability: number }[]
  ratings: { personId: string; rating: number }[]
  listedTeam: string
  otherTeam: string
  listedProbability: number
  winner: string
  homeId: string | null
}): AlignedForecast | { error: string } {
  const outcomeIds = input.outcomes.map((outcome) => outcome.id)
  const actualIndex = outcomeIds.indexOf(input.winner)
  if (actualIndex < 0) return { error: 'winner-not-in-forecast' }
  const market: number[] = []
  for (const id of outcomeIds) {
    if (id === input.listedTeam) market.push(input.listedProbability)
    else if (id === input.otherTeam) market.push(1 - input.listedProbability)
    else return { error: 'outcome-without-a-price' }
  }
  const home = homeTeamProbabilities(outcomeIds, input.homeId)
  return {
    model: input.outcomes.map((outcome) => outcome.probability),
    market,
    coin: coinFlipProbabilities(outcomeIds),
    home: home.probabilities,
    higherRated: higherRatedProbabilities(input.ratings, outcomeIds),
    actualIndex,
    homeIdentified: home.identified,
  }
}

export function seriesMetrics(rows: ProbabilityVector[]): SeriesMetrics {
  const aggregate = aggregateMetrics(rows)
  if (rows.length === 0) return { ...aggregate, meanProbabilityOfActual: null }
  let total = 0
  for (const row of rows) total += row.probabilities[row.actualIndex] ?? 0
  return { ...aggregate, meanProbabilityOfActual: total / rows.length }
}

/** Hyndman–Fan type 7 quantile. `sorted` must already be ascending. */
export function quantile(sorted: number[], probability: number): number {
  if (sorted.length === 0) throw new Error('Quantile of an empty sample.')
  if (probability < 0 || probability > 1) throw new Error('Quantile probability must be between 0 and 1.')
  if (sorted.length === 1) return sorted[0]
  const position = (sorted.length - 1) * probability
  const lower = Math.floor(position)
  const upper = Math.ceil(position)
  if (lower === upper) return sorted[lower]
  const weight = position - lower
  return sorted[lower] * (1 - weight) + sorted[upper] * weight
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let value = Math.imul(state ^ (state >>> 15), 1 | state)
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Percentile bootstrap of the mean of paired log-loss differences.
 * Each draw resamples matches with replacement. The interval is the 2.5 and 97.5
 * percent type-7 quantiles of those means.
 */
export function bootstrapMeanDifference(
  differences: number[],
  options: { samples: number; seed: number },
): BootstrapInterval {
  if (differences.length === 0) throw new Error('Bootstrap needs at least one match.')
  if (!Number.isInteger(options.samples) || options.samples < 1) {
    throw new Error('Bootstrap sample count must be a positive integer.')
  }
  const point = differences.reduce((total, value) => total + value, 0) / differences.length
  const random = mulberry32(options.seed)
  const means: number[] = []
  for (let sample = 0; sample < options.samples; sample += 1) {
    let total = 0
    for (let index = 0; index < differences.length; index += 1) {
      const draw = differences[Math.floor(random() * differences.length)]
      total += draw
    }
    means.push(total / differences.length)
  }
  means.sort((a, b) => a - b)
  return {
    samples: options.samples,
    seed: options.seed,
    point,
    low: quantile(means, 0.025),
    high: quantile(means, 0.975),
    method:
      'Resample matches with replacement. The interval is the 2.5 and 97.5 percent type-7 quantiles of the resampled mean of (model log loss − market log loss).',
  }
}

export function pairedLogLossDifferences(model: ProbabilityVector[], market: ProbabilityVector[]): number[] {
  if (model.length !== market.length) throw new Error('Paired log loss needs the same matches in the same order.')
  return model.map((row, index) => {
    const other = market[index]
    if (row.actualIndex !== other.actualIndex) throw new Error('Paired rows disagree on the actual outcome.')
    return logLoss(row.probabilities, row.actualIndex) - logLoss(other.probabilities, other.actualIndex)
  })
}

export const BOOTSTRAP_SAMPLES = 4000
export const BOOTSTRAP_SEED = 20261206

export type OverlapRow = AlignedForecast & {
  format: 'odi' | 't20'
}

export type OverlapScore = {
  counted: number
  byFormat: Record<string, number>
  homeIdentified: number
  modelCloser: number
  marketCloser: number
  logLossTie: number
  model: SeriesMetrics
  market: SeriesMetrics
  coin: SeriesMetrics
  home: SeriesMetrics
  homeWhereIdentified: SeriesMetrics
  higherRated: SeriesMetrics
  byFormatMetrics: Record<
    string,
    { model: SeriesMetrics; market: SeriesMetrics; coin: SeriesMetrics; home: SeriesMetrics; higherRated: SeriesMetrics }
  >
  logLossDifference: BootstrapInterval
}

export function scoreOverlap(rows: OverlapRow[]): OverlapScore {
  const model = rows.map(asVector('model'))
  const market = rows.map(asVector('market'))
  const differences = pairedLogLossDifferences(model, market)
  let modelCloser = 0
  let marketCloser = 0
  let logLossTie = 0
  for (const difference of differences) {
    if (difference < -1e-12) modelCloser += 1
    else if (difference > 1e-12) marketCloser += 1
    else logLossTie += 1
  }
  const byFormat: Record<string, number> = {}
  const grouped = new Map<string, OverlapRow[]>()
  let homeIdentified = 0
  for (const row of rows) {
    byFormat[row.format] = (byFormat[row.format] ?? 0) + 1
    if (row.homeIdentified) homeIdentified += 1
    const bucket = grouped.get(row.format)
    if (bucket) bucket.push(row)
    else grouped.set(row.format, [row])
  }
  const byFormatMetrics: OverlapScore['byFormatMetrics'] = {}
  for (const [format, group] of [...grouped.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    byFormatMetrics[format] = {
      model: seriesMetrics(group.map(asVector('model'))),
      market: seriesMetrics(group.map(asVector('market'))),
      coin: seriesMetrics(group.map(asVector('coin'))),
      home: seriesMetrics(group.map(asVector('home'))),
      higherRated: seriesMetrics(group.map(asVector('higherRated'))),
    }
  }
  const identified = rows.filter((row) => row.homeIdentified)
  return {
    counted: rows.length,
    byFormat,
    homeIdentified,
    modelCloser,
    marketCloser,
    logLossTie,
    model: seriesMetrics(model),
    market: seriesMetrics(market),
    coin: seriesMetrics(rows.map(asVector('coin'))),
    home: seriesMetrics(rows.map(asVector('home'))),
    homeWhereIdentified: seriesMetrics(identified.map(asVector('home'))),
    higherRated: seriesMetrics(rows.map(asVector('higherRated'))),
    byFormatMetrics,
    logLossDifference: bootstrapMeanDifference(differences, { samples: BOOTSTRAP_SAMPLES, seed: BOOTSTRAP_SEED }),
  }
}

function asVector(key: 'model' | 'market' | 'coin' | 'home' | 'higherRated') {
  return (row: OverlapRow): ProbabilityVector => ({ probabilities: row[key], actualIndex: row.actualIndex })
}

export type { CalibrationBucket }
