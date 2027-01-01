import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { readBacktestDataset } from '../lib/backtests/dataset'
import type { BacktestRecord } from '../lib/backtests/types'
import { challengerMatches, publicReport, type ShadowFixture, type ShadowPrediction } from '../lib/challengers/shadow'
import { scoreStudy, type FeatureRow, type ScoredRow } from '../lib/challengers/study'
import type { ChallengerStudyPublic } from '../lib/challengers/types'
import { walkChess, walkCricket } from '../lib/challengers/walk'
import type { ScoringConfig } from '../lib/scoring/types'

/**
 * Fit challengers and write a shadow file. This does not edit data/live/track.json,
 * does not retune K / half-life / recent weight, and does not promote a model.
 */

const CRICKET_TRAIN_THROUGH = '2025-12-31'
const CRICKET_TEST_FROM = '2026-01-01'
const CHESS_TRAIN_THROUGH = '2025-10-27'
const CHESS_TEST_FROM = '2025-10-31'

const CRICKET_FEATURES =
  'Pre-match blended Elo gap from the cricket champion, divided by the Elo scale of 400. Side A is the alphabetically first side, so the gap does not depend on who won. Home is +1 when side A is at home, −1 when side B is at home, and 0 at a neutral venue. There is no intercept, so swapping the sides swaps the probability. Home is kept only when it lowers log loss on the training matches.'

const CHESS_FEATURES =
  'Pre-match blended Elo gap from the chess champion, White minus Black, divided by 400, plus an intercept for a White win and an intercept for a draw. The gap is taken before the champion’s White-offset bonus. The champion probability still includes that bonus and the draw curve, both fit on earlier games only. Chess rows have no home side.'

type TrackModel = {
  id: string
  sport: 'cricket' | 'chess'
  role: string
  versionLabel: string
  parameters: ScoringConfig
}

type TrackFile = {
  updatedAt: string
  models: TrackModel[]
  fixtures: ShadowFixture[]
  predictions: ShadowPrediction[]
}

function mergeCricket(longRecords: BacktestRecord[], shortRecords: BacktestRecord[]): BacktestRecord[] {
  const byId = new Map<string, BacktestRecord>()
  for (const record of longRecords) byId.set(record.id, record)
  for (const record of shortRecords) byId.set(record.id, record)
  return [...byId.values()].sort((left, right) => left.eventDate.localeCompare(right.eventDate) || left.id.localeCompare(right.id))
}

function champion(track: TrackFile, sport: 'cricket' | 'chess'): TrackModel {
  const models = track.models.filter((model) => model.sport === sport && model.role === 'champion')
  if (models.length !== 1) throw new Error(`Expected one ${sport} champion, found ${models.length}.`)
  return models[0]
}

function eloModel(track: TrackFile, sport: 'cricket' | 'chess'): TrackModel {
  const id = sport === 'cricket' ? 'cricket-0.2.0-draft' : 'chess-0.3.0-draft'
  const model = track.models.find((row) => row.id === id)
  if (!model) throw new Error(`Expected Elo model ${id}.`)
  return model
}

function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000
}

function heldOutRows(sport: 'cricket' | 'chess', rows: ScoredRow[]) {
  return rows.map((row) => ({
    id: row.id,
    sport,
    date: row.date,
    format: row.format,
    actualId: row.outcomeIds[row.actual],
    outcomes: row.outcomeIds.map((id, index) => ({
      id,
      champion: round6(row.champion[index] ?? 0),
      logistic: round6(row.logistic[index] ?? 0),
      baseline: round6(row.baseline[index] ?? 0),
    })),
  }))
}

function printStudy(study: ChallengerStudyPublic): void {
  console.log(`\n${study.sport}: train ${study.trainFrom} to ${study.trainTo} (n=${study.trainN}), cut-off ${study.cutoff}`)
  console.log(`held-out ${study.testFrom} to ${study.testTo} (n=${study.testN}); home ${study.homeUsed ? 'used' : 'not used'}`)
  console.log('model\tslice\tn\tlogLoss\tbrier\taccuracy\tgain')
  for (const model of study.models) {
    const slices = [{ label: 'overall', metrics: model.overall }, ...model.byFormat.map((slice) => ({ label: slice.label, metrics: slice.metrics }))]
    for (const slice of slices) {
      const metrics = slice.metrics
      console.log(
        [
          model.label,
          slice.label,
          metrics.n,
          metrics.logLoss?.toFixed(4) ?? '',
          metrics.brier?.toFixed(4) ?? '',
          metrics.accuracy == null ? '' : (metrics.accuracy * 100).toFixed(1) + '%',
          model.logLossGainVsChampion?.toFixed(4) ?? '',
          model.beatsChampionBy001 ? 'beats-0.01' : '',
        ].join('\t'),
      )
    }
  }
}

