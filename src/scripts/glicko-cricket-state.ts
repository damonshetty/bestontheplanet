import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { readBacktestDataset } from '../lib/backtests/dataset'
import type { BacktestRecord } from '../lib/backtests/types'
import {
  captureGlickoCricketState,
  fitGlickoCricket,
  glickoMatchesFromCricketRecords,
  parseGlickoCricketState,
  updateGlickoCricketFromState,
  walkGlickoCricketMatches,
  type GlickoCricketState,
} from '../lib/challengers/glicko-cricket'

/**
 * Rebuild or incrementally refresh the cricket Glicko-2 state file.
 * This does not edit data/live/track.json and does not change locked forecasts.
 */

const STATE_PATH = 'data/live/glicko-cricket.json'
const TRAIN_THROUGH = '2025-12-31'

function mergeCricket(longRecords: BacktestRecord[], shortRecords: BacktestRecord[]): BacktestRecord[] {
  const byId = new Map<string, BacktestRecord>()
  for (const record of longRecords) byId.set(record.id, record)
  for (const record of shortRecords) byId.set(record.id, record)
  return [...byId.values()].sort((left, right) => left.eventDate.localeCompare(right.eventDate) || left.id.localeCompare(right.id))
}

async function readSaved(root: string): Promise<GlickoCricketState | null> {
  try {
    return parseGlickoCricketState(JSON.parse(await readFile(path.join(root, STATE_PATH), 'utf8')))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

async function main(): Promise<void> {
  const root = process.cwd()
  const long = await readBacktestDataset(path.join(root, 'data/backtests/cricket-long.json'))
  const short = await readBacktestDataset(path.join(root, 'data/backtests/cricket.json'))
  const matches = glickoMatchesFromCricketRecords(mergeCricket(long.records, short.records))
  const train = matches.filter((match) => match.date <= TRAIN_THROUGH)
  const homeElo = fitGlickoCricket(walkGlickoCricketMatches(train)).homeElo
  const saved = await readSaved(root)
  const incremental = process.argv.includes('--incremental') && saved != null && saved.homeElo === homeElo
  const state = incremental ? updateGlickoCricketFromState(saved, matches).state : captureGlickoCricketState(matches, homeElo)
  await writeFile(path.join(root, STATE_PATH), `${JSON.stringify(state, null, 2)}\n`)
  console.log(
    `${incremental ? 'updated' : 'wrote'} ${STATE_PATH}: ${state.matchCount} matches through ${state.asOfDate}, ${Object.keys(state.teams).length} teams, homeElo ${state.homeElo}`,
  )
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
