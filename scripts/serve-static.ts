import { createServer } from 'node:http'
import { readFileSync, statSync } from 'node:fs'
import path from 'node:path'

import { headersForPath } from '../src/lib/launch/headers'

const root = path.resolve(process.argv[2] || 'static-export')
const port = Number(process.argv[3] || process.env.PORT || 4321)
const headersFile = readFileSync(path.join(root, '_headers'), 'utf8')

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.ico': 'image/x-icon',
}

function resolveFile(urlPath: string): string | null {
  const decoded = decodeURIComponent(urlPath.split('?')[0] || '/')
  if (decoded.includes('\0') || decoded.includes('..')) return null
  const rel = decoded.replace(/^\/+/, '')
  const candidates = rel ? [rel] : ['index.html']
  if (rel && !path.extname(rel)) {
    candidates.push(path.join(rel, 'index.html'))
    candidates.push(`${rel}.html`)
  }
  const rootResolved = path.resolve(root)
  for (const candidate of candidates) {
    const full = path.resolve(root, candidate)
    if (!full.startsWith(rootResolved + path.sep) && full !== rootResolved) continue
    try {
      if (statSync(full).isFile()) return full
    } catch {
      // try the next candidate
    }
  }
  return null
}

const server = createServer((req, res) => {
  const urlPath = new URL(req.url || '/', 'http://127.0.0.1').pathname
  const file = resolveFile(urlPath)
  const headers = headersForPath(headersFile, urlPath)
  if (!file) {
    const missing = resolveFile('/404.html')
    res.writeHead(404, {
      'content-type': 'text/html; charset=utf-8',
      ...headers,
    })
    res.end(missing ? readFileSync(missing) : 'Not found')
    return
  }
  const type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream'
  res.writeHead(200, { 'content-type': type, ...headers })
  res.end(readFileSync(file))
})

server.listen(port, '127.0.0.1', () => {
  console.log(`static files from ${root} on http://127.0.0.1:${port}`)
})
