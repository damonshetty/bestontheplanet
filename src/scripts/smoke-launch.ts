import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'

import { loadNextBuildEnv } from '../lib/guards/load-env'
import { continuationPaths } from '../lib/rank-pages'
import { FORECAST_PAGE_PATHS } from '../lib/forecasts/public'
import { forcesAllNoindex } from '../lib/indexing-policy'
import { forecastsPublic } from '../lib/settings'
import {
  ADMIN_WRITE_PATHS,
  DISABLED_SPORTS,
  FORECAST_READ_PATHS,
  HIDDEN_ROUTES,
  LAUNCH_PAGES,
  SIZED_PAGES,
  PUBLIC_WRITE_PATHS,
  checkExportFile,
  checkLaunch,
  firstPlayerPath,
  htmlSizeLine,
  launchResponseBody,
  type IndexingMode,
  type LaunchIssue,
  type LaunchMode,
  type PageSnapshot,
} from '../lib/launch/smoke'

loadNextBuildEnv()

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(name)
  return index >= 0 ? process.argv[index + 1] : undefined
}

const base = (arg('--base-url') || process.env.SMOKE_BASE_URL || 'http://127.0.0.1:4317').replace(/\/$/, '')
const staticDir = arg('--static-dir')
const mode: LaunchMode = (arg('--mode') as LaunchMode | undefined) || (staticDir ? 'static' : 'server')
const forecasts = forecastsPublic()
const scanDir = arg('--scan-dir')
const requirePublicOrigin = process.argv.includes('--require-public-origin')
const allowDemo = process.argv.includes('--allow-demo')
/**
 * Demo-marker hits on the CI seed (chess and cricket only, demonstration names).
 * The check fails if this moves. A real export does not pass --allow-demo, so any marker there still fails.
 *
 * Seven launch pages carry BOTP-DEMO in the player catalogue.
 * Home, /chess and /cricket also carry the demo flag: "Demonstration data" and the example "Demo Player A" (6).
 * Those same seven pages carry "Demo Chess Player" and "Demo Batter", because the seeded names sit in the catalogue (14).
 * "Demo Arrow" and "Demo Driver" are markers too, but darts and Formula 1 are not in this seed.
 * 7 + 6 + 14 = 27.
 * The initials caption repeats a name that is already on the page, so it does not add a hit.
 */
const EXPECTED_DEMO_MARKER_ISSUES = 27
const TEXT_EXT = new Set(['.html', '.xml', '.txt', '.json', '.js', '.css', '.svg'])

async function fetchPage(urlPath: string, method = 'GET', body?: string): Promise<PageSnapshot> {
  const response = await fetch(`${base}${urlPath}`, {
    method,
    redirect: 'manual',
    headers: body ? { 'content-type': 'application/json', accept: 'application/json' } : { accept: 'text/html,application/json,text/plain,*/*' },
    body,
    signal: AbortSignal.timeout(20000),
  })
  const headers: Record<string, string> = {}
  response.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value
  })
  const text = await response.text()
  return { path: urlPath, status: response.status, headers, body: launchResponseBody(headers['content-type'] ?? '', text) }
}

function scriptSrcs(html: string): string[] {
  const srcs: string[] = []
  const re = /<script\b[^>]*\bsrc=["']([^"']+)["']/gi
  let match: RegExpExecArray | null
  while ((match = re.exec(html))) {
    const src = match[1]
    if (src.startsWith('/_next/static/')) srcs.push(src.split('?')[0])
  }
  return srcs
}

function methodLinks(html: string): string[] {
  const links: string[] = []
  const re = /href=["'](\/methodology\/[^"'#?]+)["']/gi
  let match: RegExpExecArray | null
  while ((match = re.exec(html))) links.push(match[1])
  return [...new Set(links)]
}

function walkFiles(dir: string, extension: string, found: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name)
    const stat = statSync(full)
    if (stat.isDirectory()) walkFiles(full, extension, found)
    else if (name.endsWith(extension)) found.push(full)
  }
  return found
}

function walkText(dir: string, found: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name)
    const stat = statSync(full)
    if (stat.isDirectory()) walkText(full, found)
    else if (TEXT_EXT.has(path.extname(name).toLowerCase())) found.push(full)
  }
  return found
}

