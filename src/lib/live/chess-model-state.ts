import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { readBacktestDataset, toStudyResults } from '../backtests/dataset'
import type { BacktestRecord } from '../backtests/types'
import { fitForest } from '../challengers/forest'
import { fitGbdt } from '../challengers/gbdt'
import { captureEloChessState, parseEloChessState, updateEloChessFromState, type EloChessState } from '../challengers/elo-chess'
import {
  captureGlickoChessState,
  fitGlickoChess,
  glickoGamesFromChessRecords,
  parseGlickoChessState,
  updateGlickoChessFromState,
  walkGlickoChessGames,
} from '../challengers/glicko-chess'
import { fitMlp } from '../challengers/mlp'
import { fitOrderedLogit, orderedTrainingRows } from '../challengers/ordered-logit'
import { CHESS_STATE_PATHS, type ChessBatchModelState } from '../challengers/chess-state'
import { trainMultinomial } from '../challengers/study'
import { walkChess } from '../challengers/walk'
import type { ScoringConfig } from '../scoring/types'
import { CHESS_ELO_MODEL_ID, LIVE_CHESS_CHAMPION_ID } from './champions'

/**
 * Rebuild or incrementally refresh saved chess model state.
 * Batch-fit challengers stay on the held-out training prefix. This does not
 * edit track.json, does not promote a model, and does not rewrite locked forecasts.
 */

export const CHESS_TRAIN_THROUGH = '2025-10-27'
export const CHESS_TRAIN_N = 1643

type TrackFile = {
  models: { id: string; sport: string; role: string; versionLabel: string; parameters: ScoringConfig }[]
}

export type ChessModelStateRefresh = {
  incremental: boolean
  eloAsOfDate: string
  glickoAsOfDate: string
  matchCount: number
  trainN: number | null
  wroteChallengers: boolean
}

