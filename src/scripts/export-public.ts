import { existsSync, statSync } from 'node:fs'
import { mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'

import {
  CrawlQueue,
  LinkIndex,
  detach,
  documentLinks,
  EXPORT_PAGE_CAP,
  FEATURE_SEEDS,
  PAGES_MAX_FILE_BYTES,
  PAGES_MAX_FILES,
  personRoute,
} from '../lib/launch/crawl'
import { noindexHeadersFile } from '../lib/launch/headers'
import { notFoundHtml } from '../lib/launch/not-found-page'
import { isLocalSiteUrl, stripAdminLink, toPublicOrigin } from '../lib/launch/origins'
import { enabledSportSlugs } from '../lib/sports'
import { forecastsPublic } from '../lib/settings'

const base = (process.env.EXPORT_BASE_URL || 'http://127.0.0.1:4317').replace(/\/$/, '')
const siteUrl = (process.env.SITE_URL || '').trim().replace(/\/$/, '')
const publish = siteUrl && !isLocalSiteUrl(siteUrl) ? siteUrl : ''
const outDir = path.resolve(process.env.EXPORT_DIR || 'static-export')
const concurrency = Math.max(1, Math.min(16, Number(process.env.EXPORT_CONCURRENCY) || 6))
const enabled = enabledSportSlugs()
const sports = enabled === 'all' ? ['snooker', 'darts', 'cricket', 'formula-1', 'chess'] : enabled

const SKIP_PREFIXES = [
  '/admin',
  '/api',
  '/_next',
  '/embed',
  ...(forecastsPublic() ? [] : ['/predictions', '/try-it-live', '/forecast-data']),
  '/widgets',
  '/log-a-result',
  '/propose-a-category',
  '/contributors',
]

function destFor(urlPath: string): string {
  const clean = urlPath.replace(/^\//, '')
  if (!clean) return 'index.html'
  if (path.posix.extname(clean)) return clean
  return path.posix.join(clean, 'index.html')
}

function assetPaths(text: string): string[] {
  const assets: string[] = []
  const attr = /(?:href|src)=["'](\/_next\/[^"'#?]+)/gi
  let match: RegExpExecArray | null
  while ((match = attr.exec(text))) assets.push(match[1])
  const embedded = /\/_next\/static\/[A-Za-z0-9._~/-]+/g
  while ((match = embedded.exec(text))) assets.push(match[0])
  return [...new Set(assets)].map(detach)
}

function allowedPage(urlPath: string): boolean {
  if (!urlPath.startsWith('/') || urlPath.startsWith('//')) return false
  if (urlPath.includes('..')) return false
  if (SKIP_PREFIXES.some((prefix) => urlPath === prefix || urlPath.startsWith(`${prefix}/`))) return false
  return true
}

const TEXT_EXT = new Set(['.html', '.xml', '.txt', '.json', '.js', '.css', '.svg', '.map'])

function forPublish(rel: string, body: Buffer, type: string): Buffer {
  if (!publish) return body
  const ext = path.posix.extname(rel).toLowerCase()
  const textual = TEXT_EXT.has(ext) || type.includes('text/') || type.includes('json') || type.includes('javascript') || type.includes('xml')
  if (!textual) return body
  return Buffer.from(toPublicOrigin(stripAdminLink(body.toString('utf8')), publish))
}

async function save(rel: string, body: Buffer) {
  const full = path.join(outDir, rel)
  await mkdir(path.dirname(full), { recursive: true })
  await writeFile(full, body)
}

/** Clear a previous snapshot without removing the directory. It may be a bind mount. */
async function emptyDir(dir: string) {
  await mkdir(dir, { recursive: true })
  const entries = await readdir(dir)
  await Promise.all(entries.map((name) => rm(path.join(dir, name), { recursive: true, force: true })))
}

async function fetchUrl(urlPath: string): Promise<{ status: number; type: string; body: Buffer }> {
  let lastError: unknown
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await fetch(`${base}${urlPath}`, { redirect: 'manual', signal: AbortSignal.timeout(60000) })
      const body = Buffer.from(await response.arrayBuffer())
      if (response.status >= 500 && attempt < 3) continue
      return { status: response.status, type: response.headers.get('content-type') || '', body }
    } catch (error) {
      lastError = error
    }
  }
  throw new Error(`could not fetch ${urlPath}: ${lastError instanceof Error ? lastError.message : String(lastError)}`)
}

async function listFiles(dir: string): Promise<{ rel: string; size: number }[]> {
  const out: { rel: string; size: number }[] = []
  const entries = await readdir(dir, { withFileTypes: true })
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...(await listFiles(full)))
    else out.push({ rel: path.relative(outDir, full), size: (await stat(full)).size })
  }
  return out
}

