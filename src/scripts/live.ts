import { execFile } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'

import { readBacktestDataset, writeBacktestDataset } from '../lib/backtests/dataset'
import { adminFixturesToLive, type AdminFixtureFile } from '../lib/live/admin'
import { runLiveCycle } from '../lib/live/cycle'
import { discoverLichessBroadcasts, mergeResultRecords } from '../lib/live/discover'
import { appendRunLog, readTrack, writeTrack } from '../lib/live/store'
import { methods } from '../seed/methods'

import { flag } from './import-shared'

const execFileAsync = promisify(execFile)
const ROOT = process.cwd()
const TRACK = path.resolve('data/live/track.json')
const LOG = path.resolve('data/live/runs.jsonl')
const ADMIN = path.resolve('data/live/admin-fixtures.json')
const CRICKET = path.resolve('data/backtests/cricket.json')
const CHESS = path.resolve('data/backtests/chess.json')
const LIVE_CACHE = path.resolve('data/backtests/cache/lichess-live')
const UA = 'bestontheplanet-live/0.2 (private forecast track; Lichess CC0; Cricsheet ODC-By)'

/**
 * Daily private forecast job. Cron example is in docs/live/schedule.md.
 * Pass --skip-import, --skip-discover or --skip-retune only when replaying a step.
 */
async function main() {
  const now = flag('--now') ?? new Date().toISOString()
  const checkedOn = now.slice(0, 10)
  const warnings: string[] = []
  let cricket = await readBacktestDataset(CRICKET)
  let chess = await readBacktestDataset(CHESS)

  if (!process.argv.includes('--skip-import')) {
    try {
      console.error('cricket: refresh Cricsheet zips')
      await execFileAsync(path.resolve('node_modules/.bin/tsx'), ['src/scripts/import-backtest-cricsheet.ts', '--refresh'], {
        cwd: ROOT,
      })
      cricket = await readBacktestDataset(CRICKET)
    } catch (error) {
      warnings.push(`cricket import: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  const admin = adminFixturesToLive(JSON.parse(await readFile(ADMIN, 'utf8')) as AdminFixtureFile)
  const incoming = [...admin]
  let awaitingPairings = 0
  let chessAdded = 0
  let chessUpdated = 0
  if (!process.argv.includes('--skip-discover')) {
    console.error('chess: read Lichess broadcasts')
    const discovered = await discoverLichessBroadcasts({
      now,
      checkedOn,
      pauseMs: 150,
      getText: (url) => cachedText(url),
    })
    incoming.push(...discovered.fixtures)
    awaitingPairings = discovered.awaitingPairings
    warnings.push(...discovered.errors)
    const merged = mergeResultRecords(chess.records, discovered.results)
    chessAdded = merged.added
    chessUpdated = merged.updated
    if (merged.added > 0 || merged.updated > 0) {
      chess = { ...chess, checkedOn, records: merged.records }
      await writeBacktestDataset(CHESS, chess)
    }
    console.error(
      `chess: ${discovered.tours} classical broadcasts, ${discovered.fixtures.length} pairings, ${awaitingPairings} rounds without pairings, results +${merged.added} ~${merged.updated}`,
    )
  }

  const track = await readTrack(TRACK, now)
  const shared = {
    now,
    cricketResults: cricket.records,
    chessResults: chess.records,
    cricketConfig: methods.cricket,
    chessConfig: methods.chess,
  }
  console.error('lock: predictions whose start is still ahead')
  const lockedPass = runLiveCycle({
    ...shared,
    track,
    incomingFixtures: incoming,
    retune: false,
  })
  await writeTrack(TRACK, lockedPass.track)

  let finalTrack = lockedPass.track
  let retune = lockedPass.report.retune
  let promotedLocks = [] as typeof lockedPass.report.locked
  let missed = lockedPass.report.missed
  let evaluated = lockedPass.report.evaluated
  if (!process.argv.includes('--skip-retune')) {
    console.error('retune: held-out grid, promotion only above 0.01 log loss')
    const tunedPass = runLiveCycle({
      ...shared,
      track: lockedPass.track,
      incomingFixtures: [],
      onRetuneProgress: (message) => console.error(message),
    })
    finalTrack = tunedPass.track
    retune = tunedPass.report.retune
    promotedLocks = tunedPass.report.locked
    missed = [...new Set([...missed, ...tunedPass.report.missed])]
    evaluated = [...new Set([...evaluated, ...tunedPass.report.evaluated])]
    await writeTrack(TRACK, finalTrack)
  }

  const locked = [...lockedPass.report.locked, ...promotedLocks]
  const entry = {
    at: now,
    warnings,
    cricketResults: cricket.records.length,
    chessResults: chess.records.length,
    chessAdded,
    chessUpdated,
    awaitingPairings,
    fixtures: finalTrack.fixtures.length,
    fixturesAdded: lockedPass.report.fixturesAdded,
    fixtureConflicts: lockedPass.report.fixtureConflicts,
    locked,
    missed,
    evaluated,
    ambiguousResults: lockedPass.report.ambiguousResults,
    retune,
    ownerApproved: finalTrack.ownerApproved,
    publicSite: finalTrack.publicSite,
    noindex: finalTrack.noindex,
  }
  await appendRunLog(LOG, entry)
  console.log(JSON.stringify({
    at: now,
    locked: locked.length,
    evaluated: entry.evaluated.length,
    missed: entry.missed.length,
    awaitingPairings,
    retune: retune.map((row) => ({ sport: row.sport, promoted: row.promoted, version: row.versionLabel, gain: row.gain })),
    warnings: warnings.length,
    track: TRACK,
  }))
}

async function cachedText(url: string): Promise<string> {
  const file = path.join(LIVE_CACHE, Buffer.from(url).toString('base64url'))
  const pgn = url.endsWith('.pgn')
  if (pgn) {
    try {
      const cached = await readFile(file, 'utf8')
      if (cached.includes('[White "') && !cached.includes('[Result "*"]')) return cached
    } catch {
      // Fetch below.
    }
  }
  let last = `request failed for ${url}`
  for (let attempt = 0; attempt < 5; attempt += 1) {
    if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 800 * 2 ** attempt))
    const response = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/json, application/x-chess-pgn, text/plain' } })
    if (response.status === 429 || response.status >= 500) {
      last = `Lichess ${response.status} for ${url}`
      continue
    }
    if (!response.ok) throw new Error(`Lichess ${response.status} for ${url}`)
    const text = await response.text()
    if (pgn && text.includes('[White "') && !text.includes('[Result "*"]')) {
      await mkdir(LIVE_CACHE, { recursive: true })
      await writeFile(file, text)
    }
    return text
  }
  throw new Error(last)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
