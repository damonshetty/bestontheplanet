import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { bakeForecastSnapshot } from '../lib/forecasts/bake'
import { refreshChessModelState, type ChessModelStateRefresh } from '../lib/live/chess-model-state'
import {
  COMMIT_MESSAGE,
  commitFiles,
  FastForwardError,
  githubRequest,
  readBranchFiles,
  resolveWriteToken,
} from '../lib/live/github'
import { updateCricketModelStateIncremental, type CricketStateRefreshSummary } from '../lib/live/cricket-state-refresh'
import { runLiveJob, type LiveJobResult } from '../lib/live/job'
import { chooseCommitFiles, COMMIT_PATHS, PUBLIC_DATA_PATH, reconcilePublicDataTrackTimestamp, SYNC_PATHS, TRACK_PATH, type FileMap } from '../lib/live/persist'
import { writeChallengerPublic } from './challengers'
import { writeCalibrationFile } from '../lib/monitoring/alert'
import { PUBLIC_DISCLAIMER, writePublishedSnapshot } from '../lib/live/publish-snapshot'
import { runShadowPass, type ShadowRunSummary } from '../lib/shadow/run'

import { flag } from './import-shared'

const REPOSITORY = process.env.GITHUB_REPOSITORY || 'damonshetty/bestontheplanet'
const BRANCH = process.env.GITHUB_BRANCH || 'main'

/**
 * Nightly refresh. A dry run scores the files already on disk, writes nothing
 * back to git, and does not read a token. The Azure job omits --dry-run.
 *
 * Retune is always skipped. The published champion held-out figures stay the
 * ones copied from the frozen backtest reports. `npm run live` can still search
 * the grid, and it writes a new held-out only when it actually promotes.
 */
async function main() {
  const dryRun = process.argv.includes('--dry-run') || process.env.REFRESH_DRY_RUN === 'true'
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
  const { result, calibrationAlert, shadow, cricketState, chessState } = await runAndBake(root, true)
  await reconcileBakedTrackTimestamp(root, before)
  const files = chooseCommitFiles(before, await readLocal(root, COMMIT_PATHS))
  return report({ dryRun: true, pushed: false, commit: null, files, result, calibrationAlert, shadow, cricketState, chessState })
}

async function runLive(root: string) {
  const writer = process.env.NIGHTLY_WRITER || 'pat'
  const token = await resolveWriteToken({
    dryRun: false,
    writer,
    pat: process.env.GITHUB_CONTENTS_TOKEN,
    appId: process.env.GITHUB_APP_ID,
    installationId: process.env.GITHUB_APP_INSTALLATION_ID,
    privateKey: process.env.GITHUB_APP_PRIVATE_KEY,
  })
  if (!token) throw new Error('No write token. Refusing to score and then throw the result away.')
  const request = githubRequest(token)
  let parent = await readBranchFiles(request, REPOSITORY, BRANCH, [...SYNC_PATHS])
  await writeMap(root, parent.files)
  const before = pick(parent.files, COMMIT_PATHS)
  let baked = await runAndBake(root, false)
  await reconcileBakedTrackTimestamp(root, before)
  let chosen = chooseCommitFiles(before, await readLocal(root, COMMIT_PATHS))
  if (chosen.length === 0) {
    return report({ dryRun: false, pushed: false, commit: null, files: [], result: baked.result, calibrationAlert: baked.calibrationAlert, shadow: baked.shadow, cricketState: baked.cricketState, chessState: baked.chessState })
  }
  try {
    const sha = await push(request, parent.sha, root, chosen)
    return report({ dryRun: false, pushed: true, commit: sha, files: chosen, result: baked.result, calibrationAlert: baked.calibrationAlert, shadow: baked.shadow, cricketState: baked.cricketState, chessState: baked.chessState })
  } catch (error) {
    if (!(error instanceof FastForwardError)) throw error
    console.error('branch moved; scoring once more and pushing only if it is still a fast-forward')
    parent = await readBranchFiles(request, REPOSITORY, BRANCH, [...SYNC_PATHS])
    await writeMap(root, parent.files)
    const againBefore = pick(parent.files, COMMIT_PATHS)
    baked = await runAndBake(root, false)
    await reconcileBakedTrackTimestamp(root, againBefore)
    chosen = chooseCommitFiles(againBefore, await readLocal(root, COMMIT_PATHS))
    if (chosen.length === 0) {
      return report({ dryRun: false, pushed: false, commit: null, files: [], result: baked.result, calibrationAlert: baked.calibrationAlert, shadow: baked.shadow, cricketState: baked.cricketState, chessState: baked.chessState })
    }
    const sha = await push(request, parent.sha, root, chosen)
    return report({ dryRun: false, pushed: true, commit: sha, files: chosen, result: baked.result, calibrationAlert: baked.calibrationAlert, shadow: baked.shadow, cricketState: baked.cricketState, chessState: baked.chessState })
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
      if (content === undefined) throw new Error(`Missing ${file} after the refresh.`)
      return { path: file, content }
    }),
  })
}

