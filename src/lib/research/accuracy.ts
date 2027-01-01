import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { isFullMember } from '../backtests/cricket-home'
import { readBacktestDataset } from '../backtests/dataset'
import type { BacktestRecord } from '../backtests/types'
import { fitCricketChallengers, predictCricketChallenger, CRICKET_MODEL_IDS } from '../challengers/cricket-models'
import { fitChessChallengers, predictChessChallenger, CHESS_MODEL_IDS } from '../challengers/chess-models'
import { fitBinaryLogistic, fitMultinomialLogistic, predictBinary, predictMultinomial } from '../challengers/logistic'
import { drawRateProbabilities, trainBinary, trainMultinomial, type FeatureRow } from '../challengers/study'
import { walkChess, walkCricket } from '../challengers/walk'
import { applyTemperature, fitTemperature } from '../predictions/calibration'
import type { ScoringConfig } from '../scoring/types'
import {
  binaryFromLogit,
  calibrationSlope,
  coin,
  expectedCalibrationError,
  favouriteProbability,
  impliedLogit,
  mean,
  pairedMeanDifference,
  reliability,
  rowBrier,
  rowHit,
  rowLogLoss,
  summarise,
  type CalibrationFit,
  type Interval,
  type MetricSummary,
  type ReliabilityBin,
  type ScoredProbability,
} from './stats'

const CRICKET_TRAIN_THROUGH = '2025-12-31'
const CRICKET_TEST_FROM = '2026-01-01'
const CHESS_TRAIN_THROUGH = '2025-10-27'
const CHESS_TEST_FROM = '2025-10-31'
const HOME_GRID = [0, 15, 30, 45, 60, 80, 100, 120]
const SHRINK_GRID = [0, 0.1, 0.2, 0.3, 0.4, 0.5]

type TrackFile = {
  updatedAt: string
  models: { id: string; sport: string; role: string; versionLabel: string; parameters: ScoringConfig }[]
  fixtures: {
    id: string
    sport: string
    name: string
    startsAt: string
    status: string
    cricketFormat?: string
    homeId: string | null
    resultId: string | null
    entrants: { personId: string }[]
  }[]
  predictions: {
    id: string
    fixtureId: string
    sport: string
    startsAt: string
    lockedAt: string
    modelVersion: string
    probabilities: { id: string; probability: number }[]
  }[]
  evaluations: {
    predictionId: string
    actualId: string
    correct: boolean
    brier: number
    logLoss: number
  }[]
}

export type SliceScore = MetricSummary & { label: string }

export type ModelComparison = {
  id: string
  label: string
  metrics: MetricSummary
  vsChampionLogLoss: Interval | null
  vsChampionBrier: Interval | null
}

export type RoundResult = {
  sport: 'cricket' | 'chess'
  round: number
  change: string
  heldOutN: number
  candidate: MetricSummary
  champion: MetricSummary
  baseline: MetricSummary
  vsChampionLogLoss: Interval
  kept: boolean
  reason: string
}

export type WorstMiss = {
  date: string
  match: string
  format: string
  favourite: string
  favouriteProbability: number
  winner: string
  logLoss: number
  homeId: string | null
  associateInvolved: boolean
  lockedAt: string
  whatWentWrong: string
}

export type AccuracyResearchReport = {
  schema: 'accuracy-research/1'
  publication: 'backtest-only'
  publicSite: false
  generatedAt: string
  disclaimer: string
  altersLockedForecasts: false
  championUnchanged: true
  cricket: Record<string, unknown>
  chess: Record<string, unknown>
  rounds: RoundResult[]
  recommendations: Record<string, unknown>
}

function championOf(track: TrackFile, sport: 'cricket' | 'chess') {
  const models = track.models.filter((model) => model.sport === sport && model.role === 'champion')
  if (models.length !== 1) throw new Error(`Expected one ${sport} champion.`)
  return models[0]
}

function mergeCricket(longRecords: BacktestRecord[], shortRecords: BacktestRecord[]): BacktestRecord[] {
  const byId = new Map<string, BacktestRecord>()
  for (const record of longRecords) byId.set(record.id, record)
  for (const record of shortRecords) byId.set(record.id, record)
  return [...byId.values()].sort((left, right) => left.eventDate.localeCompare(right.eventDate) || left.id.localeCompare(right.id))
}

function scored(probabilities: number[], actualIndex: number): ScoredProbability {
  return { probabilities, actualIndex }
}

function metricsOf(rows: ScoredProbability[]): MetricSummary {
  return summarise(rows)
}

function compareToChampion(candidate: ScoredProbability[], champion: ScoredProbability[]): {
  vsChampionLogLoss: Interval
  vsChampionBrier: Interval
} {
  return {
    vsChampionLogLoss: pairedMeanDifference(
      champion.map(rowLogLoss),
      candidate.map(rowLogLoss),
    ),
    vsChampionBrier: pairedMeanDifference(
      champion.map(rowBrier),
      candidate.map(rowBrier),
    ),
  }
}

function keepDecision(input: {
  candidate: MetricSummary
  champion: MetricSummary
  baseline: MetricSummary
  vsChampionLogLoss: Interval
}): { kept: boolean; reason: string } {
  const gain = (input.champion.logLoss ?? 0) - (input.candidate.logLoss ?? 0)
  const beatsChampion = gain > 0 && input.vsChampionLogLoss.low > 0
  const beatsBaseline = (input.candidate.logLoss ?? Infinity) < (input.baseline.logLoss ?? -Infinity)
  if (beatsChampion && beatsBaseline && gain >= 0.01) {
    return { kept: true, reason: `Held-out log loss improved by ${gain.toFixed(4)}, the paired interval stays above 0, and the candidate beats the baseline.` }
  }
  if (beatsChampion && beatsBaseline) {
    return { kept: false, reason: `Log loss improved by ${gain.toFixed(4)}, under the 0.01 bar, even though the paired interval stays above 0.` }
  }
  if (gain > 0 && input.vsChampionLogLoss.low <= 0) {
    return { kept: false, reason: `Point log-loss gain ${gain.toFixed(4)} is not robust: the paired interval includes 0 or a loss.` }
  }
  return { kept: false, reason: `Held-out log loss did not beat the champion (gain ${gain.toFixed(4)}).` }
}

