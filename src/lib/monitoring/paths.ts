/** Public calibration page. It stays noindex even though `/methodology` is allowlisted. */
export const CALIBRATION_PATH = '/methodology/calibration'

/** Versioned monitor file. The nightly refresh may commit this and nothing else new. */
export const CALIBRATION_FILE = 'src/lib/monitoring/calibration.json'

/**
 * Paths that stay noindex inside an allowlisted section.
 * `src/lib/indexing.ts` is unchanged. The allowlist still opens `/methodology`.
 * These paths opt out in the page metadata, the response header and `_headers`.
 */
export const SHADOW_LEADERBOARD_PATH = '/calibration'

export const FORCED_NOINDEX_PATHS = [CALIBRATION_PATH, SHADOW_LEADERBOARD_PATH] as const

export function pathForcesNoindex(pathname: string): boolean {
  if (!pathname) return false
  const bare = pathname.split('?')[0]?.split('#')[0] ?? ''
  const path = bare.length > 1 && bare.endsWith('/') ? bare.slice(0, -1) : bare
  return (FORCED_NOINDEX_PATHS as readonly string[]).includes(path)
}
