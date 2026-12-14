import { mkdtemp, cp, mkdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { FEATURES_PATH } from '../lib/shadow/features'
import { assertShadowLedger, SHADOW_PATH, type ShadowLedger } from '../lib/shadow/ledger'
import { runShadowPass } from '../lib/shadow/run'

/**
 * CI check for the shadow leaderboard. Copies the data files to a temporary
 * folder, runs the shadow pass twice at a fixed time, and checks:
 * - the committed ledger is valid, shadow-only and manual-only
 * - every shadow forecast is unofficial and was written before the start
 * - a shadow forecast, once written, does not change on the next run
 * - the champion track and backtest files are byte-identical afterwards
 * - the gate never reports an automatic promotion
 */
const GUARDED = [
  'data/live/track.json',
  'data/backtests/cricket.json',
  'data/backtests/chess.json',
  'data/backtests/cricket-long.json',
]

async function main() {
  const source = process.cwd()
  const committed = JSON.parse(await readFile(path.join(source, SHADOW_PATH), 'utf8')) as ShadowLedger
  assertShadowLedger(committed)
  const root = await mkdtemp(path.join(tmpdir(), 'botp-shadow-check-'))
  try {
    for (const file of [...GUARDED, 'data/live/challenger-features.json', SHADOW_PATH, 'data/live/admin-fixtures.json']) {
      await mkdir(path.dirname(path.join(root, file)), { recursive: true })
      await cp(path.join(source, file), path.join(root, file))
    }
    const before = await Promise.all(GUARDED.map((file) => readFile(path.join(root, file), 'utf8')))
    const now = '2026-12-14T12:00:00.000Z'
    const first = await runShadowPass(root, now)
    const afterFirst = JSON.parse(await readFile(path.join(root, SHADOW_PATH), 'utf8')) as ShadowLedger
    const second = await runShadowPass(root, '2026-12-15T12:00:00.000Z')
    const afterSecond = JSON.parse(await readFile(path.join(root, SHADOW_PATH), 'utf8')) as ShadowLedger
    assertShadowLedger(afterSecond)
    const failures: string[] = []
    for (const row of afterFirst.forecasts) {
      const again = afterSecond.forecasts.find((other) => other.id === row.id)
      if (!again || JSON.stringify(again) !== JSON.stringify(row)) failures.push('shadow forecast ' + row.id + ' changed on the second run')
    }
    if (second.shadowLocked !== 0) failures.push('second run locked ' + second.shadowLocked + ' shadows at a later time for fixtures already handled')
    const after = await Promise.all(GUARDED.map((file) => readFile(path.join(root, file), 'utf8')))
    GUARDED.forEach((file, index) => {
      if (before[index] !== after[index]) failures.push('shadow run changed ' + file)
    })
    for (const board of afterSecond.leaderboard) {
      if (board.gate.autoPromoted !== false || board.gate.promotion !== 'manual-only') failures.push(board.sport + ' gate is not manual-only')
      if (board.gate.eligible && board.gate.n < board.gate.minSample) failures.push(board.sport + ' eligible under the minimum sample')
    }
    if (afterSecond.decisions.some((entry) => entry.promoted !== false)) failures.push('a decision entry claims a promotion')
    void FEATURES_PATH
    if (failures.length > 0) {
      for (const failure of failures) console.error(failure)
      process.exitCode = 1
      return
    }
    console.log(JSON.stringify({ ok: true, first, second, forecasts: afterSecond.forecasts.length, scores: afterSecond.scores.length }))
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
