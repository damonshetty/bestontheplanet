import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { assertShadowLedger, recordSignOff, SHADOW_PATH, type ShadowLedger, type Sport } from '../lib/shadow/ledger'

import { flag } from './import-shared'

/**
 * Record a human sign-off on the shadow leaderboard.
 *
 *   npm run shadow:sign-off -- --sport cricket --decision approve --by "Name" --note "Why"
 *
 * This only writes the decision to the history in data/live/shadow-leaderboard.json.
 * It never changes the champion. An approval is refused unless the gate says eligible.
 */
async function main() {
  const sport = flag('--sport')
  const decision = flag('--decision')
  const by = flag('--by')
  const note = flag('--note')
  if ((sport !== 'cricket' && sport !== 'chess') || (decision !== 'approve' && decision !== 'decline') || !by || !note) {
    throw new Error('Usage: --sport cricket|chess --decision approve|decline --by "Name" --note "Why"')
  }
  const file = path.join(process.cwd(), SHADOW_PATH)
  const ledger = JSON.parse(await readFile(file, 'utf8')) as ShadowLedger
  assertShadowLedger(ledger)
  const entry = recordSignOff(ledger, { sport: sport as Sport, decision, by, note, at: flag('--now') ?? new Date().toISOString() })
  await writeFile(file, JSON.stringify(ledger, null, 2) + '\n')
  console.log(JSON.stringify(entry))
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
