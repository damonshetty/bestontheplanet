import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { readBacktestDataset } from '../lib/backtests/dataset'
import type { BacktestRecord } from '../lib/backtests/types'
import { fitForest } from '../lib/challengers/forest'
import { fitGbdt } from '../lib/challengers/gbdt'
import { captureEloCricketState, updateEloCricketFromState, parseEloCricketState } from '../lib/challengers/elo-cricket'
import {
  captureGlickoCricketState,
  fitGlickoCricket,
  glickoMatchesFromCricketRecords,
  parseGlickoCricketState,
  updateGlickoCricketFromState,
  walkGlickoCricketMatches,
} from '../lib/challengers/glicko-cricket'
import { fitMlp } from '../lib/challengers/mlp'
import { fitBinaryOrderedLogit } from '../lib/challengers/ordered-logit'
import { CRICKET_STATE_PATHS, type CricketBatchModelState } from '../lib/challengers/cricket-state'
import { trainBinary } from '../lib/challengers/study'
import { walkCricket } from '../lib/challengers/walk'
import type { ScoringConfig } from '../lib/scoring/types'

/**
 * Rebuild saved cricket model state. Batch-fit challengers are trained on the
 * held-out training prefix only. This does not edit track.json or locked forecasts.
 */

const TRAIN_THROUGH = '2025-12-31'

type TrackFile = {
  models: { id: string; sport: string; role: string; versionLabel: string; parameters: ScoringConfig }[]
}

function mergeCricket(longRecords: BacktestRecord[], shortRecords: BacktestRecord[]): BacktestRecord[] {
  const byId = new Map<string, BacktestRecord>()
  for (const record of longRecords) byId.set(record.id, record)
  for (const record of shortRecords) byId.set(record.id, record)
  return [...byId.values()].sort((left, right) => left.eventDate.localeCompare(right.eventDate) || left.id.localeCompare(right.id))
}

async function readJson(file: string): Promise<unknown | null> {
  try {
    return JSON.parse(await readFile(file, 'utf8'))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

async function main(): Promise<void> {
  const root = process.cwd()
  const incremental = process.argv.includes('--incremental')
  const long = await readBacktestDataset(path.join(root, 'data/backtests/cricket-long.json'))
  const short = await readBacktestDataset(path.join(root, 'data/backtests/cricket.json'))
  const records = mergeCricket(long.records, short.records)
  const track = JSON.parse(await readFile(path.join(root, 'data/live/track.json'), 'utf8')) as TrackFile
  const champion = track.models.find((model) => model.sport === 'cricket' && model.role === 'champion')
  if (!champion) throw new Error('No cricket champion in data/live/track.json.')

  const eloPath = path.join(root, CRICKET_STATE_PATHS.elo)
  const savedElo = incremental ? await readJson(eloPath) : null
  const elo = savedElo
    ? updateEloCricketFromState(parseEloCricketState(savedElo), records)
    : captureEloCricketState({
        records,
        config: champion.parameters,
        championId: champion.id,
        championVersion: champion.versionLabel,
      })
  await writeFile(eloPath, `${JSON.stringify(elo, null, 2)}\n`)

  const matches = glickoMatchesFromCricketRecords(records)
  const homeElo = fitGlickoCricket(walkGlickoCricketMatches(matches.filter((match) => match.date <= TRAIN_THROUGH))).homeElo
  const glickoPath = path.join(root, CRICKET_STATE_PATHS.glicko)
  const savedGlicko = incremental ? await readJson(glickoPath) : null
  const glicko =
    savedGlicko && parseGlickoCricketState(savedGlicko).homeElo === homeElo
      ? updateGlickoCricketFromState(parseGlickoCricketState(savedGlicko), matches).state
      : captureGlickoCricketState(matches, homeElo)
  await writeFile(glickoPath, `${JSON.stringify(glicko, null, 2)}\n`)

  if (incremental && (await readJson(path.join(root, CRICKET_STATE_PATHS.challengers)))) {
    console.log(`updated ${CRICKET_STATE_PATHS.elo} and ${CRICKET_STATE_PATHS.glicko}; batch-fit challengers left unchanged`)
    return
  }

  console.error(`cricket: walk ${records.length} rows for batch-fit features`)
  const rows = walkCricket({
    config: champion.parameters,
    records,
    onProgress: (done, total) => {
      if (done === 1 || done === total || done % 400 === 0) console.error(`cricket dates ${done}/${total}`)
    },
  })
  const train = rows.filter((row) => row.date <= TRAIN_THROUGH)
  if (train.length !== 6127) throw new Error(`Cricket training split is ${train.length}, expected 6127.`)
  const logistic = trainBinary(train)
  const labelled = train.map((row) => ({ x: [row.gap, row.home], y: row.actual }))
  const challengers: CricketBatchModelState = {
    schema: 'cricket-challenger-state/1',
    trainedThrough: TRAIN_THROUGH,
    trainN: train.length,
    features: ['gap', 'home'],
    featureNote:
      'Batch-fit models. Saved weights and trees pair with the incrementally updated Elo rating gap and home flag. Scoring an upcoming match does not refit these models.',
    logistic: { homeUsed: logistic.homeUsed, fit: logistic.fit },
    orderedLogit: fitBinaryOrderedLogit(labelled),
    gbdt: fitGbdt(labelled, 2),
    forest: fitForest(labelled, 2),
    mlp: fitMlp(labelled, 2),
  }
  await writeFile(path.join(root, CRICKET_STATE_PATHS.challengers), `${JSON.stringify(challengers, null, 2)}\n`)
  console.log(
    `wrote ${CRICKET_STATE_PATHS.elo}, ${CRICKET_STATE_PATHS.glicko} and ${CRICKET_STATE_PATHS.challengers}; train ${challengers.trainN} through ${challengers.trainedThrough}`,
  )
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
