import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { readBacktestDataset } from '../lib/backtests/dataset'
import { CHESS_STATE_PATHS } from '../lib/challengers/chess-state'
import {
  captureGlickoChessState,
  fitGlickoChess,
  glickoGamesFromChessRecords,
  parseGlickoChessState,
  updateGlickoChessFromState,
  walkGlickoChessGames,
  type GlickoChessState,
} from '../lib/challengers/glicko-chess'
import { CHESS_TRAIN_THROUGH } from '../lib/live/chess-model-state'

/**
 * Rebuild or incrementally refresh the chess Glicko-2 state file.
 * This does not edit data/live/track.json and does not change locked forecasts.
 */

async function readSaved(root: string): Promise<GlickoChessState | null> {
  try {
    return parseGlickoChessState(JSON.parse(await readFile(path.join(root, CHESS_STATE_PATHS.glicko), 'utf8')))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

async function main(): Promise<void> {
  const root = process.cwd()
  const chess = await readBacktestDataset(path.join(root, 'data/backtests/chess.json'))
  const games = glickoGamesFromChessRecords(chess.records)
  const train = games.filter((game) => game.date <= CHESS_TRAIN_THROUGH)
  const fit = fitGlickoChess(walkGlickoChessGames(train))
  const saved = await readSaved(root)
  const incremental =
    process.argv.includes('--incremental') &&
    saved != null &&
    saved.whiteElo === fit.whiteElo &&
    saved.nu0 === fit.nu0 &&
    saved.nuSlope === fit.nuSlope
  const state = incremental ? updateGlickoChessFromState(saved, games).state : captureGlickoChessState(games, fit)
  await writeFile(path.join(root, CHESS_STATE_PATHS.glicko), `${JSON.stringify(state, null, 2)}\n`)
  console.log(
    `${incremental ? 'updated' : 'wrote'} ${CHESS_STATE_PATHS.glicko}: ${state.matchCount} games through ${state.asOfDate}, ${Object.keys(state.players).length} players, whiteElo ${state.whiteElo}`,
  )
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
