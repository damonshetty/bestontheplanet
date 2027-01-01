import { execFile } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'

import { readBacktestDataset, writeBacktestDataset } from '../backtests/dataset'
import { adminFixturesToLive, type AdminFixtureFile } from './admin'
import { refreshChessModelState } from './chess-model-state'
import { runLiveCycle } from './cycle'
import { updateCricketModelStateIncremental } from './cricket-state-refresh'
import { advanceChessGlicko, loadGlickoLockState } from './glicko-lock'
import { discoverLichessBroadcasts, mergeResultRecords, type DiscoverResult } from './discover'
import { pendingChessScores, type AwaitingRound } from './lock-check'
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
  /** Chess lock-check skips Cricsheet and only fetches rounds whose start is near. */
  mode?: 'full' | 'chess-lock'
  /** Recheck only these Lichess round ids. The pre-start retry uses this. */
  onlyRoundIds?: string[]
  /** Known unpaired rounds for a cheap recheck. Skips the broadcast list. */
  onlyRounds?: AwaitingRound[]
  /** Reuse a previous Lichess scan instead of fetching again. Used after main moves. */
  reuseDiscover?: DiscoverResult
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
  awaitingRounds: AwaitingRound[]
  /** Present after a Lichess scan so a later retry can reuse it. Not written to the run log. */
  discover?: DiscoverResult
  fixtures: number
  fixturesAdded: string[]
  fixtureConflicts: string[]
  locked: string[]
  missed: string[]
  evaluated: string[]
  voided: string[]
  skipped: boolean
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
  const chessLock = options.mode === 'chess-lock'
  const trackPath = path.join(root, 'data/live/track.json')
  const logPath = path.join(root, 'data/live/runs.jsonl')
  const adminPath = path.join(root, 'data/live/admin-fixtures.json')
  const cricketPath = path.join(root, 'data/backtests/cricket.json')
  const chessPath = path.join(root, 'data/backtests/chess.json')
  let cricket = await readBacktestDataset(cricketPath)
  let chess = await readBacktestDataset(chessPath)
  const trackBefore = await readTrack(trackPath, now)

  if (!options.skipImport && !chessLock) {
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

  const admin = chessLock ? [] : adminFixturesToLive(JSON.parse(await readFile(adminPath, 'utf8')) as AdminFixtureFile)
  const incoming = [...admin]
  let awaitingPairings = 0
  let awaitingRounds: AwaitingRound[] = []
  let chessAdded = 0
  let chessUpdated = 0
  const voided: string[] = []
  let discovered: DiscoverResult | undefined
  if (options.reuseDiscover) {
    discovered = options.reuseDiscover
    console.error('chess: reuse the Lichess scan already collected in this run')
  } else if (!options.skipDiscover) {
    const recheck = Boolean(options.onlyRounds?.length)
    console.error(
      chessLock
        ? recheck
          ? 'chess: recheck unpaired rounds whose start is near'
          : 'chess: lock-check Lichess rounds whose start is near'
        : 'chess: read Lichess broadcasts',
    )
    discovered = await discoverLichessBroadcasts({
      now,
      checkedOn,
      pauseMs: 150,
      getText: (url) => cachedText(root, url),
      getStatus: (url) => cachedStatus(root, url),
      mode: chessLock ? 'lock-check' : 'full',
      pendingFixtures: options.onlyRoundIds || options.onlyRounds ? [] : pendingChessScores(trackBefore, now),
      onlyRoundIds: options.onlyRoundIds,
      onlyRounds: options.onlyRounds,
    })
  }
  if (discovered) {
    if (chessLock && discovered.skipped) {
      const idle: LiveJobResult = {
        at: now,
        warnings: discovered.errors,
        cricketResults: cricket.records.length,
        chessResults: chess.records.length,
        chessAdded: 0,
        chessUpdated: 0,
        awaitingPairings: 0,
        awaitingRounds: [],
        discover: discovered,
        fixtures: trackBefore.fixtures.length,
        fixturesAdded: [],
        fixtureConflicts: [],
        locked: [],
        missed: [],
        evaluated: [],
        voided: [],
        skipped: true,
        ambiguousResults: [],
        retune: [],
        ownerApproved: trackBefore.ownerApproved,
        publicSite: false,
        noindex: true,
      }
      if (!options.quiet) {
        console.log(JSON.stringify({ at: now, skipped: true, reason: 'no chess round starts soon and no locked game is waiting to be scored' }))
      }
      return idle
    }
    incoming.push(...discovered.fixtures)
    awaitingPairings = discovered.awaitingPairings
    awaitingRounds = discovered.awaitingRounds
    warnings.push(...discovered.errors)
    for (const fixtureId of discovered.missingRounds) {
      const fixture = trackBefore.fixtures.find((row) => row.id === fixtureId)
      if (fixture && fixture.status === 'scheduled') {
        fixture.status = 'void'
        voided.push(fixtureId)
      }
    }
    if (voided.length > 0) await writeTrack(trackPath, trackBefore)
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
  // Advance saved ratings before a new lock. Existing locked rows are not rewritten.
  if (!chessLock) await updateCricketModelStateIncremental(root)
  if (!chessLock) await refreshChessModelState(root, { incremental: true, quiet: true })
  const glicko = loadGlickoLockState(root)
  if (chessLock) {
    glicko.chess = advanceChessGlicko(glicko.chess, chess.records)
  }
  const shared = {
    now,
    cricketResults: cricket.records,
    chessResults: chess.records,
    cricketConfig: methods.cricket,
    chessConfig: methods.chess,
    glicko,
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
  if (!options.skipRetune && !chessLock) {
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
    awaitingRounds,
    fixtures: finalTrack.fixtures.length,
    fixturesAdded: lockedPass.report.fixturesAdded,
    fixtureConflicts: lockedPass.report.fixtureConflicts,
    locked: locked.map((row) => row.id),
    missed,
    evaluated,
    voided,
    skipped: false,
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
      voided: entry.voided.length,
      skipped: false,
      missed: entry.missed.length,
      awaitingPairings,
      retune: entry.retune,
      warnings: warnings.length,
      track: trackPath,
    }))
  }
  return { ...entry, discover: discovered }
}