async function main() {
  const paths = [
    ...LAUNCH_PAGES,
    ...SIZED_PAGES,
    ...DISABLED_SPORTS,
    ...HIDDEN_ROUTES,
    ...(forecasts ? FORECAST_PAGE_PATHS : []),
    '/robots.txt',
    '/sitemap.xml',
    ...(mode === 'static' ? ['/admin', '/api', '/api/people'] : []),
  ]
  const pages = await Promise.all(paths.map((urlPath) => fetchPage(urlPath)))
  const seen = new Set(pages.map((entry) => entry.path))
  let pending = [
    ...new Set(pages.filter((entry) => entry.status === 200).flatMap((entry) => continuationPaths(entry.body))),
  ].filter((urlPath) => !seen.has(urlPath))
  let guard = 0
  while (pending.length > 0 && guard < 8) {
    console.log(`checking ${pending.length} ranking continuation pages`)
    const fetched = await Promise.all(pending.map((urlPath) => fetchPage(urlPath)))
    pages.push(...fetched)
    for (const urlPath of pending) seen.add(urlPath)
    pending = [
      ...new Set(fetched.filter((entry) => entry.status === 200).flatMap((entry) => continuationPaths(entry.body))),
    ].filter((urlPath) => !seen.has(urlPath))
    guard += 1
  }
  const methodology = pages.find((entry) => entry.path === '/methodology')
  if (methodology && methodology.status === 200) {
    const extra = methodLinks(methodology.body).slice(0, 8)
    pages.push(...(await Promise.all(extra.map((urlPath) => fetchPage(urlPath)))))
  }

  const indexing: IndexingMode = forcesAllNoindex() ? 'force-all' : 'allowlist'
  const samplePaths = ['/predictions', '/chess']
  const cricketPage = pages.find((entry) => entry.path === '/cricket' && entry.status === 200)
  const chessPage = pages.find((entry) => entry.path === '/chess' && entry.status === 200)
  const cricketPlayer = cricketPage ? firstPlayerPath(cricketPage.body, 'cricket') : null
  const chessPlayer = chessPage ? firstPlayerPath(chessPage.body, 'chess') : null
  if (cricketPlayer) samplePaths.push(cricketPlayer)
  if (chessPlayer) samplePaths.push(chessPlayer)
  const extraSamples = samplePaths.filter((urlPath) => !pages.some((entry) => entry.path === urlPath))
  if (extraSamples.length > 0) pages.push(...(await Promise.all(extraSamples.map((urlPath) => fetchPage(urlPath)))))

  const scanned: { label: string; body: string }[] = pages
    .filter((entry) => entry.status === 200)
    .map((entry) => ({ label: entry.path, body: entry.body }))

  const scripts = [...new Set(pages.flatMap((entry) => scriptSrcs(entry.body)))].slice(0, 40)
  for (const src of scripts) {
    const file = await fetchPage(src)
    scanned.push({ label: src, body: file.body })
  }

  if (scanDir) {
    const root = path.resolve(scanDir)
    const files = walkFiles(root, '.js').slice(0, 200)
    for (const file of files) {
      scanned.push({ label: path.relative(process.cwd(), file), body: readFileSync(file, 'utf8').slice(0, 1_500_000) })
    }
    console.log(`scanned ${files.length} js files under ${root}`)
  }

  const forbidden = [
    process.env.PAYLOAD_SECRET,
    process.env.ADMIN_PASSWORD,
    process.env.DATABASE_URL,
    ...(process.env.SMOKE_FORBID ?? '').split('\n'),
  ].filter((value): value is string => Boolean(value && value.trim().length >= 8))
  console.log(`scanning responses for ${forbidden.length} configured secret values`)

  let headersFile: string | undefined
  const fileProblems: string[] = []
  // Export files are checked one at a time; the full copy is too big to hold in memory.
  const exportIssues: LaunchIssue[] = []
  if (staticDir) {
    const root = path.resolve(staticDir)
    const file = path.join(root, '_headers')
    headersFile = readFileSync(file, 'utf8')
    const htmlFiles = walkFiles(root, '.html')
    for (const entry of htmlFiles) {
      exportIssues.push(
        ...checkExportFile(
          { label: path.relative(root, entry), body: readFileSync(entry, 'utf8'), html: true },
          { forbidden, forbidLocalUrls: requirePublicOrigin, indexing },
        ),
      )
    }
    console.log(`checking robots meta on ${htmlFiles.length} exported html files`)
    if (requirePublicOrigin) {
      if (!existsSync(path.join(root, '404.html'))) fileProblems.push('404.html')
      const seen = new Set(htmlFiles)
      const files = walkText(root).filter((entry) => !seen.has(entry))
      for (const entry of files) {
        exportIssues.push(
          ...checkExportFile(
            { label: path.relative(process.cwd(), entry), body: readFileSync(entry, 'utf8'), html: false },
            { forbidden, forbidLocalUrls: true },
          ),
        )
      }
      console.log(`scanned ${htmlFiles.length + files.length} export files for loopback URLs`)
    }
  }

  const input = {
    mode,
    indexing,
    samplePaths,
    forecasts,
    pages,
    headersFile,
    forbidden,
    scanned,
    forbidLocalUrls: requirePublicOrigin,
    writes: mode === 'server' ? await Promise.all([...PUBLIC_WRITE_PATHS, ...ADMIN_WRITE_PATHS].map((urlPath) => fetchPage(urlPath, 'POST', '{}'))) : undefined,
    forecastReads: mode === 'server' ? await Promise.all(FORECAST_READ_PATHS.map((urlPath) => fetchPage(urlPath))) : undefined,
    graphql:
      mode === 'server'
        ? await fetchPage('/api/graphql', 'POST', JSON.stringify({ query: '{ Predictions { docs { id } } }' }))
        : undefined,
  }

  const sized = new Set<string>([...LAUNCH_PAGES, ...SIZED_PAGES])
  for (const page of pages) {
    if (sized.has(page.path) || page.path.includes('/places/') || page.path.includes('/lists/')) {
      console.log(htmlSizeLine(page.path, page.status, page.body))
    }
  }

  const report = checkLaunch(input)
  for (const name of fileProblems) report.issues.push({ path: name, message: 'missing from the static export' })
  report.issues.push(...exportIssues)
  if (allowDemo) {
    const dropped = report.issues.filter((item) => item.message.startsWith('demo marker still visible'))
    report.issues = report.issues.filter((item) => !item.message.startsWith('demo marker still visible'))
    console.log(`allowed ${dropped.length} demo-marker issues`)
    if (dropped.length !== EXPECTED_DEMO_MARKER_ISSUES) {
      for (const item of dropped) console.error(`  ${item.path}: ${item.message}`)
      report.issues.push({
        path: 'demo-markers',
        message: `expected ${EXPECTED_DEMO_MARKER_ISSUES} demo-marker issues on the CI seed, got ${dropped.length}`,
      })
    }
  }
  report.ok = report.issues.length === 0
  if (report.ok) {
    console.log(`launch smoke passed (${mode}) against ${base}`)
    return
  }
  console.error(`launch smoke failed (${mode}) against ${base}`)
  for (const item of report.issues) console.error(`  ${item.path}: ${item.message}`)
  process.exit(1)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
