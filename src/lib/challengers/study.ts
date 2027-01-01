import { aggregateMetrics } from '../predictions/metrics'
import {
  CHESS_MODEL_DESCRIPTION,
  CHESS_MODEL_IDS,
  CHESS_MODEL_LABEL,
  fitChessChallengers,
  predictChessChallenger,
  type ChessChallengerFits,
  type ChessModelId,
} from './chess-models'
import {
  CRICKET_MODEL_DESCRIPTION,
  CRICKET_MODEL_IDS,
  CRICKET_MODEL_LABEL,
  fitCricketChallengers,
  predictCricketChallenger,
  type CricketChallengerFits,
  type CricketModelId,
} from './cricket-models'
import { fitBinaryLogistic, fitMultinomialLogistic, predictBinary, predictMultinomial, type LogisticFit, type MultinomialFit } from './logistic'
import { CHALLENGER_LOG_LOSS_BAR, challengerPromotionAllowed } from './promotion'
import type { ChallengerStudyPublic, FormatSlice, MetricTriple, ModelScorePublic } from './types'

export type ExtraModelId = ChessModelId | CricketModelId | 'elo'

export type FeatureRow = {
  id: string
  date: string
  sport: 'cricket' | 'chess'
  format: 'test' | 'odi' | 't20' | 'classical'
  sideA: string
  sideB: string
  gap: number
  /** +1 when side A is at home, -1 when side B is at home, 0 when neutral or unknown. */
  home: number
  /** Index into `outcomeIds` and the probability arrays. */
  actual: number
  champion: number[]
  outcomeIds: string[]
}

export type ScoredRow = {
  id: string
  date: string
  format: FeatureRow['format']
  outcomeIds: string[]
  actual: number
  champion: number[]
  logistic: number[]
  baseline: number[]
  extras: Partial<Record<ExtraModelId, number[]>>
}

const HOME_MIN_ROWS = 30
const HOME_MIN_GAIN = 0.0001
const FORMAT_LABEL: Record<FeatureRow['format'], string> = {
  test: 'Test',
  odi: 'ODI',
  t20: 'T20I',
  classical: 'Classical',
}

export type BinaryChallenger = {
  kind: 'binary'
  homeUsed: boolean
  fit: LogisticFit
  homeNote: string
}

export type MultinomialChallenger = {
  kind: 'multinomial'
  homeUsed: false
  fit: MultinomialFit
  homeNote: string
}

function tripleOf(rows: { probabilities: number[]; actualIndex: number }[]): MetricTriple {
  const metrics = aggregateMetrics(rows)
  return { n: metrics.counted, logLoss: metrics.logLoss, brier: metrics.brier, accuracy: metrics.accuracy }
}

function meanLoss(rows: { probabilities: number[]; actualIndex: number }[]): number | null {
  return tripleOf(rows).logLoss
}

function binaryFeatures(row: FeatureRow, homeUsed: boolean): number[] {
  return homeUsed ? [row.gap, row.home] : [row.gap]
}

function binaryProbabilities(fit: LogisticFit, row: FeatureRow, homeUsed: boolean): number[] {
  const probability = predictBinary(fit.coefficients, binaryFeatures(row, homeUsed))
  return [probability, 1 - probability]
}

export function trainBinary(rows: FeatureRow[]): BinaryChallenger {
  if (rows.length === 0) throw new Error('Binary challenger training has no rows.')
  const gapFit = fitBinaryLogistic(rows.map((row) => ({ x: [row.gap], y: row.actual === 0 ? 1 : 0 })))
  if (!gapFit.converged) throw new Error('Binary challenger did not converge on the rating gap.')
  const homeRows = rows.filter((row) => row.home !== 0).length
  if (homeRows < HOME_MIN_ROWS) {
    return {
      kind: 'binary',
      homeUsed: false,
      fit: gapFit,
      homeNote: `Home was left out. Only ${homeRows} training matches have a home side, and the bar is ${HOME_MIN_ROWS}.`,
    }
  }
  const homeFit = fitBinaryLogistic(rows.map((row) => ({ x: [row.gap, row.home], y: row.actual === 0 ? 1 : 0 })))
  if (!homeFit.converged) throw new Error('Binary challenger did not converge with the home flag.')
  const gapLoss = meanLoss(rows.map((row) => ({ probabilities: binaryProbabilities(gapFit, row, false), actualIndex: row.actual })))
  const homeLoss = meanLoss(rows.map((row) => ({ probabilities: binaryProbabilities(homeFit, row, true), actualIndex: row.actual })))
  const gain = gapLoss != null && homeLoss != null ? gapLoss - homeLoss : 0
  if (gain <= HOME_MIN_GAIN) {
    return {
      kind: 'binary',
      homeUsed: false,
      fit: gapFit,
      homeNote: `Home was left out. On the training matches it changed log loss by ${gain.toFixed(4)}, under ${HOME_MIN_GAIN}.`,
    }
  }
  return {
    kind: 'binary',
    homeUsed: true,
    fit: homeFit,
    homeNote: `Home is included. On the training matches it lowered log loss by ${gain.toFixed(4)}, from matches before the cut-off only.`,
  }
}

