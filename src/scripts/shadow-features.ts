import { writeFile } from 'node:fs/promises'
import path from 'node:path'

import { readBacktestDataset } from '../lib/backtests/dataset'
import type { LiveTrack } from '../lib/live/types'
import { buildFeatureCache, FEATURES_PATH, mergeCricketRecords } from '../lib/shadow/features'
import { readFile } from 'node:fs/promises'

/**
 * Build the cached challenger feature rows with the full walk.
 * Slow: the cricket walk takes tens of minutes. The nightly refresh does not
 * run this; it only adds rows for results dated after coveredThrough.
 * Does not write data/live/track.json or the backtest files.
 */
async function main() {
  const root = process.cwd()
  const track = JSON.parse(await readFile(path.join(root, 'data/live/track.json'), 'utf8')) as LiveTrack
  const champion = (sport: 'cricket' | 'chess') => {
    const models = track.models.filter((model) => model.sport === sport && model.role === 'champion')
    if (models.length !== 1) throw new Error('Expected one ' + sport + ' champion.')
    return { id: models[0].id, parameters: models[0].parameters }
  }
  const long = await readBacktestDataset(path.join(root, 'data/backtests/cricket-long.json'))
  const short = await readBacktestDataset(path.join(root, 'data/backtests/cricket.json'))
  const chess = await readBacktestDataset(path.join(root, 'data/backtests/chess.json'))
  const cache = buildFeatureCache({
    cricketConfig: champion('cricket'),
    chessConfig: champion('chess'),
    cricketRecords: mergeCricketRecords(long.records, short.records),
    chessRecords: chess.records,
    builtAt: new Date().toISOString(),
    onProgress: (message) => console.error(message),
  })
  await writeFile(path.join(root, FEATURES_PATH), JSON.stringify(cache) + '\n')
  console.log('wrote ' + FEATURES_PATH)
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
