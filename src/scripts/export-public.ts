import { mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { enqueueCrawl, EXPORT_PAGE_CAP } from '../lib/launch/crawl'
import { NOINDEX_HEADERS_FILE } from '../lib/launch/headers'
import { isLocalSiteUrl, stripAdminLink, toPublicOrigin } from '../lib/launch/origins'

const base = (process.env.EXPORT_BASE_URL || 'http://127.0.0.1:4317').replace(/\/$/, '')
const siteUrl = (process.env.SITE_URL || '').trim()
const publish = siteUrl && !isLocalSiteUrl(siteUrl) ? siteUrl : ''
const outDir = path.resolve(process.env.EXPORT_DIR || 'static-export')

const SEEDS = ['/', '/chess', '/cricket', '/about', '/methodology', '/architecture', '/privacy', '/terms', '/robots.txt', '/sitemap.xml']

const SKIP_PREFIXES = ['/admin', '/api', '/_next', '/embed', '/predictions', '/widgets', '/log-a-result', '/propose-a-category', '/contributors']

function destFor(urlPath: string): string {
  const clean = urlPath.replace(/^\//, '')
  if (!clean) return 'index.html'
  if (path.posix.extname(clean)) return clean
  return path.posix.join(clean, 'index.html')
}

function localPaths(html: string): { pages: string[]; assets: string[] } {
  const pages: string[] = []
  const assets: string[] = []
  const attr = /(?:href|src|action)=["']([^"'#]+)["']/gi
  let match: RegExpExecArray | null
  while ((match = attr.exec(html))) {
    const raw = match[1]
    if (!raw.startsWith('/') || raw.startsWith('//')) continue
    const urlPath = raw.split('?')[0]
    if (urlPath.startsWith('/_next/')) assets.push(urlPath)
    else pages.push(urlPath)
  }
  const embedded = /\/_next\/static\/[A-Za-z0-9._~/-]+/g
  let asset: RegExpExecArray | null
  while ((asset = embedded.exec(html))) assets.push(asset[0])
  // The command palette stores its links in the flight payload. Next escapes the quotes.
  const jsonHref = /\\?"href\\?":\\?"(\/[^"\\?#]+)\\?"/g
  let href: RegExpExecArray | null
  while ((href = jsonHref.exec(html))) pages.push(href[1])
  return { pages, assets }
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
  let text = stripAdminLink(body.toString('utf8'))
  if (publish) text = toPublicOrigin(text, publish)
  return Buffer.from(text)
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
  const response = await fetch(`${base}${urlPath}`, { redirect: 'manual', signal: AbortSignal.timeout(20000) })
  const body = Buffer.from(await response.arrayBuffer())
  return { status: response.status, type: response.headers.get('content-type') || '', body }
}

async function directorySize(dir: string): Promise<number> {
  let total = 0
  const entries = await readdir(dir, { withFileTypes: true })
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) total += await directorySize(full)
    else total += (await stat(full)).size
  }
  return total
}

async function main() {
  await emptyDir(outDir)

  const queued = [...SEEDS]
  const seen = new Set<string>()
  const savedPages: string[] = []
  const skipped: string[] = []
  const assetQueue: string[] = []
  const savedAssets = new Set<string>()

  while (queued.length > 0 && seen.size < EXPORT_PAGE_CAP) {
    const urlPath = queued.shift()!
    if (seen.has(urlPath)) continue
    seen.add(urlPath)
    if (!allowedPage(urlPath)) {
      skipped.push(urlPath)
      continue
    }
    const fetched = await fetchUrl(urlPath)
    const isHtml = fetched.type.includes('text/html')
    const isText = fetched.type.includes('text/') || fetched.type.includes('xml') || fetched.type.includes('json')
    if (fetched.status !== 200) {
      skipped.push(`${urlPath} (${fetched.status})`)
      continue
    }
    await save(destFor(urlPath), forPublish(destFor(urlPath), fetched.body, fetched.type))
    savedPages.push(urlPath)
    if (!isHtml && !isText) continue
    const text = fetched.body.toString('utf8')
    const refs = localPaths(text)
    const allowed: string[] = []
    for (const page of refs.pages) {
      if (allowedPage(page)) allowed.push(page)
      else skipped.push(page)
    }
    enqueueCrawl(queued, seen, allowed)
    assetQueue.push(...refs.assets)
  }

  const assetSeen = new Set<string>()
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
      assetQueue.push(...localPaths(fetched.body.toString('utf8')).assets)
    }
  }

  const missing = await fetchUrl('/snooker')
  if (missing.status === 404) await save('404.html', forPublish('404.html', missing.body, missing.type))
  await writeFile(path.join(outDir, '_headers'), NOINDEX_HEADERS_FILE)
  if (publish) console.log(`rewrote loopback origins to ${publish}`)

  const bytes = await directorySize(outDir)
  const lines = [
    `exported ${savedPages.length} pages and ${savedAssets.size} assets`,
    `output ${outDir}`,
    `size ${(bytes / 1024).toFixed(1)} KiB`,
    'pages:',
    ...savedPages.map((urlPath) => `  ${urlPath}`),
  ]
  console.log(lines.join('\n'))
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