export function trainMultinomial(rows: FeatureRow[]): MultinomialChallenger {
  if (rows.length === 0) throw new Error('Multinomial challenger training has no rows.')
  const fit = fitMultinomialLogistic(
    rows.map((row) => ({ x: [1, row.gap], y: row.actual })),
    3,
  )
  if (!fit.converged) throw new Error('Multinomial challenger did not converge.')
  return {
    kind: 'multinomial',
    homeUsed: false,
    fit,
    homeNote:
      'Chess rows have no home side, so there is no home flag. The two intercepts are a White win and a draw against a Black win. They stand in for White’s first move.',
  }
}

function predictLogistic(model: BinaryChallenger | MultinomialChallenger, row: FeatureRow): number[] {
  if (model.kind === 'binary') return binaryProbabilities(model.fit, row, model.homeUsed)
  return predictMultinomial(model.fit, [1, row.gap])
}

function coin(classes: number): number[] {
  return Array.from({ length: classes }, () => 1 / classes)
}

/**
 * Draw rate from earlier dates only. Games on the same date do not update the
 * rate used for that date. `rows` must be one sport, in any order.
 */
export function drawRateProbabilities(rows: FeatureRow[], score: Set<string>): Map<string, number[]> {
  const ordered = [...rows].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
  const counts = [0, 0, 0]
  let open = ''
  const pending: FeatureRow[] = []
  const out = new Map<string, number[]>()
  const flush = () => {
    for (const row of pending) counts[row.actual] += 1
    pending.length = 0
  }
  for (const row of ordered) {
    if (row.date !== open) {
      flush()
      open = row.date
    }
    if (score.has(row.id)) {
      const total = counts[0] + counts[1] + counts[2]
      out.set(row.id, total === 0 ? coin(3) : counts.map((count) => count / total))
    }
    pending.push(row)
  }
  return out
}

function slices(rows: ScoredRow[], probabilities: (row: ScoredRow) => number[], formats: FeatureRow['format'][]): FormatSlice[] {
  return formats.map((format) => {
    const matching = rows.filter((row) => row.format === format)
    return {
      format,
      label: FORMAT_LABEL[format],
      metrics: tripleOf(matching.map((row) => ({ probabilities: probabilities(row), actualIndex: row.actual }))),
    }
  })
}

function skillVsBaseline(modelLoss: number | null, baselineLoss: number | null): number | null {
  if (modelLoss == null || baselineLoss == null || baselineLoss === 0) return null
  return 1 - modelLoss / baselineLoss
}

function modelScore(input: {
  id: string
  label: string
  role: ModelScorePublic['role']
  description?: string
  rows: ScoredRow[]
  probabilities: (row: ScoredRow) => number[]
  formats: FeatureRow['format'][]
  championLoss: number | null
  baselineLoss: number | null
}): ModelScorePublic {
  const overall = tripleOf(input.rows.map((row) => ({ probabilities: input.probabilities(row), actualIndex: row.actual })))
  const gain =
    input.championLoss != null && overall.logLoss != null ? input.championLoss - overall.logLoss : null
  return {
    id: input.id,
    label: input.label,
    role: input.role,
    description: input.description,
    overall,
    byFormat: slices(input.rows, input.probabilities, input.formats),
    logLossGainVsChampion: input.role === 'champion' ? 0 : gain,
    skillVsBaseline: skillVsBaseline(overall.logLoss, input.baselineLoss),
    beatsChampionBy001: input.role !== 'champion' && gain != null && gain >= CHALLENGER_LOG_LOSS_BAR,
  }
}

