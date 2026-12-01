import { readFileSync } from 'node:fs'
import path from 'node:path'

import type { DrawRecord } from './results-table'

/**
 * Test draws from the offline Cricsheet file. Only the draw flag is copied onto
 * a locked row. The backtest file itself is not sent to the browser, and the
 * locked track is not edited.
 */
export function loadTestDrawRecords(root = process.cwd()): DrawRecord[] {
  const file = path.join(root, 'data/backtests/cricket.json')
  const parsed = JSON.parse(readFileSync(file, 'utf8')) as { records?: DrawRecord[] }
  return (parsed.records ?? []).filter((record) => record.outcome === 'draw' && record.cricketFormat === 'test')
}
