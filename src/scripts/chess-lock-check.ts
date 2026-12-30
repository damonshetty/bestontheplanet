import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { bakeForecastSnapshot } from '../lib/forecasts/bake'
import {
  commitFiles,
  FastForwardError,
  githubRequest,
  readBranchFiles,
  resolveWriteToken,
} from '../lib/live/github'
import { runLiveJob, type LiveJobResult } from '../lib/live/job'
import { mergeDiscoverResults, type DiscoverResult } from '../lib/live/discover'
import { runPrestartRetry } from '../lib/live/lock-check'
import { chooseCommitFiles, COMMIT_PATHS, PUBLIC_DATA_PATH, reconcilePublicDataTrackTimestamp, SYNC_PATHS, TRACK_PATH, type FileMap } from '../lib/live/persist'
import { writeCalibrationFile } from '../lib/monitoring/alert'
import { PUBLIC_DISCLAIMER, writePublishedSnapshot } from '../lib/live/publish-snapshot'

import { flag } from './import-shared'

const REPOSITORY = process.env.GITHUB_REPOSITORY || 'damonshetty/bestontheplanet'
const BRANCH = process.env.GITHUB_BRANCH || 'main'
const COMMIT_MESSAGE = `Lock or score chess forecasts

Locks a classical pairing only while its start is still ahead, and scores a finished locked game. Probabilities only.`

/**
 * Lightweight chess lock-check. A dry run writes nothing back to git and does
 * not read a token. The scheduled workflow omits --dry-run and commits only
 * when a pre-start forecast is locked, a finished lock is scored, or a
 * cancelled round is voided. The JSON report includes `pushed` and `commit`
 * so the workflow can rebuild Pages only after a real push.
 *
 * The held-out challenger walk stays on the nightly refresh. This check has to
 * finish inside the workflow timeout, including a pre-start wait and one cheap
 * replay if `main` moves before the push.
 */
async function main() {
  const dryRun = process.argv.includes('--dry-run') || process.env.CHESS_LOCK_DRY_RUN === 'true'
  const source = process.cwd()
  const root = dryRun ? await copyWorkTree(source) : source
  try {
    const summary = dryRun ? await runDry(root) : await runLive(root)
    console.log(JSON.stringify(summary))
  } finally {
    if (dryRun) await rm(root, { recursive: true, force: true })
  }
}

async function reconcileBakedTrackTimestamp(root: string, before: FileMap) {
  const after = await readLocal(root, [TRACK_PATH, PUBLIC_DATA_PATH])
  if (!before[TRACK_PATH] || !after[TRACK_PATH] || !after[PUBLIC_DATA_PATH]) return
  const reconciled = reconcilePublicDataTrackTimestamp(before[TRACK_PATH], after[TRACK_PATH], after[PUBLIC_DATA_PATH])
  if (reconciled !== after[PUBLIC_DATA_PATH]) await writeFile(path.join(root, PUBLIC_DATA_PATH), reconciled)
}

async function runDry(root: string) {
  const before = await readLocal(root, COMMIT_PATHS)
  const baked = await runAndBake(root)
  await reconcileBakedTrackTimestamp(root, before)
  const files = chooseCommitFiles(before, await readLocal(root, COMMIT_PATHS))
  return report({ dryRun: true, pushed: false, commit: null, files, result: baked.result, calibrationAlert: baked.calibrationAlert })
}

async function runLive(root: string) {
  const writer = process.env.NIGHTLY_WRITER || 'pat'
  const token = await resolveWriteToken({
    dryRun: false,
    writer,
    pat: process.env.GITHUB_CONTENTS_TOKEN || process.env.GITHUB_TOKEN,
    appId: process.env.GITHUB_APP_ID,
    installationId: process.env.GITHUB_APP_INSTALLATION_ID,
    privateKey: process.env.GITHUB_APP_PRIVATE_KEY,
  })
  if (!token) throw new Error('No write token. Refusing to score and then throw the result away.')
  const request = githubRequest(token)
  let parent = await readBranchFiles(request, REPOSITORY, BRANCH, [...SYNC_PATHS])
  await writeMap(root, parent.files)
  const before = pick(parent.files, COMMIT_PATHS)
  let baked = await runAndBake(root)
  await reconcileBakedTrackTimestamp(root, before)
  let chosen = chooseCommitFiles(before, await readLocal(root, COMMIT_PATHS))
  if (chosen.length === 0) {
    return report({ dryRun: false, pushed: false, commit: null, files: [], result: baked.result, calibrationAlert: baked.calibrationAlert })
  }
  try {
    const sha = await push(request, parent.sha, root, chosen)
    return report({ dryRun: false, pushed: true, commit: sha, files: chosen, result: baked.result, calibrationAlert: baked.calibrationAlert })
  } catch (error) {
    if (!(error instanceof FastForwardError)) throw error
    console.error('branch moved; replaying chess locks on the new main and pushing only if it is still a fast-forward')
    parent = await readBranchFiles(request, REPOSITORY, BRANCH, [...SYNC_PATHS])
    await writeMap(root, parent.files)
    const againBefore = pick(parent.files, COMMIT_PATHS)
    baked = await runAndBake(root, { reuseDiscover: baked.discover, skipPrestartRetry: true })
    await reconcileBakedTrackTimestamp(root, againBefore)
    chosen = chooseCommitFiles(againBefore, await readLocal(root, COMMIT_PATHS))
    if (chosen.length === 0) {
      return report({ dryRun: false, pushed: false, commit: null, files: [], result: baked.result, calibrationAlert: baked.calibrationAlert })
    }
    const sha = await push(request, parent.sha, root, chosen)
    return report({ dryRun: false, pushed: true, commit: sha, files: chosen, result: baked.result, calibrationAlert: baked.calibrationAlert })
  }
}