export async function writeChallengerPublic(root = process.cwd(), quiet = false): Promise<number> {
  const long = await readBacktestDataset(path.join(root, 'data/backtests/cricket-long.json'))
  const short = await readBacktestDataset(path.join(root, 'data/backtests/cricket.json'))
  const chess = await readBacktestDataset(path.join(root, 'data/backtests/chess.json'))
  const track = JSON.parse(await readFile(path.join(root, 'data/live/track.json'), 'utf8')) as TrackFile
  const cricketChampion = champion(track, 'cricket')
  const chessChampion = champion(track, 'chess')
  const cricketConfig = eloModel(track, 'cricket')
  const chessConfig = eloModel(track, 'chess')
  const cricketRecords = mergeCricket(long.records, short.records)
  if (!quiet) console.error(`cricket: walk ${cricketRecords.length} rows`)
  const cricketRows = walkCricket({
    config: cricketConfig.parameters,
    records: cricketRecords,
    onProgress: quiet
      ? undefined
      : (done, total) => {
          if (done === 1 || done === total || done % 400 === 0) console.error(`cricket dates ${done}/${total}`)
        },
  })
  if (!quiet) console.error(`chess: walk ${chess.records.length} games`)
  const chessRows = walkChess({
    config: chessConfig.parameters,
    records: chess.records,
    onProgress: quiet
      ? undefined
      : (done, total) => {
          if (done === 1 || done === total || done % 40 === 0) console.error(`chess dates ${done}/${total}`)
        },
  })
  const cricket = scoreStudy({
    sport: 'cricket',
    championId: cricketChampion.id,
    championVersion: cricketChampion.versionLabel,
    rows: cricketRows,
    trainThrough: CRICKET_TRAIN_THROUGH,
    testFrom: CRICKET_TEST_FROM,
    features: CRICKET_FEATURES,
    championEngine: cricketChampion.parameters.forecast?.engine === 'glicko-2' ? 'glicko-2' : 'elo',
    eloChallengerId: cricketConfig.id,
    eloChallengerVersion: cricketConfig.versionLabel,
  })
  const chessStudy = scoreStudy({
    sport: 'chess',
    championId: chessChampion.id,
    championVersion: chessChampion.versionLabel,
    rows: chessRows,
    trainThrough: CHESS_TRAIN_THROUGH,
    testFrom: CHESS_TEST_FROM,
    features: CHESS_FEATURES,
    championEngine: chessChampion.parameters.forecast?.engine === 'glicko-2' ? 'glicko-2' : 'elo',
    eloChallengerId: chessConfig.id,
    eloChallengerVersion: chessConfig.versionLabel,
  })
  if (cricket.study.trainN !== 6127) {
    throw new Error(`Cricket training split is ${cricket.study.trainN}, expected 6127.`)
  }
  if (chessStudy.study.trainN !== 1643) {
    throw new Error(`Chess training split is ${chessStudy.study.trainN}, expected 1643.`)
  }
  const cricketMatches = challengerMatches({
    sport: 'cricket',
    config: cricketConfig.parameters,
    records: cricketRecords,
    rows: cricketRows,
    fixtures: track.fixtures,
    predictions: track.predictions,
  })
  const chessMatches = challengerMatches({
    sport: 'chess',
    config: chessConfig.parameters,
    records: chess.records,
    rows: chessRows,
    fixtures: track.fixtures,
    predictions: track.predictions,
  })
  const matches = [...cricketMatches, ...chessMatches].sort(
    (left, right) => left.startsAt.localeCompare(right.startsAt) || left.fixture.localeCompare(right.fixture),
  )
  const report = publicReport([cricket.study, chessStudy.study], matches)
  const coefficients = (rows: FeatureRow[], study: ReturnType<typeof scoreStudy>) => ({
    homeUsed: study.model.homeUsed,
    kind: study.model.kind,
    coefficients: study.model.fit.coefficients,
    iterations: study.model.fit.iterations,
    converged: study.model.fit.converged,
    rows: rows.length,
  })
  const shadow = {
    schema: 'challenger-shadow/1',
    publication: 'shadow',
    publicSite: false,
    noindex: true,
    promotion: report.promotion,
    promotionNote: report.promotionNote,
    altersLockedForecasts: false,
    sources: {
      cricketLong: 'data/backtests/cricket-long.json',
      cricketTail: 'data/backtests/cricket.json',
      chess: 'data/backtests/chess.json',
      track: 'data/live/track.json',
      chessLong: 'not used; data/backtests/chess-long.json still has the pre-correction dates',
      checkedOn: { cricketLong: long.checkedOn, cricket: short.checkedOn, chess: chess.checkedOn, track: track.updatedAt },
    },
    studies: [
      { ...cricket.study, fit: coefficients(cricketRows, cricket) },
      { ...chessStudy.study, fit: coefficients(chessRows, chessStudy) },
    ],
    heldOut: [...heldOutRows('cricket', cricket.scored), ...heldOutRows('chess', chessStudy.scored)],
    locked: matches,
  }
  await writeFile(path.join(root, 'data/live/challengers.json'), `${JSON.stringify(shadow, null, 2)}\n`)
  await writeFile(path.join(root, 'src/lib/forecasts/challenger-public.json'), `${JSON.stringify(report, null, 2)}\n`)
  if (!quiet) {
    printStudy(cricket.study)
    printStudy(chessStudy.study)
    console.log(`locked side-by-side rows: ${matches.length}`)
    console.log('wrote data/live/challengers.json and src/lib/forecasts/challenger-public.json')
  }
  return matches.length
}

async function main(): Promise<void> {
  await writeChallengerPublic(process.cwd())
}

const invokedDirectly = process.argv[1] != null && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)
if (invokedDirectly) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
}