async function cachedText(root: string, url: string): Promise<string> {
  const fetched = await cachedStatus(root, url)
  if (fetched.status !== 200) throw new Error(`Lichess ${fetched.status} for ${url}`)
  return fetched.text
}

async function cachedStatus(root: string, url: string): Promise<{ status: number; text: string }> {
  const file = path.join(root, 'data/backtests/cache/lichess-live', Buffer.from(url).toString('base64url'))
  const pgn = url.endsWith('.pgn')
  if (pgn) {
    try {
      const cached = await readFile(file, 'utf8')
      if (cached.includes('[White "') && !cached.includes('[Result "*"]')) return { status: 200, text: cached }
    } catch {
      // Fetch below.
    }
  }
  let last = `request failed for ${url}`
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const response = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/json, application/x-chess-pgn, text/plain' } })
    if (response.status === 429 || response.status >= 500) {
      last = `Lichess ${response.status} for ${url}`
      if (attempt < 4) {
        const retryAfter = Number(response.headers.get('retry-after'))
        const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter * 1000, 30_000) : 800 * 2 ** (attempt + 1)
        await new Promise((resolve) => setTimeout(resolve, waitMs))
      }
      continue
    }
    const text = await response.text()
    if (response.status === 404) return { status: 404, text }
    if (!response.ok) throw new Error(`Lichess ${response.status} for ${url}`)
    if (pgn && text.includes('[White "') && !text.includes('[Result "*"]')) {
      await mkdir(path.dirname(file), { recursive: true })
      await writeFile(file, text)
    }
    return { status: 200, text }
  }
  throw new Error(last)
}