/** Whether the static host has a file for this path. Mirrors serve-static and Cloudflare Pages. */
function exported(target: string): boolean {
  const clean = target.replace(/^\//, '')
  if (!clean) return existsSync(path.join(outDir, 'index.html'))
  const direct = path.join(outDir, clean)
  if (existsSync(direct) && statSync(direct).isFile()) return true
  return existsSync(path.join(direct, 'index.html')) || existsSync(`${direct}.html`)
}

async function main() {
  const started = Date.now()
  await emptyDir(outDir)

  const queue = new CrawlQueue(FEATURE_SEEDS)
  const savedPages: string[] = []
  const notSaved: string[] = []
  const linkIndex = new LinkIndex()
  const assetQueue: string[] = []
  const assetKnown = new Set<string>()
  const queueAssets = (paths: string[]) => {
    for (const asset of paths) {
      if (assetKnown.has(asset)) continue
      assetKnown.add(asset)
      assetQueue.push(asset)
    }
  }
  let attempted = 0

  async function crawlOne(urlPath: string) {
    if (!allowedPage(urlPath)) {
      notSaved.push(`${urlPath} (not exported by design)`)
      return
    }
    const fetched = await fetchUrl(urlPath)
    if (fetched.status !== 200) {
      notSaved.push(`${urlPath} (${fetched.status})`)
      return
    }
    const rel = destFor(urlPath)
    await save(rel, forPublish(rel, fetched.body, fetched.type))
    savedPages.push(urlPath)
    const isText = fetched.type.includes('text/') || fetched.type.includes('xml') || fetched.type.includes('json')
    if (!isText) return
    const text = fetched.body.toString('utf8')
    const links = documentLinks(text, publish).filter((link) => !link.startsWith('/_next/'))
    if (fetched.type.includes('html') || fetched.type.includes('xml')) linkIndex.add(urlPath, links)
    queue.add(links)
    const person = personRoute(urlPath, sports)
    if (person) queue.add([`/compare-data/${person.category}/${person.person}.json`])
    queueAssets(assetPaths(text))
  }

  const running = new Set<Promise<void>>()
  while (queue.size > 0 || running.size > 0) {
    while (running.size < concurrency && queue.size > 0 && attempted < EXPORT_PAGE_CAP) {
      const urlPath = queue.next()!
      attempted += 1
      const task = crawlOne(urlPath).finally(() => running.delete(task))
      running.add(task)
    }
    if (running.size === 0) break
    await Promise.race(running)
    if (attempted % 250 === 0 && attempted > 0) console.log(`crawled ${attempted}, waiting ${queue.size}`)
  }

  const assetSeen = new Set<string>()
  const savedAssets = new Set<string>()
  while (assetQueue.length > 0 && savedAssets.size < 800) {
    const urlPath = assetQueue.shift()!
    if (assetSeen.has(urlPath) || !urlPath.startsWith('/_next/static/')) continue
    assetSeen.add(urlPath)
    const fetched = await fetchUrl(urlPath)
    if (fetched.status !== 200) continue
    const rel = urlPath.replace(/^\//, '')
    await save(rel, forPublish(rel, fetched.body, fetched.type))
    savedAssets.add(urlPath)
    if (fetched.type.includes('javascript') || urlPath.endsWith('.js') || urlPath.endsWith('.css')) {
      queueAssets(assetPaths(fetched.body.toString('utf8')))
    }
  }

  const notFound = notFoundHtml({ sports })
  await save('404.html', Buffer.from(notFound))
  linkIndex.add('/404.html', documentLinks(notFound))
  await writeFile(path.join(outDir, '_headers'), noindexHeadersFile(process.env))
  if (publish) console.log(`rewrote loopback origins to ${publish}`)

  const files = await listFiles(outDir)
  const bytes = files.reduce((total, file) => total + file.size, 0)
  const problems: string[] = []

  if (queue.size > 0) {
    problems.push(`the ${EXPORT_PAGE_CAP}-route cap was reached with ${queue.size} linked routes still waiting, for example ${queue.pending().slice(0, 5).join(', ')}`)
  }
  const dead = linkIndex.dead(exported)
  for (const problem of dead) {
    const from = problem.from.join(', ')
    problems.push(`dead link ${problem.target}, linked from ${from}`)
  }
  if (files.length > PAGES_MAX_FILES) problems.push(`${files.length} files is over the Cloudflare Pages limit of ${PAGES_MAX_FILES}`)
  for (const file of files) {
    if (file.size > PAGES_MAX_FILE_BYTES) problems.push(`${file.rel} is ${file.size} bytes, over the 25 MiB file limit`)
  }

  console.log(
    [
      `exported ${savedPages.length} routes and ${savedAssets.size} assets in ${Math.round((Date.now() - started) / 1000)}s`,
      `html and xml pages checked ${linkIndex.pages}, internal links checked ${linkIndex.total}, dead links ${dead.length}`,
      `files ${files.length} of ${PAGES_MAX_FILES} allowed, size ${(bytes / 1024 / 1024).toFixed(1)} MiB`,
      `not saved (never linked, or skipped by design): ${notSaved.length}`,
      ...notSaved.slice(0, 40).map((line) => `  ${line}`),
      `output ${outDir}`,
    ].join('\n'),
  )
  if (problems.length > 0) {
    console.error(`export failed: ${problems.length} problem(s)`)
    for (const line of problems.slice(0, 200)) console.error(`  ${line}`)
    process.exit(1)
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
