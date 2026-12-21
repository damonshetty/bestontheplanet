import { BEGAMBLEAWARE_URL, FORECAST_DISCLAIMER, FORECAST_PAGE_PATHS } from '../forecasts/public'
import { fictionalSourceMarkersIn } from '../provenance'
import { CORE_INDEXABLE_PATHS, exportPathIsIndexable } from '../indexing'
import { pathIsAllowlisted } from '../indexing-policy'
import { continuationPaths } from '../rank-pages'
import { headersForPath } from './headers'
import { localUrlKinds } from './origins'

export const LAUNCH_PAGES = ['/', '/chess', '/cricket', '/about', '/methodology', '/privacy', '/terms'] as const

export const DISABLED_SPORTS = ['/snooker', '/darts', '/formula-1'] as const

export const HIDDEN_ROUTES = [
  '/predictions',
  '/predictions/cricket',
  '/predictions/chess',
  '/widgets',
  '/log-a-result',
  '/propose-a-category',
  '/contributors',
  '/embed/chess',
] as const

export const LEGAL_PAGES = ['/about', '/privacy', '/terms'] as const

export const PUBLIC_WRITE_PATHS = ['/log-a-result', '/propose-a-category', '/signup', '/comments', '/vote'] as const

export const ADMIN_WRITE_PATHS = ['/api/people', '/api/predictions', '/api/users', '/api/ranking-snapshots'] as const

export const FORECAST_READ_PATHS = [
  '/api/predictions',
  '/api/prediction-models',
  '/api/prediction-evaluations',
  '/api/fixtures',
] as const

export const DEMO_MARKERS = ['Demo Player', 'Demo Chess Player', 'Demo Batter', 'Demo Arrow', 'Demo Driver', 'Demonstration data', 'BOTP-DEMO'] as const

/**
 * Whole-document HTML cap for a public page, in UTF-8 bytes.
 *
 * Measured 28 Nov 2026 from the production server after clear-demo and a
 * licensed recompute (cricket: 1,124 ranked, 872 provisional). The first
 * figures were JavaScript string lengths: /cricket 423046, /cricket/places/2
 * 385493, / 294355, /chess 344122. /compare was 831514 because the search
 * catalogue was serialised twice.
 *
 * Re-measured the same evening as UTF-8 bytes on the production server against
 * the licensed database (2,034 cricket people, 181 chess). The finder now
 * reads the catalogue the shell already sends, so /compare is 289382.
 * /cricket is 423111, / is 294420, /chess is 344187. getCatalogue still asks
 * for 500 people, which is the payload these pages actually carry.
 *
 * The cap stays 25% above the earlier cricket document of 423046 (the same
 * headroom the board weight test uses). 423111 still fits. The check uses
 * UTF-8 byte length, so an accented name counts for more than one. smoke:launch
 * fetches /compare and every ranking continuation those pages link to.
 */
export const MEASURED_CRICKET_HTML_CHARS = 423_046
export const MAX_PUBLIC_HTML_BYTES = Math.ceil(MEASURED_CRICKET_HTML_CHARS * 1.25)

export function htmlByteLength(body: string): number {
  return Buffer.byteLength(body, 'utf8')
}

/** Fetched by smoke:launch and checked against the HTML byte cap. Not a launch page. */
export const SIZED_PAGES = ['/compare'] as const

const LAUNCH_PAGE_SET = new Set<string>(LAUNCH_PAGES)
const SIZED_PAGE_SET = new Set<string>([...LAUNCH_PAGES, ...SIZED_PAGES])

/** Catalogue rows as Next serialises them into the page. */
const PLAYER_KIND_ESCAPED = '\\"kind\\":\\"player\\"'
const PLAYER_KIND_PLAIN = '"kind":"player"'

export function playerEntryCount(body: string): number {
  return occurrences(body, PLAYER_KIND_ESCAPED) + occurrences(body, PLAYER_KIND_PLAIN)
}

function occurrences(body: string, token: string): number {
  return body.split(token).length - 1
}

