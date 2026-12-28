import { CALIBRATION_FILE } from '../monitoring/paths'

/** Files the nightly job may commit. Anything else stays out of the commit. */

export const CRICKET_PATH = 'data/backtests/cricket.json'
export const CHESS_PATH = 'data/backtests/chess.json'
export const TRACK_PATH = 'data/live/track.json'
export const RUN_LOG_PATH = 'data/live/runs.jsonl'
export const PUBLIC_DATA_PATH = 'src/lib/forecasts/public-data.json'
export const SERVICE_SNAPSHOT_PATH = 'services/forecast/snapshot/public.json'
export const ADMIN_FIXTURES_PATH = 'data/live/admin-fixtures.json'
export const SHADOW_LEDGER_PATH = 'data/live/shadow-leaderboard.json'
export const CHALLENGER_FEATURES_PATH = 'data/live/challenger-features.json'
export const ELO_CRICKET_PATH = 'data/live/elo-cricket.json'
export const GLICKO_CRICKET_PATH = 'data/live/glicko-cricket.json'
export const CRICKET_CHALLENGER_STATE_PATH = 'data/live/cricket-challenger-state.json'
export const ELO_CHESS_PATH = 'data/live/elo-chess.json'
export const GLICKO_CHESS_PATH = 'data/live/glicko-chess.json'
export const CHESS_CHALLENGER_STATE_PATH = 'data/live/chess-challenger-state.json'
export const CHALLENGER_PUBLIC_PATH = 'src/lib/forecasts/challenger-public.json'

export const COMMIT_PATHS = [
  CRICKET_PATH,
  CHESS_PATH,
  TRACK_PATH,
  RUN_LOG_PATH,
  PUBLIC_DATA_PATH,
  SERVICE_SNAPSHOT_PATH,
  CALIBRATION_FILE,
  SHADOW_LEDGER_PATH,
  CHALLENGER_FEATURES_PATH,
  ELO_CRICKET_PATH,
  GLICKO_CRICKET_PATH,
  CRICKET_CHALLENGER_STATE_PATH,
  ELO_CHESS_PATH,
  GLICKO_CHESS_PATH,
  CHESS_CHALLENGER_STATE_PATH,
  CHALLENGER_PUBLIC_PATH,
] as const

export const SYNC_PATHS = [
  ...COMMIT_PATHS,
  ADMIN_FIXTURES_PATH,
  'data/backtests/cricket-long.json',
  'data/backtests/report.json',
  'data/backtests/report-0.3.json',
  'data/backtests/report-0.3.1.json',
  'data/backtests/report-0.3.1-chess-dates-2026-12-01.json',
  'data/official-ranks/fide-standard.json',
] as const

export type FileMap = Record<string, string | undefined>

/**
 * Timestamp-only edits are not a new score. Cricket and chess files are
 * compared as bytes, so a new checked-on date is saved with the refresh.
 */
export function materiallySame(file: string, before: string, after: string): boolean {
  if (before === after) return true
  if (file === TRACK_PATH) return canonicalTrack(before) === canonicalTrack(after)
  if (file === SERVICE_SNAPSHOT_PATH) return canonicalSnapshot(before) === canonicalSnapshot(after)
  if (file === PUBLIC_DATA_PATH) return canonicalPublicData(before) === canonicalPublicData(after)
  if (file === SHADOW_LEDGER_PATH) return canonicalShadow(before) === canonicalShadow(after)
  return false
}

export function chooseCommitFiles(before: FileMap, after: FileMap): string[] {
  const changed = COMMIT_PATHS.filter((file) => {
    const left = before[file]
    const right = after[file]
    if (right === undefined) return false
    if (left === undefined) return true
    return !materiallySame(file, left, right)
  })
  const meaningful = changed.filter((file) => file !== RUN_LOG_PATH)
  if (meaningful.length === 0) return []
  const wanted = new Set<string>(meaningful)
  if (changed.includes(RUN_LOG_PATH)) wanted.add(RUN_LOG_PATH)
  return COMMIT_PATHS.filter((file) => wanted.has(file))
}

function canonicalTrack(text: string): string {
  const value = JSON.parse(text) as { updatedAt?: string }
  delete value.updatedAt
  return JSON.stringify(value)
}

function canonicalSnapshot(text: string): string {
  const value = JSON.parse(text) as { generatedAt?: string; asOf?: string }
  delete value.generatedAt
  delete value.asOf
  return JSON.stringify(value)
}

function canonicalPublicData(text: string): string {
  const value = JSON.parse(text) as { checked?: { trackUpdatedAt?: string } }
  if (value.checked) delete value.checked.trackUpdatedAt
  return JSON.stringify(value)
}

/**
 * A quiet night can stamp `track.updatedAt` in memory, bake that stamp into
 * `public-data.json`, then skip committing `track.json` because only the
 * timestamp changed. Keep the baked `trackUpdatedAt` equal to the track file
 * that will actually be committed.
 */
export function reconcilePublicDataTrackTimestamp(beforeTrack: string, afterTrack: string, afterPublic: string): string {
  if (!materiallySame(TRACK_PATH, beforeTrack, afterTrack)) return afterPublic
  const committedUpdatedAt = (JSON.parse(beforeTrack) as { updatedAt?: string }).updatedAt
  if (!committedUpdatedAt) return afterPublic
  const published = JSON.parse(afterPublic) as { checked?: { trackUpdatedAt?: string } }
  if (!published.checked || published.checked.trackUpdatedAt === committedUpdatedAt) return afterPublic
  published.checked.trackUpdatedAt = committedUpdatedAt
  return `${JSON.stringify(published, null, 2)}\n`
}

function canonicalShadow(text: string): string {
  const value = JSON.parse(text) as { updatedAt?: string }
  delete value.updatedAt
  return JSON.stringify(value)
}