function span(rows: FeatureRow[]): { from: string; to: string } {
  const dates = rows.map((row) => row.date).sort()
  return { from: dates[0] ?? '', to: dates[dates.length - 1] ?? '' }
}

export function scoreStudy(input: {
  sport: 'cricket' | 'chess'
  championId: string
  championVersion: string
  rows: FeatureRow[]
  /** Training rows are `date <= trainThrough`. */
  trainThrough: string
  /** Held-out rows are `date >= testFrom`. */
  testFrom: string
  features: string
  /** When `glicko-2`, the held-out champion column is the Glicko-2 challenger and Elo is scored beside it. */
  championEngine?: 'elo' | 'glicko-2'
  eloChallengerId?: string
  eloChallengerVersion?: string
}): { study: ChallengerStudyPublic; scored: ScoredRow[]; model: BinaryChallenger | MultinomialChallenger } {
  const train = input.rows.filter((row) => row.date <= input.trainThrough)
  const test = input.rows.filter((row) => row.date >= input.testFrom)
  if (train.length === 0 || test.length === 0) throw new Error(`The ${input.sport} split has an empty side.`)
  const model = input.sport === 'cricket' ? trainBinary(train) : trainMultinomial(train)
  const classes = input.sport === 'cricket' ? 2 : 3
  const drawRates = input.sport === 'chess' ? drawRateProbabilities(input.rows, new Set(test.map((row) => row.id))) : null
  const chessFits: ChessChallengerFits | null = input.sport === 'chess' ? fitChessChallengers(train, input.rows) : null
  const cricketFits: CricketChallengerFits | null = input.sport === 'cricket' ? fitCricketChallengers(train, input.rows) : null
  const scored: ScoredRow[] = test.map((row) => {
    const extras: ScoredRow['extras'] = {}
    if (chessFits) {
      for (const id of CHESS_MODEL_IDS) extras[id] = predictChessChallenger(chessFits, id, row)
    }
    if (cricketFits) {
      for (const id of CRICKET_MODEL_IDS) extras[id] = predictCricketChallenger(cricketFits, id, row)
    }
    const glicko = extras['glicko-2']
    if (input.championEngine === 'glicko-2' && !glicko) {
      throw new Error(`Glicko-2 champion probability missing for ${row.id}.`)
    }
    return {
      id: row.id,
      date: row.date,
      format: row.format,
      outcomeIds: row.outcomeIds,
      actual: row.actual,
      champion: input.championEngine === 'glicko-2' ? glicko! : row.champion,
      logistic: predictLogistic(model, row),
      baseline: drawRates?.get(row.id) ?? coin(classes),
      extras: input.championEngine === 'glicko-2' ? { ...extras, elo: row.champion } : extras,
    }
  })
  const formats = [...new Set(test.map((row) => row.format))]
  const baselineLoss = tripleOf(scored.map((row) => ({ probabilities: row.baseline, actualIndex: row.actual }))).logLoss
  const champion = modelScore({
    id: input.championId,
    label: `Champion ${input.championVersion}`,
    role: 'champion',
    description:
      input.championEngine === 'glicko-2'
        ? input.sport === 'cricket'
          ? 'Glicko-2 champion. Career ratings, rating deviation and volatility, plus a home edge fit on training matches only. Draws are not scored.'
          : 'Glicko-2 champion. Career ratings, White offset and draw curve fit on training games only.'
        : input.sport === 'cricket'
          ? 'Elo-style champion, walk-forward on earlier matches only. Draws are not scored.'
          : 'Elo-style champion with White offset and draw curve, fit on earlier games only.',
    rows: scored,
    probabilities: (row) => row.champion,
    formats,
    championLoss: null,
    baselineLoss,
  })
  const logistic = modelScore({
    id: input.sport === 'cricket' ? 'logistic-rating-gap' : 'logistic-multinomial',
    label: input.sport === 'cricket' ? 'Logistic regression' : 'Multinomial logistic regression',
    role: 'challenger',
    description:
      input.sport === 'cricket'
        ? 'Binary logistic regression on the pre-match rating gap.'
        : 'Multinomial logistic regression on the pre-match rating gap.',
    rows: scored,
    probabilities: (row) => row.logistic,
    formats,
    championLoss: champion.overall.logLoss,
    baselineLoss,
  })
  const coinModel = modelScore({
    id: 'coin-flip',
    label: input.sport === 'cricket' ? 'Coin flip' : 'Three-way coin',
    role: 'baseline',
    description: input.sport === 'cricket' ? 'Equal probability on each side.' : 'Equal probability on White, draw and Black.',
    rows: scored,
    probabilities: () => coin(classes),
    formats,
    championLoss: champion.overall.logLoss,
    baselineLoss,
  })
  const models = [champion, logistic]
  if (input.championEngine === 'glicko-2') {
    models.push(
      modelScore({
        id: input.eloChallengerId ?? (input.sport === 'cricket' ? 'cricket-0.2.0-draft' : 'chess-0.3.0-draft'),
        label: `Elo ${input.eloChallengerVersion ?? (input.sport === 'cricket' ? '0.2.0-draft' : '0.3.0-draft')}`,
        role: 'challenger',
        description:
          input.sport === 'cricket'
            ? 'Retired Elo-style champion, walk-forward on earlier matches only. Draws are not scored.'
            : 'Retired Elo-style champion with White offset and draw curve, fit on earlier games only.',
        rows: scored,
        probabilities: (row) => row.extras.elo ?? coin(classes),
        formats,
        championLoss: champion.overall.logLoss,
        baselineLoss,
      }),
    )
  }
  if (input.sport === 'cricket') {
    for (const id of CRICKET_MODEL_IDS) {
      if (input.championEngine === 'glicko-2' && id === 'glicko-2') continue
      models.push(
        modelScore({
          id,
          label: CRICKET_MODEL_LABEL[id],
          role: 'challenger',
          description: CRICKET_MODEL_DESCRIPTION[id],
          rows: scored,
          probabilities: (row) => row.extras[id] ?? coin(2),
          formats,
          championLoss: champion.overall.logLoss,
          baselineLoss,
        }),
      )
    }
  }
  if (input.sport === 'chess') {
    for (const id of CHESS_MODEL_IDS) {
      if (input.championEngine === 'glicko-2' && id === 'glicko-2') continue
      models.push(
        modelScore({
          id,
          label: CHESS_MODEL_LABEL[id],
          role: 'challenger',
          description: CHESS_MODEL_DESCRIPTION[id],
          rows: scored,
          probabilities: (row) => row.extras[id] ?? coin(3),
          formats,
          championLoss: champion.overall.logLoss,
          baselineLoss,
        }),
      )
    }
  }
  models.push(coinModel)
  if (input.sport === 'chess') {
    models.push(
      modelScore({
        id: 'draw-rate',
        label: 'Draw-rate baseline',
        role: 'baseline',
        description: 'Walk-forward White, draw and Black rates from earlier dates only.',
        rows: scored,
        probabilities: (row) => row.baseline,
        formats,
        championLoss: champion.overall.logLoss,
        baselineLoss,
      }),
    )
  }
  if (challengerPromotionAllowed()) throw new Error('Challenger promotion must stay off.')
  const trainSpan = span(train)
  const testSpan = span(test)
  return {
    model,
    scored,
    study: {
      sport: input.sport,
      championId: input.championId,
      championVersion: input.championVersion,
      cutoff: input.trainThrough,
      trainFrom: trainSpan.from,
      trainTo: trainSpan.to,
      trainN: train.length,
      testFrom: testSpan.from,
      testTo: testSpan.to,
      testN: test.length,
      features: input.features,
      homeUsed: model.homeUsed,
      homeNote: model.homeNote,
      outcomes: input.sport === 'cricket' ? 'Two outcomes, a win for either side. Draws are not scored.' : 'Three outcomes: White win, draw, Black win.',
      models,
    },
  }
}

/** Fit used for one later match. Rows on that date, or after it, stay out. */
export function challengerForDate(
  sport: 'cricket' | 'chess',
  rows: FeatureRow[],
  startsOn: string,
): BinaryChallenger | MultinomialChallenger {
  const train = rows.filter((row) => row.date < startsOn)
  if (train.length === 0) throw new Error(`No matches before ${startsOn} to fit the challenger.`)
  return sport === 'cricket' ? trainBinary(train) : trainMultinomial(train)
}

export function logisticForRow(model: BinaryChallenger | MultinomialChallenger, row: FeatureRow): number[] {
  return predictLogistic(model, row)
}