function sliceScores(
  rows: { label: string; probabilities: number[]; actualIndex: number }[],
): SliceScore[] {
  const groups = new Map<string, ScoredProbability[]>()
  for (const row of rows) {
    const list = groups.get(row.label) ?? []
    list.push(scored(row.probabilities, row.actualIndex))
    groups.set(row.label, list)
  }
  return [...groups.entries()]
    .sort((left, right) => left[0].localeCompare(right[0]))
    .map(([label, group]) => ({ label, ...metricsOf(group) }))
}

function cricketRecordMap(records: BacktestRecord[]): Map<string, BacktestRecord> {
  return new Map(records.map((record) => [record.id, record]))
}

function associateInvolved(record: BacktestRecord | undefined, names: string[]): boolean {
  const sides = record ? [record.personId, record.opponentId] : names
  return sides.some((name) => !isFullMember(name))
}

function membershipLabel(record: BacktestRecord | undefined, names: string[]): string {
  const sides = record ? [record.personId, record.opponentId] : names
  const full = sides.filter((name) => isFullMember(name)).length
  if (full === 2) return 'full-member v full-member'
  if (full === 1) return 'full-member v associate'
  return 'associate v associate'
}

function applyHome(probabilityA: number, home: number, homeElo: number): number[] {
  return binaryFromLogit(impliedLogit(probabilityA) + (homeElo / 400) * Math.log(10) * home)
}

function fitHomeElo(rows: { probabilityA: number; home: number; actual: number }[]): number {
  let best = 0
  let bestLoss = Infinity
  for (const homeElo of HOME_GRID) {
    let loss = 0
    for (const row of rows) {
      const probabilities = applyHome(row.probabilityA, row.home, homeElo)
      loss += rowLogLoss(scored(probabilities, row.actual))
    }
    loss /= rows.length
    if (loss + 1e-12 < bestLoss) {
      best = homeElo
      bestLoss = loss
    }
  }
  return best
}

function shrinkTowardHalf(probabilities: number[], shrink: number): number[] {
  return probabilities.map((probability) => 0.5 + (probability - 0.5) * (1 - shrink))
}

function fitAssociateShrink(
  rows: { probabilities: number[]; actual: number; associate: boolean }[],
): number {
  let best = 0
  let bestLoss = Infinity
  for (const shrink of SHRINK_GRID) {
    let loss = 0
    for (const row of rows) {
      const probabilities = row.associate ? shrinkTowardHalf(row.probabilities, shrink) : row.probabilities
      loss += rowLogLoss(scored(probabilities, row.actual))
    }
    loss /= rows.length
    if (loss + 1e-12 < bestLoss) {
      best = shrink
      bestLoss = loss
    }
  }
  return best
}

function recentForm(
  records: BacktestRecord[],
  team: string,
  before: string,
  windowDays: number,
): { played: number; winRate: number | null } {
  const start = new Date(`${before}T00:00:00.000Z`)
  start.setUTCDate(start.getUTCDate() - windowDays)
  const from = start.toISOString().slice(0, 10)
  let played = 0
  let wins = 0
  for (const record of records) {
    if (!record.scoreable || (record.outcome !== 'win' && record.outcome !== 'loss')) continue
    if (record.eventDate < from || record.eventDate >= before) continue
    if (record.personId !== team && record.opponentId !== team) continue
    played += 1
    const winner = record.outcome === 'win' ? record.personId : record.opponentId
    if (winner === team) wins += 1
  }
  return { played, winRate: played === 0 ? null : wins / played }
}

function formatEloWalk(records: BacktestRecord[]): Map<string, number[]> {
  const ratings = new Map<string, number>()
  const key = (format: string, team: string) => `${format}::${team}`
  const read = (format: string, team: string) => ratings.get(key(format, team)) ?? 1500
  const dated = records
    .filter((record) => record.scoreable && (record.outcome === 'win' || record.outcome === 'loss') && record.cricketFormat)
    .sort((left, right) => left.eventDate.localeCompare(right.eventDate) || left.id.localeCompare(right.id))
  const byDate = new Map<string, BacktestRecord[]>()
  for (const record of dated) {
    const list = byDate.get(record.eventDate) ?? []
    list.push(record)
    byDate.set(record.eventDate, list)
  }
  const out = new Map<string, number[]>()
  for (const date of [...byDate.keys()].sort()) {
    const day = byDate.get(date) ?? []
    const pending: { record: BacktestRecord; winner: string; loser: string; format: string }[] = []
    for (const record of day) {
      const format = record.cricketFormat ?? 't20'
      const [sideA, sideB] = [record.personId, record.opponentId].sort((left, right) => left.localeCompare(right))
      const ratingA = read(format, sideA)
      const ratingB = read(format, sideB)
      const probabilityA = 1 / (1 + 10 ** ((ratingB - ratingA) / 400))
      out.set(record.id, [probabilityA, 1 - probabilityA])
      const winner = record.outcome === 'win' ? record.personId : record.opponentId
      const loser = winner === record.personId ? record.opponentId : record.personId
      pending.push({ record, winner, loser, format })
    }
    for (const row of pending) {
      const winnerRating = read(row.format, row.winner)
      const loserRating = read(row.format, row.loser)
      const expected = 1 / (1 + 10 ** ((loserRating - winnerRating) / 400))
      ratings.set(key(row.format, row.winner), winnerRating + 24 * (1 - expected))
      ratings.set(key(row.format, row.loser), loserRating + 24 * (0 - (1 - expected)))
    }
  }
  return out
}

function parseRound(eventName: string): number | null {
  const match = /round\s+(\d+)/i.exec(eventName)
  return match ? Number(match[1]) : null
}