async function runAndBake(root: string, dryRun: boolean): Promise<{ result: LiveJobResult; calibrationAlert: boolean; shadow: ShadowRunSummary | { error: string }; cricketState: CricketStateRefreshSummary; chessState: ChessModelStateRefresh | { error: string } }> {
  const result = await runLiveJob({
    root,
    now: flag('--now'),
    skipImport: dryRun || process.argv.includes('--skip-import'),
    skipDiscover: dryRun || process.argv.includes('--skip-discover'),
    skipRetune: true,
    quiet: true,
  })
  // Incremental cricket model state. Applies only matches after each saved
  // asOfDate. Does not refit the batch-fit challengers, does not promote, and
  // does not rewrite locked probabilities.
  const cricketState = await updateCricketModelStateIncremental(root)
  const baked = bakeForecastSnapshot(root)
  await mkdir(path.dirname(path.join(root, 'src/lib/forecasts/public-data.json')), { recursive: true })
  await writeFile(path.join(root, 'src/lib/forecasts/public-data.json'), `${JSON.stringify(baked, null, 2)}\n`)
  writePublishedSnapshot(root)
  // Held-out challenger studies and locked side-by-side rows. Dry-run skips
  // this walk so CI stays inside the check-job timeout; a live refresh writes
  // the committed public snapshot. Locked champion probabilities are copied,
  // not rewritten.
  if (!dryRun) await writeChallengerPublic(root, true)
  const calibration = writeCalibrationFile(root)
  // Shadow challenger pass. It runs after the champion has locked and scored,
  // writes only the shadow ledger and feature cache, and never promotes.
  // A shadow failure is reported and does not stop the champion refresh.
  let shadow: ShadowRunSummary | { error: string }
  try {
    shadow = await runShadowPass(root, result.at)
  } catch (error) {
    shadow = { error: error instanceof Error ? error.message : String(error) }
    console.error('shadow: ' + shadow.error)
  }
  // Incremental chess model state. Elo and Glicko-2 advance from newly
  // completed games. Batch-fit challenger weights stay unchanged. The live
  // champion and already-locked probabilities are not rewritten.
  let chessState: ChessModelStateRefresh | { error: string }
  try {
    chessState = await refreshChessModelState(root, { incremental: true, quiet: true })
  } catch (error) {
    chessState = { error: error instanceof Error ? error.message : String(error) }
    console.error('chess-state: ' + chessState.error)
  }
  return { result, calibrationAlert: calibration.alert, shadow, cricketState, chessState }
}

function report(input: {
  dryRun: boolean
  pushed: boolean
  commit: string | null
  files: string[]
  result: LiveJobResult
  calibrationAlert: boolean
  shadow: ShadowRunSummary | { error: string }
  cricketState: CricketStateRefreshSummary
  chessState: ChessModelStateRefresh | { error: string }
}) {
  return {
    dryRun: input.dryRun,
    pushed: input.pushed,
    commit: input.commit,
    files: input.files,
    evaluated: input.result.evaluated.length,
    locked: input.result.locked.length,
    missed: input.result.missed.length,
    fixturesAdded: input.result.fixturesAdded.length,
    warnings: input.result.warnings.length,
    disclaimer: PUBLIC_DISCLAIMER,
    calibrationAlert: input.calibrationAlert,
    shadow: input.shadow,
    cricketState: input.cricketState,
    chessState: input.chessState,
    skipped: [...(input.dryRun ? ['import', 'discover'] : []), 'retune'],
  }
}

async function copyWorkTree(source: string): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), 'botp-refresh-'))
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