export function htmlSizeLine(path: string, status: number, body: string): string {
  const bytes = htmlByteLength(body)
  const share = ((100 * bytes) / MAX_PUBLIC_HTML_BYTES).toFixed(1)
  return `${path} status ${status}, ${bytes} bytes, ${share}% of ${MAX_PUBLIC_HTML_BYTES}`
}

const PLACEHOLDER_MARKERS = [/placeholder@/i, /\bOPERATOR_NAME\b/, /\bOPERATOR_EMAIL\b/, /you@example\.com/i, /\bYour Name\b/]

const HEADINGS: Record<string, RegExp> = {
  '/': /Who is best on the planet/i,
  '/chess': /chess/i,
  '/cricket': /cricket/i,
  '/about': /About this ranking/,
  '/methodology': /How the score works/,
  '/privacy': /Privacy notice/,
  '/terms': /Terms of use/,
}

export type PageSnapshot = {
  path: string
  status: number
  headers: Record<string, string>
  body: string
}

export type LaunchIssue = { path: string; message: string }

export type LaunchMode = 'server' | 'static'

/** `allowlist` is the shipping mode. `force-all` is the SITE_NOINDEX kill switch. */
export type IndexingMode = 'allowlist' | 'force-all'

export type LaunchInput = {
  mode: LaunchMode
  /** Defaults to the shipping allowlist. smoke:launch sets this from the server env. */
  indexing?: IndexingMode
  /**
   * Routes that must stay noindex. The live smoke includes /predictions, /chess,
   * and one cricket player page discovered from the board.
   */
  samplePaths?: string[]
  pages: PageSnapshot[]
  writes?: PageSnapshot[]
  forecastReads?: PageSnapshot[]
  graphql?: PageSnapshot | null
  headersFile?: string
  forbidden?: string[]
  scanned?: { label: string; body: string }[]
  /** Production snapshot: canonicals must not still point at the machine that rendered them. */
  forbidLocalUrls?: boolean
  /** Forecast pages are public in this build, so /predictions must be 200 and carry the disclaimer. */
  forecasts?: boolean
  /** Every exported HTML file. A page-level robots override must not drop noindex. */
  exportedHtml?: { label: string; body: string }[]
}

export type LaunchReport = { ok: boolean; issues: LaunchIssue[] }

function byPath(pages: PageSnapshot[]): Map<string, PageSnapshot> {
  return new Map(pages.map((page) => [page.path, page]))
}

function header(page: PageSnapshot, name: string): string {
  return page.headers[name.toLowerCase()] ?? ''
}