function playerDrawRates(records: BacktestRecord[]): Map<string, { rate: number; games: number }> {
  const ordered = [...records]
    .filter((record) => record.scoreable && record.outcome)
    .sort((left, right) => left.eventDate.localeCompare(right.eventDate) || left.id.localeCompare(right.id))
  const draws = new Map<string, number>()
  const games = new Map<string, number>()
  const out = new Map<string, { rate: number; games: number }>()
  let open = ''
  let pending: BacktestRecord[] = []
  const flush = () => {
    for (const record of pending) {
      for (const player of [record.personId, record.opponentId]) {
        games.set(player, (games.get(player) ?? 0) + 1)
        if (record.outcome === 'draw') draws.set(player, (draws.get(player) ?? 0) + 1)
      }
    }
    pending = []
  }
  for (const record of ordered) {
    if (open && record.eventDate !== open) flush()
    open = record.eventDate
    const whiteGames = games.get(record.personId) ?? 0
    const blackGames = games.get(record.opponentId) ?? 0
    const whiteRate = whiteGames === 0 ? 0.5 : (draws.get(record.personId) ?? 0) / whiteGames
    const blackRate = blackGames === 0 ? 0.5 : (draws.get(record.opponentId) ?? 0) / blackGames
    out.set(record.id, { rate: (whiteRate + blackRate) / 2, games: whiteGames + blackGames })
    pending.push(record)
  }
  return out
}

async function readCache<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as T
  } catch {
    return null
  }
}

async function writeCache(file: string, value: unknown): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, `${JSON.stringify(value)}\n`)
}

function withCandidate(config: ScoringConfig, patch: { kFactor?: number; windowMonths?: number; decayHalfLifeMonths?: number }): ScoringConfig {
  return {
    ...config,
    windowMonths: patch.windowMonths ?? config.windowMonths,
    decayHalfLifeMonths: patch.decayHalfLifeMonths ?? config.decayHalfLifeMonths,
    elo: { ...config.elo, kFactor: patch.kFactor ?? config.elo.kFactor },
  }
}

