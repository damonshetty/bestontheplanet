import { readFile, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { readBacktestDataset } from '../backtests/dataset'
import type { LiveTrack } from '../live/types'
import { ukDay } from '../format'
import { extendFeatureCache, FEATURES_PATH, mergeCricketRecords, type FeatureCache } from './features'
import { challengerForecaster, championMismatch } from './forecast'
import {
  assertShadowLedger,
  emptyLedger,
  lockShadowForecasts,
  refreshLeaderboard,
  scoreShadowForecasts,
  SHADOW_PATH,
  type ShadowLedger,
} from './ledger'

async function readJson<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as T
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') return null
    throw error
  }
}

async function writeJson(file: string, value: unknown): Promise<void> {
  const temporary = file + '.tmp'
  await writeFile(temporary, JSON.stringify(value, null, 2) + '\n')
  await rename(temporary, file)
}

export type ShadowRunSummary = {
  shadowLocked: number
  shadowScored: number
  shadowSkipped: number
  featuresAdded: { cricket: number; chess: number }
  gates: { sport: string; status: string; n: number; logLossGain: number | null }[]
  notes: string[]
}

/**
 * One shadow pass, after the champion job has locked and scored.
 * Reads the track and result files. Writes only the shadow ledger and, when
 * new results arrived, the feature cache. Never writes data/live/track.json.
 */
export async function runShadowPass(root: string, now: string): Promise<ShadowRunSummary> {
  const track = JSON.parse(await readFile(path.join(root, 'data/live/track.json'), 'utf8')) as LiveTrack
  const cacheFile = path.join(root, FEATURES_PATH)
  const cache = await readJson<FeatureCache>(cacheFile)
  if (!cache) throw new Error('Missing ' + FEATURES_PATH + '. Build it with npm run shadow:features.')
  const long = await readBacktestDataset(path.join(root, 'data/backtests/cricket-long.json'))
  const short = await readBacktestDataset(path.join(root, 'data/backtests/cricket.json'))
  const chess = await readBacktestDataset(path.join(root, 'data/backtests/chess.json'))
  const cricketRecords = mergeCricketRecords(long.records, short.records)
  const extended = extendFeatureCache(cache, { cricketRecords, chessRecords: chess.records })
  if (extended.added.cricket + extended.added.chess > 0 || JSON.stringify(extended.cache.coveredThrough) !== JSON.stringify(cache.coveredThrough)) {
    await writeJson(cacheFile, extended.cache)
  }

  const ledgerFile = path.join(root, SHADOW_PATH)
  const ledger: ShadowLedger = (await readJson<ShadowLedger>(ledgerFile)) ?? emptyLedger(now)
  assertShadowLedger(ledger)
  const before = JSON.stringify(ledger)

  const forecast = challengerForecaster({ cache: extended.cache, cricketRecords, chessRecords: chess.records })
  const locks = lockShadowForecasts(ledger, track, now, forecast, (startsAt) => ukDay(startsAt) ?? startsAt.slice(0, 10))
  const scored = scoreShadowForecasts(ledger, track, now)
  refreshLeaderboard(ledger, track, now)
  assertShadowLedger(ledger)

  // Keep updatedAt stable when nothing else changed, so an idle night commits nothing.
  const strip = (text: string) => {
    const value = JSON.parse(text) as { updatedAt?: string }
    delete value.updatedAt
    return JSON.stringify(value)
  }
  if (strip(before) !== strip(JSON.stringify(ledger)) || before === JSON.stringify(emptyLedger(now))) {
    await writeJson(ledgerFile, ledger)
  }

  return {
    shadowLocked: locks.locked.length,
    shadowScored: scored.length,
    shadowSkipped: ledger.skipped.length,
    featuresAdded: extended.added,
    gates: ledger.leaderboard.map((board) => ({
      sport: board.sport,
      status: board.gate.status,
      n: board.gate.n,
      logLossGain: board.gate.logLossGain,
    })),
    notes: championMismatch(extended.cache, track),
  }
}