export function hasRobotsNoindexMeta(body: string): boolean {
  return /<meta\b[^>]*name=["']robots["'][^>]*content=["'][^"']*noindex/i.test(body) ||
    /<meta\b[^>]*content=["'][^"']*noindex[^"']*["'][^>]*name=["']robots["']/i.test(body)
}

export function hasMetaDescription(body: string): boolean {
  return /<meta\b[^>]*name=["']description["'][^>]*content=["'][^"']+/i.test(body) ||
    /<meta\b[^>]*content=["'][^"']+["'][^>]*name=["']description["']/i.test(body)
}

/**
 * An absolute canonical link. Next prints the homepage as the origin with no
 * trailing slash (`https://bestontheplanet.org`), even when the metadata value
 * was `https://bestontheplanet.org/`.
 */
export function hasCanonicalUrl(body: string): boolean {
  return /<link\b[^>]*rel=["']canonical["'][^>]*href=["']https?:\/\/[^"']+["']/i.test(body) ||
    /<link\b[^>]*href=["']https?:\/\/[^"']+["'][^>]*rel=["']canonical["']/i.test(body)
}

/** First person URL on a ranking page, skipping places, lists and form. */
export function firstPlayerPath(html: string, sport: string): string | null {
  const re = new RegExp(`href=["'](/${sport}/([a-z0-9-]+))/?(?:["'#?])`, 'gi')
  const skip = new Set(['places', 'lists', 'form'])
  let match: RegExpExecArray | null
  while ((match = re.exec(html))) {
    if (skip.has(match[2])) continue
    return match[1]
  }
  return null
}

function indexingMode(input: LaunchInput): IndexingMode {
  return input.indexing ?? 'allowlist'
}

function indexingEnv(mode: IndexingMode): Record<string, string | undefined> {
  return {
    SITE_NOINDEX: mode === 'force-all' ? 'all' : 'allowlist',
    INDEXABLE_PATHS: process.env.INDEXABLE_PATHS,
    BOTP_ENABLED_SPORTS: process.env.BOTP_ENABLED_SPORTS,
  }
}

/** `index.html` is `/`. `about/index.html` is `/about`. `404.html` is `/404`. */
export function exportFilePath(label: string): string {
  const norm = label.replace(/\\/g, '/').replace(/^\.\//, '')
  if (norm === 'index.html') return '/'
  const without = norm.endsWith('/index.html') ? norm.slice(0, -'/index.html'.length) : norm.replace(/\.html$/i, '')
  if (!without) return '/'
  return without.startsWith('/') ? without : `/${without}`
}

function exportedFileIsIndexable(label: string, mode: IndexingMode): boolean {
  return mode === 'allowlist' && pageIsIndexable(exportFilePath(label), mode)
}

function sitemapLocPath(loc: string): string {
  try {
    const pathname = new URL(loc).pathname
    if (!pathname || pathname === '/') return '/'
    return pathname.endsWith('/') ? pathname.slice(0, -1) : pathname
  } catch {
    return ''
  }
}

function pageIsIndexable(path: string, mode: IndexingMode): boolean {
  return exportPathIsIndexable(path, indexingEnv(mode))
}

/**
 * Keep HTML whole. Next streams generateMetadata onto the end of the body, so
 * the robots meta on a large ranking page sits past a fixed prefix.
 */
export function launchResponseBody(contentType: string, text: string): string {
  const type = contentType.toLowerCase()
  if (type.includes('text/html') || type.includes('application/xhtml')) return text
  return text.length > 1_500_000 ? text.slice(0, 1_500_000) : text
}

function issue(issues: LaunchIssue[], path: string, message: string) {
  issues.push({ path, message })
}

function adminLinkPresent(body: string): boolean {
  return body.includes('href="/admin"') || body.includes('href\\":\\"/admin\\"')
}

export function credentialLeakKinds(text: string): string[] {
  const kinds: string[] = []
  if (/postgres(?:ql)?:\/\/[^\s'"`<>]+:[^\s'"`<>]+@/i.test(text)) kinds.push('postgres-url')
  if (/\bAKIA[0-9A-Z]{16}\b/.test(text)) kinds.push('aws-access-key')
  if (/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(text)) kinds.push('private-key')
  return kinds
}

export function graphqlExposesDocs(body: string): boolean {
  try {
    const json = JSON.parse(body) as { data?: unknown }
    if (!json.data || typeof json.data !== 'object') return false
    for (const value of Object.values(json.data)) {
      if (!value || typeof value !== 'object') continue
      const docs = (value as { docs?: unknown }).docs
      if (Array.isArray(docs) && docs.length > 0) return true
    }
    return false
  } catch {
    return false
  }
}

function requirePage(issues: LaunchIssue[], pages: Map<string, PageSnapshot>, path: string): PageSnapshot | null {
  const page = pages.get(path)
  if (!page) {
    issue(issues, path, 'response was not fetched')
    return null
  }
  return page
}

function checkNoindex(issues: LaunchIssue[], page: PageSnapshot, input: LaunchInput) {
  const indexable = pageIsIndexable(page.path, indexingMode(input))
  const meta = hasRobotsNoindexMeta(page.body)
  const response = /noindex/i.test(header(page, 'x-robots-tag'))
  const file = input.headersFile ? /noindex/i.test(headersForPath(input.headersFile, page.path)['x-robots-tag'] ?? '') : false
  if (indexable) {
    if (meta) issue(issues, page.path, 'indexable page still has robots meta noindex')
    if (response) issue(issues, page.path, 'indexable page sends X-Robots-Tag: noindex')
    if (file) issue(issues, page.path, 'indexable page is covered by an X-Robots-Tag: noindex header rule')
    if (page.path === '/') {
      if (!/<title>[^<]*Best on the planet/i.test(page.body)) issue(issues, page.path, 'homepage title is missing')
      if (!hasMetaDescription(page.body)) issue(issues, page.path, 'homepage meta description is missing')
      if (!hasCanonicalUrl(page.body)) issue(issues, page.path, 'homepage canonical URL is missing')
    }
    return
  }
  if (input.mode === 'server') {
    if (!meta) issue(issues, page.path, 'missing robots meta noindex')
    if (!response) issue(issues, page.path, 'missing X-Robots-Tag: noindex')
    return
  }
  if (!meta) issue(issues, page.path, 'missing robots meta noindex')
  if (!response && !file) issue(issues, page.path, 'static page has no X-Robots-Tag header and _headers does not set one')
}

function checkSamples(issues: LaunchIssue[], pages: Map<string, PageSnapshot>, input: LaunchInput) {
  const mode = indexingMode(input)
  const samples = input.samplePaths ?? []
  if (mode === 'allowlist') {
    if (!samples.includes('/predictions')) issue(issues, '/predictions', 'sample did not include /predictions')
    if (!samples.some((path) => path === '/chess' || path.startsWith('/chess/'))) {
      issue(issues, '/chess', 'sample did not include a chess page')
    }
    if (!samples.some((path) => /^\/cricket\/[a-z0-9-]+$/i.test(path))) {
      issue(issues, '/cricket', 'sample did not include a cricket player page')
    }
  }
  for (const path of samples) {
    const page = requirePage(issues, pages, path)
    if (!page) continue
    checkNoindex(issues, page, input)
  }
}

function checkSecrets(issues: LaunchIssue[], input: LaunchInput) {
  const secrets = (input.forbidden ?? []).map((value) => value.trim()).filter((value) => value.length >= 8)
  for (const scanned of input.scanned ?? []) {
    secrets.forEach((secret, index) => {
      if (scanned.body.includes(secret)) issue(issues, scanned.label, `forbidden string ${index + 1} found`)
    })
    for (const kind of credentialLeakKinds(scanned.body)) {
      issue(issues, scanned.label, `credential pattern found (${kind})`)
    }
  }
}

/**
 * Launch checks for the v1 public surface. The same function runs against the
 * Node server and against a static snapshot. Write probes are required only
 * for the server, where an anonymous POST must be refused.
 */
export function checkLaunch(input: LaunchInput): LaunchReport {
  const issues: LaunchIssue[] = []
  const pages = byPath(input.pages)

  for (const path of LAUNCH_PAGES) {
    const page = requirePage(issues, pages, path)
    if (!page) continue
    if (page.status !== 200) issue(issues, path, `expected 200, got ${page.status}`)
    const heading = HEADINGS[path]
    if (heading && !heading.test(page.body)) issue(issues, path, 'expected page heading was not in the body')
    if (/<h1[^>]*>\s*That page is not here\s*<\/h1>/.test(page.body)) issue(issues, path, 'rendered the not-found page')
    checkNoindex(issues, page, input)
    for (const marker of DEMO_MARKERS) {
      if (page.body.includes(marker)) issue(issues, path, `demo marker still visible: ${marker}`)
    }
    const hiddenLinks = [
      '/snooker',
      '/darts',
      '/formula-1',
      '/widgets',
      '/log-a-result',
      ...(input.forecasts ? [] : ['/predictions', '/predictions/cricket', '/predictions/chess']),
    ]
    for (const sport of hiddenLinks) {
      if (page.body.includes(`href="${sport}"`) || page.body.includes(`href="${sport}/"`)) {
        issue(issues, path, `links to hidden route ${sport}`)
      }
    }
    if (input.mode === 'static' && adminLinkPresent(page.body)) {
      issue(issues, path, 'footer still links to /admin')
    }
  }

  for (const path of LEGAL_PAGES) {
    const page = pages.get(path)
    if (!page || page.status !== 200) continue
    if (!/will appear here|mailto:/i.test(page.body)) {
      issue(issues, path, 'contact section does not say where the operator email will appear, and has no mailto link')
    }
    for (const marker of PLACEHOLDER_MARKERS) {
      if (marker.test(page.body)) issue(issues, path, `placeholder operator value is visible (${marker})`)
    }
  }

  for (const path of DISABLED_SPORTS) {
    const page = requirePage(issues, pages, path)
    if (!page) continue
    if (page.status !== 404) issue(issues, path, `disabled sport expected 404, got ${page.status}`)
  }

  for (const path of HIDDEN_ROUTES) {
    if (input.forecasts && (path === '/predictions' || path === '/predictions/cricket' || path === '/predictions/chess')) {
      continue
    }
    const page = requirePage(issues, pages, path)
    if (!page) continue
    if (page.status !== 404) issue(issues, path, `expected 404 while the feature is off, got ${page.status}`)
  }

  if (input.forecasts) {
    for (const path of FORECAST_PAGE_PATHS) {
      const page = requirePage(issues, pages, path)
      if (!page) continue
      if (page.status !== 200) issue(issues, path, `forecast page expected 200, got ${page.status}`)
      for (const message of forecastCopyIssues(page.body)) issue(issues, path, message)
      checkNoindex(issues, page, input)
    }
  }

  checkSamples(issues, pages, input)

  const robots = requirePage(issues, pages, '/robots.txt')
  const sitemap = requirePage(issues, pages, '/sitemap.xml')
  const mode = indexingMode(input)
  if (robots) {
    if (robots.status !== 200) issue(issues, '/robots.txt', `expected 200, got ${robots.status}`)
    if (mode === 'force-all') {
      if (!/disallow:\s*\//i.test(robots.body)) issue(issues, '/robots.txt', 'expected Disallow: / while the kill switch is on')
      if (/sitemap:/i.test(robots.body)) issue(issues, '/robots.txt', 'robots.txt advertises the sitemap while the kill switch is on')
    } else {
      if (/disallow\s*:/i.test(robots.body)) {
        issue(issues, '/robots.txt', 'Disallow would stop a crawler from reading noindex meta tags')
      }
      if (!/allow\s*:\s*\//i.test(robots.body)) issue(issues, '/robots.txt', 'expected Allow: / so the homepage can be crawled')
      if (!/sitemap\s*:/i.test(robots.body)) issue(issues, '/robots.txt', 'robots.txt does not advertise the sitemap')
    }
  }
  if (sitemap) {
    if (sitemap.status !== 200) issue(issues, '/sitemap.xml', `expected 200, got ${sitemap.status}`)
    const locs = [...sitemap.body.matchAll(/<loc>\s*([^<]+)\s*<\/loc>/gi)].map((match) => match[1].trim())
    if (mode === 'force-all') {
      if (locs.length > 0) issue(issues, '/sitemap.xml', 'sitemap lists URLs while the kill switch is on')
    } else {
      const env = indexingEnv(mode)
      for (const loc of locs) {
        const path = sitemapLocPath(loc)
        if (/:\/\/www\./i.test(loc)) issue(issues, '/sitemap.xml', `sitemap URL uses www: ${loc}`)
        if (path === '/' && loc.endsWith('/')) {
          issue(issues, '/sitemap.xml', 'homepage sitemap URL has a trailing slash; the canonical is the bare origin')
        }
        if (path !== '/' && loc.endsWith('/')) issue(issues, '/sitemap.xml', `sitemap URL has a trailing slash: ${loc}`)
        if (!path || !pathIsAllowlisted(path, env)) {
          issue(issues, '/sitemap.xml', `sitemap lists a URL off the allowlist: ${loc}`)
        }
      }
      for (const path of CORE_INDEXABLE_PATHS) {
        if (!pathIsAllowlisted(path, env)) continue
        if (!locs.some((loc) => sitemapLocPath(loc) === path)) {
          issue(issues, '/sitemap.xml', `sitemap does not list ${path}`)
        }
      }
    }
  }

  for (const page of input.pages) {
    if (page.path.startsWith('/methodology/') && /Config reviewed by/.test(page.body)) {
      issue(issues, page.path, 'reviewer credit is visible')
    }
  }

  if (input.mode === 'static') {
    if (!input.headersFile) issue(issues, '_headers', 'static snapshot has no _headers file')
    else if (mode === 'force-all') {
      if (!/noindex/i.test(headersForPath(input.headersFile, '/')['x-robots-tag'] ?? '')) {
        issue(issues, '_headers', 'kill switch does not set X-Robots-Tag: noindex on /')
      }
    } else {
      for (const path of ['/', '/about', '/methodology', '/methodology/forecasting', '/methodology/backtests']) {
        if (/noindex/i.test(headersForPath(input.headersFile, path)['x-robots-tag'] ?? '')) {
          issue(issues, '_headers', `${path} still gets X-Robots-Tag: noindex`)
        }
      }
      for (const path of [
        '/chess',
        '/predictions',
        '/predictions/cricket',
        '/predictions/chess',
        '/cricket/demo-batter-a',
        '/privacy',
        '/terms',
        '/methodology/calibration',
      ]) {
        if (!/noindex/i.test(headersForPath(input.headersFile, path)['x-robots-tag'] ?? '')) {
          issue(issues, '_headers', `${path} does not get X-Robots-Tag: noindex`)
        }
      }
    }
    for (const path of ['/admin', '/api', '/api/people']) {
      const page = requirePage(issues, pages, path)
      if (page && page.status !== 404) issue(issues, path, `static host should not serve this, got ${page.status}`)
    }
  }

  if (input.mode === 'server') {
    const writes = byPath(input.writes ?? [])
    for (const path of [...PUBLIC_WRITE_PATHS, ...ADMIN_WRITE_PATHS]) {
      const page = writes.get(path)
      if (!page) {
        issue(issues, path, 'anonymous POST was not probed')
        continue
      }
      if (page.status !== 401 && page.status !== 403) {
        issue(issues, path, `anonymous POST expected 401 or 403, got ${page.status}`)
      }
    }
    const reads = byPath(input.forecastReads ?? [])
    for (const path of FORECAST_READ_PATHS) {
      const page = reads.get(path)
      if (!page) {
        issue(issues, path, 'anonymous forecast read was not probed')
        continue
      }
      if (page.status !== 401 && page.status !== 403) {
        issue(issues, path, `anonymous forecast read expected 401 or 403, got ${page.status}`)
      }
    }
    if (!input.graphql) issue(issues, '/api/graphql', 'graphql probe was not run')
    else if (input.graphql.status === 200 && graphqlExposesDocs(input.graphql.body)) {
      issue(issues, '/api/graphql', 'anonymous graphql returned forecast docs')
    }
  }

  if (input.forbidLocalUrls) {
    const seen = new Set<string>()
    const consider = (label: string, body: string) => {
      if (seen.has(label)) return
      seen.add(label)
      const kinds = localUrlKinds(body)
      if (kinds.length) issue(issues, label, `local URL remains (${kinds.join(', ')})`)
    }
    for (const page of input.pages) consider(page.path, page.body)
    for (const scanned of input.scanned ?? []) consider(scanned.label, scanned.body)
  }

  for (const file of input.exportedHtml ?? []) {
    checkExportedRobots(issues, file.label, file.body, indexingMode(input))
  }

  for (const path of SIZED_PAGES) requirePage(issues, pages, path)

  const about = pages.get('/about')
  const compare = pages.get('/compare')
  if (about && compare) {
    const aboutPlayers = playerEntryCount(about.body)
    const comparePlayers = playerEntryCount(compare.body)
    if (aboutPlayers === 0 || comparePlayers === 0 || aboutPlayers !== comparePlayers) {
      issue(
        issues,
        '/compare',
        `player entries ${comparePlayers}, /about has ${aboutPlayers}; both must match and be above zero`,
      )
    }
  }

  const linkedContinuations = new Set<string>()
  for (const page of input.pages) {
    if (page.status === 200) {
      for (const path of continuationPaths(page.body)) linkedContinuations.add(path)
    }
    if (!SIZED_PAGE_SET.has(page.path)) continue
    if (page.status !== 200 && !LAUNCH_PAGE_SET.has(page.path)) {
      issue(issues, page.path, `expected 200, got ${page.status}`)
    }
    if (htmlByteLength(page.body) > MAX_PUBLIC_HTML_BYTES) {
      issue(issues, page.path, `html is ${htmlByteLength(page.body)} bytes, over the ${MAX_PUBLIC_HTML_BYTES} byte budget`)
    }
  }
  for (const path of linkedContinuations) {
    const page = pages.get(path)
    if (!page) {
      issue(issues, path, 'ranking continuation linked from a fetched page was not fetched')
      continue
    }
    if (page.status !== 200) issue(issues, path, `expected 200, got ${page.status}`)
    else checkNoindex(issues, page, input)
    if (htmlByteLength(page.body) > MAX_PUBLIC_HTML_BYTES) {
      issue(issues, path, `html is ${htmlByteLength(page.body)} bytes, over the ${MAX_PUBLIC_HTML_BYTES} byte budget`)
    }
  }

  checkSecrets(issues, input)
  return { ok: issues.length === 0, issues }
}

/**
 * The per-file checks for one exported file: configured secrets, credential
 * patterns, the fictional demonstration ledger, loopback URLs, and (for HTML)
 * the robots meta. The smoke script runs this one file at a time, because the
 * full export is well over a gigabyte and does not fit in memory at once.
 */
export function checkExportFile(
  file: { label: string; body: string; html: boolean },
  options: { forbidden?: string[]; forbidLocalUrls?: boolean; indexing?: IndexingMode },
): LaunchIssue[] {
  const issues: LaunchIssue[] = []
  for (const marker of fictionalSourceMarkersIn(file.body)) {
    issue(issues, file.label, `fictional source still visible: ${marker}`)
  }
  const secrets = (options.forbidden ?? []).map((value) => value.trim()).filter((value) => value.length >= 8)
  secrets.forEach((secret, index) => {
    if (file.body.includes(secret)) issue(issues, file.label, `forbidden string ${index + 1} found`)
  })
  for (const kind of credentialLeakKinds(file.body)) issue(issues, file.label, `credential pattern found (${kind})`)
  if (options.forbidLocalUrls) {
    const kinds = localUrlKinds(file.body)
    if (kinds.length) issue(issues, file.label, `local URL remains (${kinds.join(', ')})`)
  }
  if (file.html) checkExportedRobots(issues, file.label, file.body, options.indexing ?? 'allowlist')
  return issues
}

function checkExportedRobots(issues: LaunchIssue[], label: string, body: string, mode: IndexingMode): void {
  if (exportedFileIsIndexable(label, mode)) {
    if (hasRobotsNoindexMeta(body)) {
      const message = exportFilePath(label) === '/' ? 'homepage robots meta is noindex' : 'indexable page robots meta is noindex'
      issue(issues, label, message)
    }
    if (exportFilePath(label) === '/') {
      if (!/<title>[^<]*Best on the planet/i.test(body)) issue(issues, label, 'homepage title is missing')
      if (!hasMetaDescription(body)) issue(issues, label, 'homepage meta description is missing')
      if (!hasCanonicalUrl(body)) issue(issues, label, 'homepage canonical URL is missing')
    }
    return
  }
  if (!hasRobotsNoindexMeta(body)) issue(issues, label, 'missing robots meta noindex')
}

/** Words a forecast page must not use. The disclaimer itself is removed before the check. */
export const BETTING_WORDS = /\b(odds|bookmakers?|bookies|tips?|tipsters?|value bets?|stakes?|wagers?|payouts?|accumulators?|bet now|free bets?)\b/i

function visibleText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
}

/** A forecast page must show the disclaimer and the BeGambleAware link, and no betting language. */
export function forecastCopyIssues(html: string): string[] {
  const found: string[] = []
  const text = visibleText(html)
  if (!text.includes(FORECAST_DISCLAIMER)) found.push('forecast disclaimer is missing')
  if (!html.includes(`href="${BEGAMBLEAWARE_URL}"`)) found.push('BeGambleAware link is missing')
  const word = text.replace(FORECAST_DISCLAIMER, ' ').match(BETTING_WORDS)
  if (word) found.push(`betting language on a forecast page: ${word[0]}`)
  return found
}