export async function runAccuracyResearch(root = process.cwd()): Promise<AccuracyResearchReport> {
  const cacheDir = path.join(root, 'data/research/cache')
  const long = await readBacktestDataset(path.join(root, 'data/backtests/cricket-long.json'))
  const cricket = await readBacktestDataset(path.join(root, 'data/backtests/cricket.json'))
  const chess = await readBacktestDataset(path.join(root, 'data/backtests/chess.json'))
  const track = JSON.parse(await readFile(path.join(root, 'data/live/track.json'), 'utf8')) as TrackFile
  const cricketChampion = championOf(track, 'cricket')
  const chessChampion = championOf(track, 'chess')
  const cricketRecords = mergeCricket(long.records, cricket.records)
  const cricketById = cricketRecordMap(cricketRecords)

  const cricketCache = path.join(cacheDir, 'cricket-walk.json')
  let cricketRows = await readCache<FeatureRow[]>(cricketCache)
  if (!cricketRows) {
    console.error(`cricket: walk ${cricketRecords.length} merged rows`)
    cricketRows = walkCricket({
      config: cricketChampion.parameters,
      records: cricketRecords,
      onProgress: (done, total) => {
        if (done === 1 || done === total || done % 400 === 0) console.error(`cricket dates ${done}/${total}`)
      },
    })
    await writeCache(cricketCache, cricketRows)
  } else {
    console.error(`cricket: loaded ${cricketRows.length} cached walk rows`)
  }

  const chessCache = path.join(cacheDir, 'chess-walk.json')
  let chessRows = await readCache<FeatureRow[]>(chessCache)
  if (!chessRows) {
    console.error(`chess: walk ${chess.records.length} games`)
    chessRows = walkChess({
      config: chessChampion.parameters,
      records: chess.records,
      onProgress: (done, total) => {
        if (done === 1 || done === total || done % 40 === 0) console.error(`chess dates ${done}/${total}`)
      },
    })
    await writeCache(chessCache, chessRows)
  } else {
    console.error(`chess: loaded ${chessRows.length} cached walk rows`)
  }

  const cricketTrain = cricketRows.filter((row) => row.date <= CRICKET_TRAIN_THROUGH)
  const cricketTest = cricketRows.filter((row) => row.date >= CRICKET_TEST_FROM)
  const chessTrain = chessRows.filter((row) => row.date <= CHESS_TRAIN_THROUGH)
  const chessTest = chessRows.filter((row) => row.date >= CHESS_TEST_FROM)

  const cricketFits = fitCricketChallengers(cricketTrain, cricketRows)
  const chessFits = fitChessChallengers(chessTrain, chessRows)
  const cricketLogistic = trainBinary(cricketTrain)
  const chessLogistic = trainMultinomial(chessTrain)
  const chessDrawRates = drawRateProbabilities(chessRows, new Set(chessTest.map((row) => row.id)))

  const cricketChampionHeld = cricketTest.map((row) => scored(row.champion, row.actual))
  const cricketCoinHeld = cricketTest.map((row) => scored(coin(2), row.actual))
  const chessChampionHeld = chessTest.map((row) => scored(row.champion, row.actual))
  const chessCoinHeld = chessTest.map((row) => scored(coin(3), row.actual))
  const chessDrawHeld = chessTest.map((row) => scored(chessDrawRates.get(row.id) ?? coin(3), row.actual))

  const cricketModels: ModelComparison[] = [
    { id: 'champion', label: 'Champion 0.2.0-draft', metrics: metricsOf(cricketChampionHeld), vsChampionLogLoss: null, vsChampionBrier: null },
    { id: 'coin-flip', label: 'Coin flip', metrics: metricsOf(cricketCoinHeld), vsChampionLogLoss: compareToChampion(cricketCoinHeld, cricketChampionHeld).vsChampionLogLoss, vsChampionBrier: compareToChampion(cricketCoinHeld, cricketChampionHeld).vsChampionBrier },
  ]
  const logisticHeld = cricketTest.map((row) => {
    const features = cricketLogistic.homeUsed ? [row.gap, row.home] : [row.gap]
    const probability = predictBinary(cricketLogistic.fit.coefficients, features)
    return scored([probability, 1 - probability], row.actual)
  })
  cricketModels.push({
    id: 'logistic-rating-gap',
    label: 'Logistic regression',
    metrics: metricsOf(logisticHeld),
    ...compareToChampion(logisticHeld, cricketChampionHeld),
  })
  for (const id of CRICKET_MODEL_IDS) {
    const rows = cricketTest.map((row) => scored(predictCricketChallenger(cricketFits, id, row), row.actual))
    cricketModels.push({
      id,
      label: id,
      metrics: metricsOf(rows),
      ...compareToChampion(rows, cricketChampionHeld),
    })
  }

  const chessModels: ModelComparison[] = [
    { id: 'champion', label: 'Champion 0.3.0-draft', metrics: metricsOf(chessChampionHeld), vsChampionLogLoss: null, vsChampionBrier: null },
    { id: 'coin-flip', label: 'Three-way coin', metrics: metricsOf(chessCoinHeld), ...compareToChampion(chessCoinHeld, chessChampionHeld) },
    { id: 'draw-rate', label: 'Draw-rate baseline', metrics: metricsOf(chessDrawHeld), ...compareToChampion(chessDrawHeld, chessChampionHeld) },
  ]
  const chessLogisticHeld = chessTest.map((row) => scored(predictMultinomial(chessLogistic.fit, [1, row.gap]), row.actual))
  chessModels.push({
    id: 'logistic-multinomial',
    label: 'Multinomial logistic regression',
    metrics: metricsOf(chessLogisticHeld),
    ...compareToChampion(chessLogisticHeld, chessChampionHeld),
  })
  for (const id of CHESS_MODEL_IDS) {
    const rows = chessTest.map((row) => scored(predictChessChallenger(chessFits, id, row), row.actual))
    chessModels.push({
      id,
      label: id,
      metrics: metricsOf(rows),
      ...compareToChampion(rows, chessChampionHeld),
    })
  }

  // Live December cricket scorecard from locked forecasts.
  const decemberLocked = track.predictions.filter((prediction) => prediction.sport === 'cricket' && prediction.startsAt.startsWith('2026-12'))
  const liveRows: {
    prediction: (typeof decemberLocked)[number]
    fixture: TrackFile['fixtures'][number]
    evaluation: TrackFile['evaluations'][number]
    record: BacktestRecord | undefined
    probabilities: number[]
    actualIndex: number
    favourite: { index: number; probability: number }
  }[] = []
  for (const prediction of decemberLocked) {
    const evaluation = track.evaluations.find((row) => row.predictionId === prediction.id)
    const fixture = track.fixtures.find((row) => row.id === prediction.fixtureId)
    if (!evaluation || !fixture) continue
    const ids = prediction.probabilities.map((outcome) => outcome.id)
    const actualIndex = ids.indexOf(evaluation.actualId)
    if (actualIndex < 0) continue
    const probabilities = prediction.probabilities.map((outcome) => outcome.probability)
    liveRows.push({
      prediction,
      fixture,
      evaluation,
      record: fixture.resultId ? cricketById.get(fixture.resultId) : undefined,
      probabilities,
      actualIndex,
      favourite: favouriteProbability(probabilities),
    })
  }
  const liveScored = liveRows.map((row) => scored(row.probabilities, row.actualIndex))
  const liveFavourite = liveRows.map((row) => ({
    predicted: row.favourite.probability,
    hit: row.favourite.index === row.actualIndex ? 1 : 0,
  }))
  const liveCalibration: CalibrationFit = calibrationSlope(
    liveRows.map((row) => row.probabilities[0]),
    liveRows.map((row) => (row.actualIndex === 0 ? 1 : 0)),
  )
  const liveReliability = reliability(liveFavourite)
  const octoberLocked = track.predictions.filter((prediction) => prediction.sport === 'cricket' && prediction.startsAt < '2026-12')
  const octoberScored: ScoredProbability[] = []
  for (const prediction of octoberLocked) {
    const evaluation = track.evaluations.find((row) => row.predictionId === prediction.id)
    if (!evaluation) continue
    const ids = prediction.probabilities.map((outcome) => outcome.id)
    const actualIndex = ids.indexOf(evaluation.actualId)
    if (actualIndex < 0) continue
    octoberScored.push(scored(prediction.probabilities.map((outcome) => outcome.probability), actualIndex))
  }

  const liveSlices = {
    format: sliceScores(
      liveRows.map((row) => ({
        label: row.fixture.cricketFormat ?? row.record?.cricketFormat ?? 'unknown',
        probabilities: row.probabilities,
        actualIndex: row.actualIndex,
      })),
    ),
    membership: sliceScores(
      liveRows.map((row) => ({
        label: membershipLabel(row.record, row.fixture.entrants.map((entrant) => entrant.personId)),
        probabilities: row.probabilities,
        actualIndex: row.actualIndex,
      })),
    ),
    home: sliceScores(
      liveRows.map((row) => ({
        label: row.fixture.homeId ? 'home side named' : 'neutral or unknown',
        probabilities: row.probabilities,
        actualIndex: row.actualIndex,
      })),
    ),
  }

  const heldSlices = {
    format: sliceScores(
      cricketTest.map((row) => ({ label: row.format, probabilities: row.champion, actualIndex: row.actual })),
    ),
    membership: sliceScores(
      cricketTest.map((row) => {
        const record = cricketById.get(row.id)
        return {
          label: membershipLabel(record, [row.sideA, row.sideB]),
          probabilities: row.champion,
          actualIndex: row.actual,
        }
      }),
    ),
    home: sliceScores(
      cricketTest.map((row) => ({
        label: row.home === 0 ? 'neutral or unknown' : 'home side named',
        probabilities: row.champion,
        actualIndex: row.actual,
      })),
    ),
  }

  const heldFavourite = cricketTest.map((row) => {
    const favourite = favouriteProbability(row.champion)
    return { predicted: favourite.probability, hit: favourite.index === row.actual ? 1 : 0 }
  })
  const heldCalibration = calibrationSlope(
    cricketTest.map((row) => row.champion[0]),
    cricketTest.map((row) => (row.actual === 0 ? 1 : 0)),
  )
  const heldReliability = reliability(heldFavourite)

  const sparseSlices = sliceScores(
    cricketTest.map((row) => {
      const playedA = recentForm(cricketRecords, row.sideA, row.date, 90).played
      const playedB = recentForm(cricketRecords, row.sideB, row.date, 90).played
      const label = Math.min(playedA, playedB) < 3 ? 'a side has fewer than 3 matches in 90 days' : 'both sides have 3 or more matches in 90 days'
      return { label, probabilities: row.champion, actualIndex: row.actual }
    }),
  )

  const liveWalkForward: ScoredProbability[] = []
  const liveGlicko: ScoredProbability[] = []
  for (const row of liveRows) {
    const walkRow = cricketRows.find((candidate) => candidate.id === row.fixture.resultId)
    if (!walkRow) continue
    const actualIndex = walkRow.outcomeIds.indexOf(row.evaluation.actualId)
    if (actualIndex < 0) continue
    liveWalkForward.push(scored(walkRow.champion, actualIndex))
    liveGlicko.push(scored(predictCricketChallenger(cricketFits, 'glicko-2', walkRow), actualIndex))
  }

  const formSlices = sliceScores(
    cricketTest.map((row) => {
      const formA = recentForm(cricketRecords, row.sideA, row.date, 90)
      const formB = recentForm(cricketRecords, row.sideB, row.date, 90)
      const favourite = favouriteProbability(row.champion)
      const favouriteTeam = favourite.index === 0 ? row.sideA : row.sideB
      const other = favouriteTeam === row.sideA ? row.sideB : row.sideA
      const favForm = favouriteTeam === row.sideA ? formA : formB
      const othForm = other === row.sideA ? formA : formB
      let label = 'form agrees or unknown'
      if (favForm.winRate != null && othForm.winRate != null && favForm.played >= 3 && othForm.played >= 3) {
        label = favForm.winRate + 0.05 < othForm.winRate ? 'favourite colder than opponent' : 'form agrees or unknown'
      }
      return { label, probabilities: row.champion, actualIndex: row.actual }
    }),
  )

  const worstLive: WorstMiss[] = liveRows
    .filter((row) => row.favourite.index !== row.actualIndex)
    .sort((left, right) => right.favourite.probability - left.favourite.probability || right.evaluation.logLoss - left.evaluation.logLoss)
    .slice(0, 10)
    .map((row) => {
      const names = row.prediction.probabilities.map((outcome) => outcome.id)
      const favourite = names[row.favourite.index]
      const winner = names[row.actualIndex]
      const associate = associateInvolved(row.record, names)
      const reasons: string[] = []
      if (row.favourite.probability >= 0.65) reasons.push('high favourite probability missed')
      if (associate) reasons.push('associate side involved')
      if ((row.fixture.cricketFormat ?? row.record?.cricketFormat) === 'odi') reasons.push('ODI')
      if (row.fixture.homeId && row.fixture.homeId !== winner) reasons.push('home side lost')
      if (row.fixture.homeId && row.fixture.homeId === winner && favourite !== winner) reasons.push('home side won against the favourite')
      reasons.push('forecast locked on 30 Nov 2026, so later December results were not in the rating')
      return {
        date: row.fixture.startsAt.slice(0, 10),
        match: row.fixture.name,
        format: row.fixture.cricketFormat ?? row.record?.cricketFormat ?? 'unknown',
        favourite,
        favouriteProbability: row.favourite.probability,
        winner,
        logLoss: row.evaluation.logLoss,
        homeId: row.fixture.homeId,
        associateInvolved: associate,
        lockedAt: row.prediction.lockedAt,
        whatWentWrong: reasons.join('; '),
      }
    })

  // Rounds
  const rounds: RoundResult[] = []

  const temperature = fitTemperature(cricketTrain.map((row) => ({ probabilities: row.champion, actualIndex: row.actual })))
  const cricketTempHeld = cricketTest.map((row) => scored(applyTemperature(row.champion, temperature), row.actual))
  const tempCompare = compareToChampion(cricketTempHeld, cricketChampionHeld)
  const tempDecision = keepDecision({
    candidate: metricsOf(cricketTempHeld),
    champion: metricsOf(cricketChampionHeld),
    baseline: metricsOf(cricketCoinHeld),
    vsChampionLogLoss: tempCompare.vsChampionLogLoss,
  })
  rounds.push({
    sport: 'cricket',
    round: 1,
    change: `Temperature-scale the champion, T=${temperature.toFixed(3)} fit on matches through 2025-12-31 only`,
    heldOutN: cricketTest.length,
    candidate: metricsOf(cricketTempHeld),
    champion: metricsOf(cricketChampionHeld),
    baseline: metricsOf(cricketCoinHeld),
    vsChampionLogLoss: tempCompare.vsChampionLogLoss,
    ...tempDecision,
  })

  const homeElo = fitHomeElo(
    cricketTrain.map((row) => ({ probabilityA: row.champion[0], home: row.home, actual: row.actual })),
  )
  const cricketHomeHeld = cricketTest.map((row) => scored(applyHome(row.champion[0], row.home, homeElo), row.actual))
  const homeCompare = compareToChampion(cricketHomeHeld, cricketChampionHeld)
  const homeDecision = keepDecision({
    candidate: metricsOf(cricketHomeHeld),
    champion: metricsOf(cricketChampionHeld),
    baseline: metricsOf(cricketCoinHeld),
    vsChampionLogLoss: homeCompare.vsChampionLogLoss,
  })
  rounds.push({
    sport: 'cricket',
    round: 2,
    change: `Add a home Elo offset of ${homeElo} to the champion, fit on training matches only`,
    heldOutN: cricketTest.length,
    candidate: metricsOf(cricketHomeHeld),
    champion: metricsOf(cricketChampionHeld),
    baseline: metricsOf(cricketCoinHeld),
    vsChampionLogLoss: homeCompare.vsChampionLogLoss,
    ...homeDecision,
  })

  const associateShrink = fitAssociateShrink(
    cricketTrain.map((row) => ({
      probabilities: row.champion,
      actual: row.actual,
      associate: associateInvolved(cricketById.get(row.id), [row.sideA, row.sideB]),
    })),
  )
  const cricketAssocHeld = cricketTest.map((row) => {
    const associate = associateInvolved(cricketById.get(row.id), [row.sideA, row.sideB])
    return scored(associate ? shrinkTowardHalf(row.champion, associateShrink) : row.champion, row.actual)
  })
  const assocCompare = compareToChampion(cricketAssocHeld, cricketChampionHeld)
  const assocDecision = keepDecision({
    candidate: metricsOf(cricketAssocHeld),
    champion: metricsOf(cricketChampionHeld),
    baseline: metricsOf(cricketCoinHeld),
    vsChampionLogLoss: assocCompare.vsChampionLogLoss,
  })
  rounds.push({
    sport: 'cricket',
    round: 3,
    change: `Shrink associate-involved champion probabilities toward 0.5 by ${associateShrink}, fit on training only`,
    heldOutN: cricketTest.length,
    candidate: metricsOf(cricketAssocHeld),
    champion: metricsOf(cricketChampionHeld),
    baseline: metricsOf(cricketCoinHeld),
    vsChampionLogLoss: assocCompare.vsChampionLogLoss,
    ...assocDecision,
  })

  const formatWalk = formatEloWalk(cricketRecords)
  const formatHeld = cricketTest.map((row) => scored(formatWalk.get(row.id) ?? coin(2), row.actual))
  const formatCompare = compareToChampion(formatHeld, cricketChampionHeld)
  const formatDecision = keepDecision({
    candidate: metricsOf(formatHeld),
    champion: metricsOf(cricketChampionHeld),
    baseline: metricsOf(cricketCoinHeld),
    vsChampionLogLoss: formatCompare.vsChampionLogLoss,
  })
  rounds.push({
    sport: 'cricket',
    round: 4,
    change: 'Replace the pooled champion with a walk-forward Elo kept separately for Test, ODI and T20I, K=24',
    heldOutN: cricketTest.length,
    candidate: metricsOf(formatHeld),
    champion: metricsOf(cricketChampionHeld),
    baseline: metricsOf(cricketCoinHeld),
    vsChampionLogLoss: formatCompare.vsChampionLogLoss,
    ...formatDecision,
  })

  const glickoHeld = cricketTest.map((row) => scored(predictCricketChallenger(cricketFits, 'glicko-2', row), row.actual))
  const glickoCompare = compareToChampion(glickoHeld, cricketChampionHeld)
  const glickoDecision = keepDecision({
    candidate: metricsOf(glickoHeld),
    champion: metricsOf(cricketChampionHeld),
    baseline: metricsOf(cricketCoinHeld),
    vsChampionLogLoss: glickoCompare.vsChampionLogLoss,
  })
  rounds.push({
    sport: 'cricket',
    round: 5,
    change: 'Score the existing Glicko-2 cricket challenger, home edge fit on training only, ratings from earlier dates only',
    heldOutN: cricketTest.length,
    candidate: metricsOf(glickoHeld),
    champion: metricsOf(cricketChampionHeld),
    baseline: metricsOf(cricketCoinHeld),
    vsChampionLogLoss: glickoCompare.vsChampionLogLoss,
    ...glickoDecision,
  })

  // K-factor / window walks on cricket.json, which already covers the 12-month champion window for 2026.
  const kCandidates: { label: string; patch: { kFactor?: number; windowMonths?: number; decayHalfLifeMonths?: number } }[] = [
    { label: 'K=16, window 12, half-life 6', patch: { kFactor: 16 } },
    { label: 'K=32, window 12, half-life 6', patch: { kFactor: 32 } },
    { label: 'K=24, window 18, half-life 6', patch: { windowMonths: 18 } },
    { label: 'K=24, window 12, half-life 4', patch: { decayHalfLifeMonths: 4 } },
  ]
  const kScores: { label: string; metrics: MetricSummary }[] = [
    { label: 'champion K=24, window 12, half-life 6', metrics: metricsOf(cricketChampionHeld) },
  ]
  for (const candidate of kCandidates) {
    const cacheFile = path.join(cacheDir, `cricket-walk-${candidate.label.replaceAll(/[^a-z0-9]+/gi, '-')}.json`)
    let rows = await readCache<FeatureRow[]>(cacheFile)
    if (!rows) {
      console.error(`cricket retune walk: ${candidate.label}`)
      rows = walkCricket({
        config: withCandidate(cricketChampion.parameters, candidate.patch),
        records: cricket.records,
      })
      await writeCache(cacheFile, rows)
    }
    const held = rows.filter((row) => row.date >= CRICKET_TEST_FROM)
    kScores.push({ label: candidate.label, metrics: metricsOf(held.map((row) => scored(row.champion, row.actual))) })
  }

  const chessGlickoHeld = chessTest.map((row) => scored(predictChessChallenger(chessFits, 'glicko-2', row), row.actual))
  const chessGlickoCompare = compareToChampion(chessGlickoHeld, chessChampionHeld)
  const chessGlickoDecision = keepDecision({
    candidate: metricsOf(chessGlickoHeld),
    champion: metricsOf(chessChampionHeld),
    baseline: metricsOf(chessDrawHeld),
    vsChampionLogLoss: chessGlickoCompare.vsChampionLogLoss,
  })
  rounds.push({
    sport: 'chess',
    round: 1,
    change: 'Score the existing Glicko-2 chess challenger on the full held-out set',
    heldOutN: chessTest.length,
    candidate: metricsOf(chessGlickoHeld),
    champion: metricsOf(chessChampionHeld),
    baseline: metricsOf(chessDrawHeld),
    vsChampionLogLoss: chessGlickoCompare.vsChampionLogLoss,
    ...chessGlickoDecision,
  })

  const chessRfHeld = chessTest.map((row) => scored(predictChessChallenger(chessFits, 'random-forest', row), row.actual))
  const chessRfCompare = compareToChampion(chessRfHeld, chessChampionHeld)
  const chessRfDecision = keepDecision({
    candidate: metricsOf(chessRfHeld),
    champion: metricsOf(chessChampionHeld),
    baseline: metricsOf(chessDrawHeld),
    vsChampionLogLoss: chessRfCompare.vsChampionLogLoss,
  })
  rounds.push({
    sport: 'chess',
    round: 2,
    change: 'Score the existing random-forest chess challenger on the full held-out set',
    heldOutN: chessTest.length,
    candidate: metricsOf(chessRfHeld),
    champion: metricsOf(chessChampionHeld),
    baseline: metricsOf(chessDrawHeld),
    vsChampionLogLoss: chessRfCompare.vsChampionLogLoss,
    ...chessRfDecision,
  })

  const drawFit = fitBinaryLogistic(
    chessTrain.map((row) => ({
      x: [1, Math.abs(row.gap)],
      y: (row.actual === 1 ? 1 : 0) as 0 | 1,
    })),
  )
  const decisiveFit = fitBinaryLogistic(
    chessTrain
      .filter((row) => row.actual !== 1)
      .map((row) => ({
        x: [1, row.gap],
        y: (row.actual === 0 ? 1 : 0) as 0 | 1,
      })),
  )
  function gapDrawProbabilities(row: FeatureRow): number[] {
    const draw = predictBinary(drawFit.coefficients, [1, Math.abs(row.gap)])
    const whiteGivenDecisive = predictBinary(decisiveFit.coefficients, [1, row.gap])
    const decisive = 1 - draw
    return [decisive * whiteGivenDecisive, draw, decisive * (1 - whiteGivenDecisive)]
  }
  const chessGapHeld = chessTest.map((row) => scored(gapDrawProbabilities(row), row.actual))
  const chessGapCompare = compareToChampion(chessGapHeld, chessChampionHeld)
  const chessGapDecision = keepDecision({
    candidate: metricsOf(chessGapHeld),
    champion: metricsOf(chessChampionHeld),
    baseline: metricsOf(chessDrawHeld),
    vsChampionLogLoss: chessGapCompare.vsChampionLogLoss,
  })
  rounds.push({
    sport: 'chess',
    round: 3,
    change: 'Two-stage model: P(draw) from |rating gap|, then White vs Black from the signed gap, both fit on training games only',
    heldOutN: chessTest.length,
    candidate: metricsOf(chessGapHeld),
    champion: metricsOf(chessChampionHeld),
    baseline: metricsOf(chessDrawHeld),
    vsChampionLogLoss: chessGapCompare.vsChampionLogLoss,
    ...chessGapDecision,
  })

  const drawRatesByGame = playerDrawRates(chess.records)
  const tendencyFit = fitMultinomialLogistic(
    chessTrain.map((row) => {
      const tendency = drawRatesByGame.get(row.id)?.rate ?? 0.5
      return { x: [1, row.gap, tendency], y: row.actual }
    }),
    3,
  )
  const chessTendHeld = chessTest.map((row) => {
    const tendency = drawRatesByGame.get(row.id)?.rate ?? 0.5
    return scored(predictMultinomial(tendencyFit, [1, row.gap, tendency]), row.actual)
  })
  const chessTendCompare = compareToChampion(chessTendHeld, chessChampionHeld)
  const chessTendDecision = keepDecision({
    candidate: metricsOf(chessTendHeld),
    champion: metricsOf(chessChampionHeld),
    baseline: metricsOf(chessDrawHeld),
    vsChampionLogLoss: chessTendCompare.vsChampionLogLoss,
  })
  rounds.push({
    sport: 'chess',
    round: 4,
    change: 'Multinomial logistic on rating gap plus each pair’s earlier draw rate, fit on training games only',
    heldOutN: chessTest.length,
    candidate: metricsOf(chessTendHeld),
    champion: metricsOf(chessChampionHeld),
    baseline: metricsOf(chessDrawHeld),
    vsChampionLogLoss: chessTendCompare.vsChampionLogLoss,
    ...chessTendDecision,
  })

  // Chess 14-20 Dec slice, scored with the same held-out fits.
  const decemberChess = chessTest.filter((row) => row.date >= '2026-12-14' && row.date <= '2026-12-20')
  const decemberChessRecords = chess.records.filter((record) => record.eventDate >= '2026-12-14' && record.eventDate <= '2026-12-20')
  function chessSliceMetrics(probabilities: (row: FeatureRow) => number[]): MetricSummary {
    return metricsOf(decemberChess.map((row) => scored(probabilities(row), row.actual)))
  }
  const decemberChessModels = {
    champion: chessSliceMetrics((row) => row.champion),
    drawRate: chessSliceMetrics((row) => chessDrawRates.get(row.id) ?? coin(3)),
    glicko: chessSliceMetrics((row) => predictChessChallenger(chessFits, 'glicko-2', row)),
    forest: chessSliceMetrics((row) => predictChessChallenger(chessFits, 'random-forest', row)),
    logistic: chessSliceMetrics((row) => predictMultinomial(chessLogistic.fit, [1, row.gap])),
    gapDraw: chessSliceMetrics(gapDrawProbabilities),
    tendency: chessSliceMetrics((row) => {
      const tendency = drawRatesByGame.get(row.id)?.rate ?? 0.5
      return predictMultinomial(tendencyFit, [1, row.gap, tendency])
    }),
  }
  const decemberPicks = {
    championDrawPicks: decemberChess.filter((row) => favouriteProbability(row.champion).index === 1).length,
    glickoDrawPicks: decemberChess.filter((row) => favouriteProbability(predictChessChallenger(chessFits, 'glicko-2', row)).index === 1).length,
    forestDrawPicks: decemberChess.filter((row) => favouriteProbability(predictChessChallenger(chessFits, 'random-forest', row)).index === 1).length,
    draws: decemberChess.filter((row) => row.actual === 1).length,
    decisive: decemberChess.filter((row) => row.actual !== 1).length,
  }

  const decisiveHeld = chessTest.filter((row) => row.actual !== 1)
  const decisiveDiagnosis = {
    n: decisiveHeld.length,
    championPicksDraw: decisiveHeld.filter((row) => favouriteProbability(row.champion).index === 1).length,
    meanAbsGap: mean(decisiveHeld.map((row) => Math.abs(row.gap))),
    drawMeanAbsGap: mean(chessTest.filter((row) => row.actual === 1).map((row) => Math.abs(row.gap))),
    whiteWins: chessTest.filter((row) => row.actual === 0).length,
    blackWins: chessTest.filter((row) => row.actual === 2).length,
    draws: chessTest.filter((row) => row.actual === 1).length,
    roundsKnown: chessTest.filter((row) => parseRound(chess.records.find((record) => record.id === row.id)?.eventName ?? '') != null).length,
    timeControls: [...new Set(chess.records.map((record) => record.timeControl ?? 'unknown'))],
  }

  const liveChampionMetrics = metricsOf(liveScored)
  const octoberMetrics = metricsOf(octoberScored)
  const report: AccuracyResearchReport = {
    schema: 'accuracy-research/1',
    publication: 'backtest-only',
    publicSite: false,
    generatedAt: new Date().toISOString(),
    disclaimer: 'For demonstration only, not betting advice. 18+ if you gamble. https://www.begambleaware.org/',
    altersLockedForecasts: false,
    championUnchanged: true,
    cricket: {
      championId: cricketChampion.id,
      trainThrough: CRICKET_TRAIN_THROUGH,
      trainN: cricketTrain.length,
      heldOutN: cricketTest.length,
      heldOutFrom: cricketTest[0]?.date ?? null,
      heldOutTo: cricketTest[cricketTest.length - 1]?.date ?? null,
      liveDecember: {
        locked: decemberLocked.length,
        scored: liveRows.length,
        lockedAt: '2026-11-30T23:59:50.000Z',
        metrics: liveChampionMetrics,
        favouriteHits: liveRows.filter((row) => row.favourite.index === row.actualIndex).length,
        calibration: liveCalibration,
        reliability: liveReliability,
        ece: expectedCalibrationError(liveReliability),
        slices: liveSlices,
        unscored: decemberLocked
          .filter((prediction) => !track.evaluations.some((row) => row.predictionId === prediction.id))
          .map((prediction) => track.fixtures.find((fixture) => fixture.id === prediction.fixtureId)?.name ?? prediction.fixtureId),
      },
      liveOctober: {
        scored: octoberScored.length,
        metrics: octoberMetrics,
      },
      heldOutChampion: {
        metrics: metricsOf(cricketChampionHeld),
        calibration: heldCalibration,
        reliability: heldReliability,
        ece: expectedCalibrationError(heldReliability),
        favouriteHitRate: mean(heldFavourite.map((row) => row.hit)),
        meanFavourite: mean(heldFavourite.map((row) => row.predicted)),
        slices: heldSlices,
        form: formSlices,
        sparseActivity: sparseSlices,
      },
      liveDecemberWalkForward: {
        n: liveWalkForward.length,
        metrics: metricsOf(liveWalkForward),
        note: 'Same champion engine, but ratings update after each earlier December date. Live locks all used ratings frozen on 30 Nov 2026.',
      },
      liveDecemberGlicko: {
        n: liveGlicko.length,
        metrics: metricsOf(liveGlicko),
        note: 'Glicko-2 scored after the fact on the same December results. These probabilities were not locked and are not a live forecast.',
      },
      models: cricketModels,
      kWindow: kScores,
      worstLiveMisses: worstLive,
      toss: {
        inBacktestFile: false,
        inCricsheetSource: true,
        usableAtLock: false,
        reason:
          'December cricket forecasts were locked at 2026-11-30T23:59:50.000Z, and live locks use 00:00 UTC on the match date. The toss is not known then. cricket.json does not store the toss. Toss is unusable as a pre-lock feature.',
      },
      bookmakerOdds: {
        decemberLiveMatchesWithOddsInRepo: 0,
        note: 'The committed market benchmark ends on 2026-10-27. The public closing-price CSV used by that study also ends on 2026-10-27, so the reported 20 December matches with bookmaker odds cannot be re-verified from repo data. Odds were not used as a model input.',
      },
    },
    chess: {
      championId: chessChampion.id,
      trainThrough: CHESS_TRAIN_THROUGH,
      trainN: chessTrain.length,
      heldOutN: chessTest.length,
      heldOutFrom: chessTest[0]?.date ?? null,
      heldOutTo: chessTest[chessTest.length - 1]?.date ?? null,
      models: chessModels,
      heldOutChampionCalibration: calibrationSlope(
        chessTest.map((row) => row.champion[1]),
        chessTest.map((row) => (row.actual === 1 ? 1 : 0)),
      ),
      december14to20: {
        n: decemberChess.length,
        recordsInFile: decemberChessRecords.length,
        draws: decemberPicks.draws,
        decisive: decemberPicks.decisive,
        picks: decemberPicks,
        models: decemberChessModels,
      },
      decisiveDiagnosis: {
      ...decisiveDiagnosis,
      championAlwaysPicksDraw: chessTest.every((row) => favouriteProbability(row.champion).index === 1),
      glickoAlwaysPicksDraw: chessTest.every((row) => favouriteProbability(predictChessChallenger(chessFits, 'glicko-2', row)).index === 1),
    },
      liveLocks: track.predictions
        .filter((prediction) => prediction.sport === 'chess')
        .map((prediction) => {
          const evaluation = track.evaluations.find((row) => row.predictionId === prediction.id)
          return {
            fixtureId: prediction.fixtureId,
            startsAt: prediction.startsAt,
            probabilities: prediction.probabilities,
            actualId: evaluation?.actualId ?? null,
            logLoss: evaluation?.logLoss ?? null,
          }
        }),
    },
    rounds,
    recommendations: {
      cricket: glickoDecision.kept
        ? {
            model: 'glicko-2',
            expectedImprovement: glickoCompare.vsChampionLogLoss,
            caveat: 'Research only. The live champion stays cricket-0.2.0-draft. Promotion is manual and must not rewrite locked forecasts. Glicko-2 uses career ratings from 2002, while the champion is a 12-month window.',
          }
        : {
            model: 'cricket-0.2.0-draft',
            expectedImprovement: null,
            caveat: 'No cricket change cleared the keep rule on held-out log loss.',
          },
      chess: chessGlickoDecision.kept
        ? {
            model: 'glicko-2',
            expectedImprovement: chessGlickoCompare.vsChampionLogLoss,
            caveat: 'Research only. The live champion stays chess-0.3.0-draft. A switch needs a robust held-out win and a manual sign-off. December 14-20 is a small, high-draw slice and is not the promotion sample.',
          }
        : {
            model: 'chess-0.3.0-draft',
            expectedImprovement: null,
            caveat: 'No chess change cleared the keep rule on the full held-out set.',
          },
    },
  }

  await mkdir(path.join(root, 'data/research'), { recursive: true })
  await writeFile(path.join(root, 'data/research/accuracy-2026-12.json'), `${JSON.stringify(report, null, 2)}\n`)
  return report
}
