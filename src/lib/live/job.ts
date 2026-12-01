import { execFile } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'

import { readBacktestDataset, writeBacktestDataset } from '../backtests/dataset'
import { adminFixturesToLive, type AdminFixtureFile } from './admin'
import { runLiveCycle } from './cycle'
import { discoverLichessBroadcasts, mergeResultRecords } from './discover'
import { appendRunLog, readTrack, writeTrack } from './store'
import { methods } from '../../seed/methods'

const execFileAsync = promisify(execFile)
const UA = 'bestontheplanet-live/0.2 (private forecast track; Lichess CC0; Cricsheet ODC-By)'

export type LiveJobOptions = {
  /** Directory that holds `data/` and `src/`. Defaults to the process working directory. */
  root?: string
  now?: string
  skipImport?: boolean
  skipDiscover?: boolean
  skipRetune?: boolean
  /** The `npm run live` command prints a one-line summary. The nightly job prints its own. */
  quiet?: boolean
}

export type LiveJobResult = {
  at: string
  warnings: string[]
  cricketResults: number
  chessResults: number
  chessAdded: number
  chessUpdated: number
  awaitingPairings: number
  fixtures: number
  fixturesAdded: string[]
  fixtureConflicts: string[]
  locked: string[]
  missed: string[]
  evaluated: string[]
  ambiguousResults: string[]
  retune: { sport: string; promoted: boolean; versionLabel: string; gain: number | null }[]
  ownerApproved: boolean
  publicSite: false
  noindex: true
}

/**
 * One pass of the private forecast job: refresh Cricsheet, score settled locks,
 * and lock fixtures that have not started. A locked prediction is not replaced.
 * An evaluation is written once. See docs/live/schedule.md.
 */
export async function runLiveJob(options: LiveJobOptions = {}): Promise<LiveJobResult> {
  const root = options.root ?? process.cwd()
  const now = options.now ?? new Date().toISOString()
  const checkedOn = now.slice(0, 10)
  const warnings: string[] = []
  const trackPath = path.join(root, 'data/live/track.json')
  const logPath = path.join(root, 'data/live/runs.jsonl')
  const adminPath = path.join(root, 'data/live/admin-fixtures.json')
  const cricketPath = path.join(root, 'data/backtests/cricket.json')
  const chessPath = path.join(root, 'data/backtests/chess.json')
  let cricket = await readBacktestDataset(cricketPath)
  let chess = await readBacktestDataset(chessPath)

  if (!options.skipImport) {
    try {
      console.error('cricket: refresh Cricsheet zips')
      await execFileAsync(path.join(root, 'node_modules/.bin/tsx'), ['src/scripts/import-backtest-cricsheet.ts', '--refresh'], {
        cwd: root,
      })
      cricket = await readBacktestDataset(cricketPath)
    } catch (error) {
      warnings.push(`cricket import: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  const admin = adminFixturesToLive(JSON.parse(await readFile(adminPath, 'utf8')) as AdminFixtureFile)
  const incoming = [...admin]
  let awaitingPairings = 0
  let chessAdded = 0
  let chessUpdated = 0
  if (!options.skipDiscover) {
    console.error('chess: read Lichess broadcasts')
    const discovered = await discoverLichessBroadcasts({
      now,
      checkedOn,
      pauseMs: 150,
      getText: (url) => cachedText(root, url),
    })
    incoming.push(...discovered.fixtures)
    awaitingPairings = discovered.awaitingPairings
    warnings.push(...discovered.errors)
    const merged = mergeResultRecords(chess.records, discovered.results)
    chessAdded = merged.added
    chessUpdated = merged.updated
    if (merged.added > 0 || merged.updated > 0) {
      chess = { ...chess, checkedOn, records: merged.records }
      await writeBacktestDataset(chessPath, chess)
    }
    console.error(
      `chess: ${discovered.tours} classical broadcasts, ${discovered.fixtures.length} pairings, ${awaitingPairings} rounds without pairings, results +${merged.added} ~${merged.updated}`,
    )
  }

  const track = await readTrack(trackPath, now)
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
  await writeTrack(trackPath, lockedPass.track)

  let finalTrack = lockedPass.track
  let retune = lockedPass.report.retune
  let promotedLocks = [] as typeof lockedPass.report.locked
  let missed = lockedPass.report.missed
  let evaluated = lockedPass.report.evaluated
  if (!options.skipRetune) {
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
    await writeTrack(trackPath, finalTrack)
  }

  const locked = [...lockedPass.report.locked, ...promotedLocks]
  const entry: LiveJobResult = {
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
    locked: locked.map((row) => row.id),
    missed,
    evaluated,
    ambiguousResults: lockedPass.report.ambiguousResults,
    retune: retune.map((row) => ({ sport: row.sport, promoted: row.promoted, versionLabel: row.versionLabel, gain: row.gain })),
    ownerApproved: finalTrack.ownerApproved,
    publicSite: false,
    noindex: true,
  }
  await appendRunLog(logPath, entry)
  if (!options.quiet) {
    console.log(JSON.stringify({
      at: now,
      locked: locked.length,
      evaluated: entry.evaluated.length,
      missed: entry.missed.length,
      awaitingPairings,
      retune: entry.retune,
      warnings: warnings.length,
      track: trackPath,
    }))
  }
  return entry
}

async function cachedText(root: string, url: string): Promise<string> {
  const file = path.join(root, 'data/backtests/cache/lichess-live', Buffer.from(url).toString('base64url'))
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
      await mkdir(path.dirname(file), { recursive: true })
      await writeFile(file, text)
    }
    return text
  }
  throw new Error(last)
}
