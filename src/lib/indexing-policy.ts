/**
 * Gradual search indexing.
 *
 * The code default allowlist is `/`, `/methodology` and `/about`. Every other
 * URL stays `noindex, nofollow` until its path is added here or via
 * `INDEXABLE_PATHS`.
 *
 * `INDEXABLE_PATHS` is a comma-separated list. `/` matches only the homepage.
 * Any other entry matches that path and everything under it, so
 * `/methodology` also opens `/methodology/backtests`, `/methodology/forecasting`
 * and each published method page. A section such as `/cricket` works the same
 * way. A page that passes `indexable: false` stays noindex even when its path
 * is listed. Thin ranking and player pages still fail the content gates in
 * `src/lib/indexing.ts`.
 *
 * `SITE_NOINDEX` is the kill switch. `all`, `force`, `force-all`, `true`,
 * `on`, or `1` makes every page noindex again (meta robots, `X-Robots-Tag`,
 * `Disallow: /`, and an empty sitemap). Unset, empty, or `allowlist` uses the
 * allowlist. `false` is still the full public build for the demo guard and
 * the operator check. It does not by itself index pages that are off the
 * allowlist.
 */

type Env = Record<string, string | undefined>

export const DEFAULT_INDEXABLE_PATHS = ['/', '/methodology', '/about'] as const

/** Request header set by proxy.ts so the layout knows which URL it is rendering. */
export const REQUEST_PATH_HEADER = 'x-botp-path'

const FORCE_ALL = new Set(['all', 'force', 'force-all', 'true', 'on', '1', 'yes'])

export function normalizeIndexPath(value: string): string {
  const bare = value.trim().split('?')[0]?.split('#')[0] ?? ''
  if (!bare || bare === '/') return bare === '/' ? '/' : ''
  const withSlash = bare.startsWith('/') ? bare : `/${bare}`
  return withSlash.length > 1 && withSlash.endsWith('/') ? withSlash.slice(0, -1) : withSlash
}

/** Kill switch. Anything in this set hides every URL from indexing. */
export function forcesAllNoindex(env: Env = process.env): boolean {
  const value = (env.SITE_NOINDEX ?? '').trim().toLowerCase()
  return FORCE_ALL.has(value)
}

/** Allowlist. Missing or blank uses the code default. `/` is never treated as "everything". */
export function indexablePaths(env: Env = process.env): string[] {
  const raw = env.INDEXABLE_PATHS
  if (raw == null || raw.trim() === '') return [...DEFAULT_INDEXABLE_PATHS]
  const paths = raw
    .split(',')
    .map((part) => normalizeIndexPath(part))
    .filter((part) => part.length > 0)
  return paths.length > 0 ? [...new Set(paths)] : [...DEFAULT_INDEXABLE_PATHS]
}

/** True when `pathname` is `/` and `/` is listed, or when it is an allowlisted section. */
export function pathIsAllowlisted(pathname: string, env: Env = process.env): boolean {
  const path = normalizeIndexPath(pathname)
  if (!path) return false
  for (const entry of indexablePaths(env)) {
    if (entry === '/') {
      if (path === '/') return true
      continue
    }
    if (path === entry || path.startsWith(`${entry}/`)) return true
  }
  return false
}

/**
 * Whether this URL may be indexed. `pageIndexable: false` always wins, so
 * predictions, search, games and thin pages stay noindex inside an open section.
 */
export function pathIsIndexable(pathname: string, env: Env = process.env, pageIndexable?: boolean): boolean {
  if (pageIndexable === false) return false
  if (forcesAllNoindex(env)) return false
  return pathIsAllowlisted(pathname, env)
}