async function readJson(file: string): Promise<unknown | null> {
  try {
    return JSON.parse(await readFile(file, 'utf8'))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

function sameFit(
  saved: { whiteElo: number; nu0: number; nuSlope: number },
  fit: { whiteElo: number; nu0: number; nuSlope: number },
): boolean {
  return saved.whiteElo === fit.whiteElo && saved.nu0 === fit.nu0 && saved.nuSlope === fit.nuSlope
}

function archiveGameIds(records: BacktestRecord[]): Set<string> {
  return new Set(
    toStudyResults(records)
      .filter((result) => result.opponentId && (result.outcome === 'win' || result.outcome === 'loss' || result.outcome === 'draw'))
      .map((result) => result.id),
  )
}

/** Incremental updates only apply games after `asOfDate`. Late archive rows on earlier dates need a full rebuild. */
export function savedChessEloCoversArchive(saved: EloChessState, records: BacktestRecord[]): boolean {
  const archive = archiveGameIds(records)
  if (saved.results.length !== archive.size || saved.matchCount !== archive.size) return false
  return saved.results.every((row) => archive.has(row.id))
}

export async function refreshChessModelState(
  root = process.cwd(),
  options: { incremental?: boolean; quiet?: boolean } = {},
): Promise<ChessModelStateRefresh> {
  const incremental = Boolean(options.incremental)
  const chess = await readBacktestDataset(path.join(root, 'data/backtests/chess.json'))
  const records = chess.records
  const track = JSON.parse(await readFile(path.join(root, 'data/live/track.json'), 'utf8')) as TrackFile
  const champion = track.models.find((model) => model.sport === 'chess' && model.role === 'champion')
  if (!champion) throw new Error('No chess champion in data/live/track.json.')
  if (champion.id !== LIVE_CHESS_CHAMPION_ID) {
    throw new Error(`Chess champion is ${champion.id}, expected ${LIVE_CHESS_CHAMPION_ID}.`)
  }
  const eloModel = track.models.find((model) => model.id === CHESS_ELO_MODEL_ID)
  if (!eloModel) throw new Error(`Chess Elo challenger ${CHESS_ELO_MODEL_ID} is missing from data/live/track.json.`)

  const eloPath = path.join(root, CHESS_STATE_PATHS.elo)
  const savedEloRaw = incremental ? await readJson(eloPath) : null
  const parsedElo = savedEloRaw ? parseEloChessState(savedEloRaw) : null
  const eloCurrent = parsedElo != null && savedChessEloCoversArchive(parsedElo, records)
  const elo = eloCurrent
    ? updateEloChessFromState(parsedElo, records)
    : captureEloChessState({
        records,
        config: eloModel.parameters,
        championId: eloModel.id,
        championVersion: eloModel.versionLabel,
      })
  await writeFile(eloPath, `${JSON.stringify(elo, null, 2)}\n`)

  const games = glickoGamesFromChessRecords(records)
  const trainFit = fitGlickoChess(walkGlickoChessGames(games.filter((game) => game.date <= CHESS_TRAIN_THROUGH)))
  const glickoPath = path.join(root, CHESS_STATE_PATHS.glicko)
  const savedGlicko = incremental ? await readJson(glickoPath) : null
  const parsedGlicko = savedGlicko ? parseGlickoChessState(savedGlicko) : null
  const glicko =
    eloCurrent && parsedGlicko && sameFit(parsedGlicko, trainFit) && parsedGlicko.matchCount === games.length
      ? updateGlickoChessFromState(parsedGlicko, games).state
      : captureGlickoChessState(games, trainFit)
  await writeFile(glickoPath, `${JSON.stringify(glicko, null, 2)}\n`)

  const challengerPath = path.join(root, CHESS_STATE_PATHS.challengers)
  if (incremental && (await readJson(challengerPath))) {
    if (!options.quiet) {
      console.log(`updated ${CHESS_STATE_PATHS.elo} and ${CHESS_STATE_PATHS.glicko}; batch-fit challengers left unchanged`)
    }
    return {
      incremental: true,
      eloAsOfDate: elo.asOfDate,
      glickoAsOfDate: glicko.asOfDate,
      matchCount: elo.matchCount,
      trainN: null,
      wroteChallengers: false,
    }
  }

  if (!options.quiet) console.error(`chess: walk ${records.length} games for batch-fit features`)
  const rows = walkChess({
    config: eloModel.parameters,
    records,
    onProgress: options.quiet
      ? undefined
      : (done, total) => {
          if (done === 1 || done === total || done % 40 === 0) console.error(`chess dates ${done}/${total}`)
        },
  })
  const train = rows.filter((row) => row.date <= CHESS_TRAIN_THROUGH)
  if (train.length !== CHESS_TRAIN_N) throw new Error(`Chess training split is ${train.length}, expected ${CHESS_TRAIN_N}.`)
  const logistic = trainMultinomial(train)
  const labelled = train.map((row) => ({ x: [row.gap], y: row.actual }))
  const challengers: ChessBatchModelState = {
    schema: 'chess-challenger-state/1',
    trainedThrough: CHESS_TRAIN_THROUGH,
    trainN: train.length,
    features: ['gap'],
    featureNote:
      'Batch-fit models. Saved weights and trees pair with the incrementally updated Elo rating gap. Scoring an upcoming game does not refit these models.',
    logistic: { fit: logistic.fit },
    orderedLogit: fitOrderedLogit(orderedTrainingRows(train.map((row) => ({ x: [row.gap], actual: row.actual })))),
    gbdt: fitGbdt(labelled, 3),
    forest: fitForest(labelled, 3),
    mlp: fitMlp(labelled, 3),
  }
  await writeFile(challengerPath, `${JSON.stringify(challengers, null, 2)}\n`)
  if (!options.quiet) {
    console.log(
      `wrote ${CHESS_STATE_PATHS.elo}, ${CHESS_STATE_PATHS.glicko} and ${CHESS_STATE_PATHS.challengers}; train ${challengers.trainN} through ${challengers.trainedThrough}`,
    )
  }
  return {
    incremental: false,
    eloAsOfDate: elo.asOfDate,
    glickoAsOfDate: glicko.asOfDate,
    matchCount: elo.matchCount,
    trainN: challengers.trainN,
    wroteChallengers: true,
  }
}