async function push(request: ReturnType<typeof githubRequest>, parentSha: string, root: string, files: string[]) {
  const contents = await readLocal(root, files)
  return commitFiles({
    request,
    repository: REPOSITORY,
    branch: BRANCH,
    parentSha,
    message: COMMIT_MESSAGE,
    files: files.map((file) => {
      const content = contents[file]
      if (content === undefined) throw new Error(`Missing ${file} after the chess lock-check.`)
      return { path: file, content }
    }),
  })
}

async function runAndBake(
  root: string,
  options: { reuseDiscover?: DiscoverResult; skipPrestartRetry?: boolean } = {},
): Promise<{ result: LiveJobResult; calibrationAlert: boolean; discover?: DiscoverResult }> {
  const frozenNow = flag('--now')
  let discover = options.reuseDiscover
  let result = await runLiveJob({
    root,
    now: frozenNow,
    skipImport: true,
    skipDiscover: process.argv.includes('--skip-discover') || Boolean(options.reuseDiscover),
    skipRetune: true,
    mode: 'chess-lock',
    reuseDiscover: options.reuseDiscover,
    quiet: true,
  })
  discover = result.discover ?? discover
  if (!result.skipped && !frozenNow && !process.argv.includes('--skip-discover') && !options.skipPrestartRetry) {
    const retry = await runPrestartRetry({
      awaiting: result.awaitingRounds,
      clock: {
        now: () => Date.now(),
        sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      },
      recheck: async (rounds, nowIso) => {
        const again = await runLiveJob({
          root,
          now: nowIso,
          skipImport: true,
          skipRetune: true,
          mode: 'chess-lock',
          onlyRoundIds: rounds.map((round) => round.id),
          onlyRounds: rounds,
          quiet: true,
        })
        if (discover && again.discover) discover = mergeDiscoverResults(discover, again.discover)
        else discover = again.discover ?? discover
        result = mergeJobResults(result, again)
        return { awaiting: again.awaitingRounds, locked: again.locked }
      },
    })
    if (retry.rechecks > 0) {
      console.error(`chess: pre-start retry waited ${retry.waitedMs}ms, rechecked ${retry.rechecks}, locked ${retry.locked.length}`)
    }
  }
  if (result.skipped) return { result, calibrationAlert: false, discover }
  const baked = bakeForecastSnapshot(root)
  await mkdir(path.dirname(path.join(root, 'src/lib/forecasts/public-data.json')), { recursive: true })
  await writeFile(path.join(root, 'src/lib/forecasts/public-data.json'), `${JSON.stringify(baked, null, 2)}\n`)
  writePublishedSnapshot(root)
  const calibration = writeCalibrationFile(root)
  return { result, calibrationAlert: calibration.alert, discover }
}

function mergeJobResults(first: LiveJobResult, next: LiveJobResult): LiveJobResult {
  return {
    ...next,
    warnings: [...first.warnings, ...next.warnings],
    chessAdded: first.chessAdded + next.chessAdded,
    chessUpdated: first.chessUpdated + next.chessUpdated,
    fixturesAdded: [...first.fixturesAdded, ...next.fixturesAdded],
    fixtureConflicts: [...first.fixtureConflicts, ...next.fixtureConflicts],
    locked: [...first.locked, ...next.locked],
    missed: [...new Set([...first.missed, ...next.missed])],
    evaluated: [...new Set([...first.evaluated, ...next.evaluated])],
    voided: [...new Set([...first.voided, ...next.voided])],
    skipped: false,
    discover: next.discover ?? first.discover,
  }
}

function report(input: {
  dryRun: boolean
  pushed: boolean
  commit: string | null
  files: string[]
  result: LiveJobResult
  calibrationAlert: boolean
}) {
  return {
    dryRun: input.dryRun,
    pushed: input.pushed,
    commit: input.commit,
    files: input.files,
    skipped: input.result.skipped,
    evaluated: input.result.evaluated.length,
    locked: input.result.locked.length,
    voided: input.result.voided.length,
    missed: input.result.missed.length,
    fixturesAdded: input.result.fixturesAdded.length,
    warnings: input.result.warnings.length,
    disclaimer: PUBLIC_DISCLAIMER,
    calibrationAlert: input.calibrationAlert,
  }
}

async function copyWorkTree(source: string): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), 'botp-chess-lock-'))
  for (const file of SYNC_PATHS) {
    const dest = path.join(root, file)
    await mkdir(path.dirname(dest), { recursive: true })
    await cp(path.join(source, file), dest)
  }
  return root
}

async function readLocal(root: string, files: readonly string[]): Promise<FileMap> {
  const out: FileMap = {}
  for (const file of files) {
    out[file] = await readFile(path.join(root, file), 'utf8')
  }
  return out
}

async function writeMap(root: string, files: Record<string, string>) {
  for (const [file, content] of Object.entries(files)) {
    const dest = path.join(root, file)
    await mkdir(path.dirname(dest), { recursive: true })
    await writeFile(dest, content)
  }
}

function pick(files: Record<string, string>, paths: readonly string[]): FileMap {
  const out: FileMap = {}
  for (const file of paths) out[file] = files[file]
  return out
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
