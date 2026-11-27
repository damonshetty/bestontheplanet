import { mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { NOINDEX_HEADERS_FILE } from '../lib/launch/headers'

const base = (process.env.EXPORT_BASE_URL || 'http://127.0.0.1:4317').replace(/\/$/, '')
const outDir = path.resolve(process.env.EXPORT_DIR || 'static-export')

const SEEDS = ['/', '/chess', '/cricket', '/about', '/methodology', '/privacy', '/terms', '/robots.txt', '/sitemap.xml']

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

async function save(rel: string, body: Buffer) {
  const full = path.join(outDir, rel)
  await mkdir(path.dirname(full), { recursive: true })
  await writeFile(full, body)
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
  await rm(outDir, { recursive: true, force: true })
  await mkdir(outDir, { recursive: true })

  const queued = [...SEEDS]
  const seen = new Set<string>()
  const savedPages: string[] = []
  const skipped: string[] = []
  const assetQueue: string[] = []
  const savedAssets = new Set<string>()

  while (queued.length > 0 && seen.size < 400) {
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
    await save(destFor(urlPath), fetched.body)
    savedPages.push(urlPath)
    if (!isHtml && !isText) continue
    const text = fetched.body.toString('utf8')
    const refs = localPaths(text)
    for (const page of refs.pages) {
      if (!seen.has(page) && allowedPage(page)) queued.push(page)
      else if (!allowedPage(page)) skipped.push(page)
    }
    assetQueue.push(...refs.assets)
  }

  const assetSeen = new Set<string>()
  while (assetQueue.length > 0 && savedAssets.size < 800) {
    const urlPath = assetQueue.shift()!
    if (assetSeen.has(urlPath) || !urlPath.startsWith('/_next/static/')) continue
    assetSeen.add(urlPath)
    const fetched = await fetchUrl(urlPath)
    if (fetched.status !== 200) continue
    await save(urlPath.replace(/^\//, ''), fetched.body)
    savedAssets.add(urlPath)
    if (fetched.type.includes('javascript') || urlPath.endsWith('.js') || urlPath.endsWith('.css')) {
      assetQueue.push(...localPaths(fetched.body.toString('utf8')).assets)
    }
  }

  const missing = await fetchUrl('/snooker')
  if (missing.status === 404) await save('404.html', missing.body)
  await writeFile(path.join(outDir, '_headers'), NOINDEX_HEADERS_FILE)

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
