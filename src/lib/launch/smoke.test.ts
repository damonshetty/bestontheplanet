import { describe, expect, it } from 'vitest'

import baseline from '../../../e2e/lighthouse-baseline.json'
import { people } from '../../seed/catalogue'
import { modelCardPath, modelCards } from '../governance/model-cards'
import { CORE_INDEXABLE_PATHS, exportPathIsIndexable } from '../indexing'
import { pathIsIndexable } from '../indexing-policy'
import { CALIBRATION_PATH } from '../monitoring/paths'
import { RESPONSIBLE_AI_PATH } from '../governance/responsible-ai'
import { NOINDEX_HEADERS_FILE, headersForPath, noindexHeadersFile } from './headers'
import {
  ADMIN_WRITE_PATHS,
  DISABLED_SPORTS,
  FORECAST_READ_PATHS,
  HIDDEN_ROUTES,
  LAUNCH_PAGES,
  LEGAL_PAGES,
  PUBLIC_WRITE_PATHS,
  MAX_PUBLIC_HTML_BYTES,
  checkLaunch,
  htmlByteLength,
  htmlSizeLine,
  playerEntryCount,
  credentialLeakKinds,
  graphqlExposesDocs,
  launchResponseBody,
  type LaunchInput,
  type PageSnapshot,
} from './smoke'

function page(path: string, status: number, body: string, headers: Record<string, string> = {}): PageSnapshot {
  return { path, status, body, headers }
}

function html(title: string, extra = '', robots: string | null = 'noindex, nofollow'): string {
  const robotsMeta = robots ? `<meta name="robots" content="${robots}">` : ''
  const home = robots
    ? ''
    : '<meta name="description" content="Who is best on the planet right now, scored from verified results. Unofficial live form rankings."><link rel="canonical" href="https://bestontheplanet.org">'
  return `<!doctype html><html><head>${robotsMeta}${home}<title>${title}</title></head><body><h1>${title}</h1>${extra}</body></html>`
}

const HEADS: Record<string, string> = {
  '/': 'Who is best on the planet right now',
  '/chess': 'Best chess player right now',
  '/cricket': 'Best cricket player right now',
  '/about': 'About this ranking',
  '/methodology': 'How the score works',
  '/privacy': 'Privacy notice',
  '/terms': 'Terms of use',
}

function passing(mode: 'server' | 'static'): LaunchInput {
  const noindex = { 'x-robots-tag': 'noindex, nofollow' }
  const pages: PageSnapshot[] = LAUNCH_PAGES.map((path) => {
    const contact = (LEGAL_PAGES as readonly string[]).includes(path)
      ? '<p>A public contact email will appear here before the site is opened to search engines.</p>'
      : ''
    if (pathIsIndexable(path, {})) return page(path, 200, html(HEADS[path], contact, null), {})
    return page(path, 200, html(HEADS[path], contact), noindex)
  })
  pages.push(page('/methodology/chess-form-v0-2-0-draft', 200, html('Chess Form 0.2.0-draft', '', null), {}))
  pages.push(page('/cricket/demo-batter-a', 200, html('Demo Batter A'), noindex))
  for (const path of [...DISABLED_SPORTS, ...HIDDEN_ROUTES]) {
    const body =
      path === '/predictions' || path === '/predictions/cricket' || path === '/predictions/chess'
        ? html('Forecasts and track record')
        : 'missing'
    pages.push(page(path, 404, body, noindex))
  }
  pages.push(page('/compare', 200, html('Compare players'), noindex))
  const player = String.raw`\"kind\":\"player\"`
  for (const path of ['/about', '/compare']) pages.find((entry) => entry.path === path)!.body += player
  pages.push(page('/robots.txt', 200, 'User-agent: *\nAllow: /\n\nSitemap: https://bestontheplanet.org/sitemap.xml\n'))
  const sitemapLocs = ['', '/methodology', '/methodology/forecasting', '/methodology/backtests', '/about']
    .map((path) => `<url><loc>https://bestontheplanet.org${path}</loc></url>`)
    .join('')
  pages.push(
    page(
      '/sitemap.xml',
      200,
      `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${sitemapLocs}</urlset>`,
    ),
  )
  const input: LaunchInput = {
    mode,
    pages,
    indexing: 'allowlist',
    samplePaths: ['/predictions', '/cricket/demo-batter-a', '/chess'],
  }
  if (mode === 'static') {
    input.headersFile = NOINDEX_HEADERS_FILE
    pages.push(page('/admin', 404, 'missing'), page('/api', 404, 'missing'), page('/api/people', 404, 'missing'))
  } else {
    input.writes = [...PUBLIC_WRITE_PATHS, ...ADMIN_WRITE_PATHS].map((path) => page(path, path.startsWith('/api/') ? 401 : 403, ''))
    input.forecastReads = FORECAST_READ_PATHS.map((path) => page(path, 403, ''))
    input.graphql = page('/api/graphql', 200, JSON.stringify({ data: null, errors: [{ message: 'denied' }] }))
  }
  return input
}

describe('launch smoke', () => {
  it('accepts a v1 server snapshot', () => {
    expect(checkLaunch(passing('server')).ok).toBe(true)
  })

  it('fails a static snapshot that still links to admin', () => {
    const input = passing('static')
    const home = input.pages.find((entry) => entry.path === '/')!
    home.body += '<a href="/admin">Admin</a>'
    expect(checkLaunch(input).issues.some((item) => item.message.includes('/admin'))).toBe(true)
  })

  it('fails a production export that still points at the render machine', () => {
    const input = passing('static')
    input.forbidLocalUrls = true
    const home = input.pages.find((entry) => entry.path === '/')!
    home.body += '<link rel="canonical" href="http://127.0.0.1:4317/">'
    expect(checkLaunch(input).issues.some((item) => item.message.includes('127.0.0.1'))).toBe(true)
  })

  it('accepts a static snapshot that keeps noindex in _headers', () => {
    const input = passing('static')
    for (const page of input.pages) delete page.headers['x-robots-tag']
    expect(checkLaunch(input).ok).toBe(true)
  })

  it('ignores the not-found copy that Next embeds in the flight payload', () => {
    const input = passing('server')
    const home = input.pages.find((entry) => entry.path === '/')!
    home.body += '"notFound":[["$","h1",null,{"children":"That page is not here"}]]'
    expect(checkLaunch(input).ok).toBe(true)
  })

  it('sees a robots meta that was streamed past the first 1.5MB', () => {
    const input = passing('static')
    const cricket = input.pages.find((entry) => entry.path === '/cricket')!
    cricket.body = cricket.body.replace(/<meta name="robots"[^>]*>/, '')
    cricket.body += 'x'.repeat(1_500_000)
    cricket.body += '<meta name="robots" content="noindex, nofollow"/>'
    const report = checkLaunch(input)
    expect(report.issues.filter((item) => item.path === '/cricket' && item.message.includes('robots'))).toEqual([])
  })

  it('fails an exported page whose own robots meta dropped noindex', () => {
    const input = passing('static')
    input.exportedHtml = [{ label: 'cricket/index.html', body: '<meta name="robots" content="index, follow"/>' }]
    const report = checkLaunch(input)
    expect(report.issues.some((item) => item.path === 'cricket/index.html' && item.message.includes('robots meta'))).toBe(true)
  })

  it('keeps an entire html response for the robots check and still caps other bodies', () => {
    const huge = 'm'.repeat(1_500_001)
    expect(launchResponseBody('text/html; charset=utf-8', huge)).toBe(huge)
    expect(launchResponseBody('application/javascript', huge)).toHaveLength(1_500_000)
  })

  it('fails when a public page drops noindex', () => {
    const input = passing('server')
    const cricket = input.pages.find((entry) => entry.path === '/cricket')!
    cricket.body = cricket.body.replace('noindex, nofollow', 'index, follow')
    const report = checkLaunch(input)
    expect(report.ok).toBe(false)
    expect(report.issues.some((item) => item.path === '/cricket' && item.message.includes('robots meta'))).toBe(true)
  })

  it('accepts the homepage canonical Next emits without a trailing slash', () => {
    const input = passing('server')
    const home = input.pages.find((entry) => entry.path === '/')!
    home.body = home.body.replace('https://bestontheplanet.org/', 'https://bestontheplanet.org')
    expect(checkLaunch(input).ok).toBe(true)
  })

  it('fails when the homepage is marked noindex', () => {
    const input = passing('server')
    const home = input.pages.find((entry) => entry.path === '/')!
    home.body = home.body.replace('<title>', '<meta name="robots" content="noindex, nofollow"><title>')
    home.headers['x-robots-tag'] = 'noindex, nofollow'
    const report = checkLaunch(input)
    expect(report.ok).toBe(false)
    expect(report.issues.some((item) => item.path === '/' && item.message.includes('noindex'))).toBe(true)
  })

  it('accepts a kill-switch snapshot that noindexes the homepage', () => {
    const input = passing('server')
    input.indexing = 'force-all'
    for (const entry of input.pages) {
      if (!entry.body.includes('<html>')) continue
      if (!entry.body.includes('noindex')) {
        entry.body = entry.body.replace('<title>', '<meta name="robots" content="noindex, nofollow"><title>')
      }
      entry.headers['x-robots-tag'] = 'noindex, nofollow'
    }
    input.pages.find((entry) => entry.path === '/robots.txt')!.body = 'User-agent: *\nDisallow: /\n'
    input.pages.find((entry) => entry.path === '/sitemap.xml')!.body =
      '<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>'
    expect(checkLaunch(input).ok).toBe(true)
  })

  it('fails when demo copy is still on a ranking page', () => {
    const input = passing('server')
    const chess = input.pages.find((entry) => entry.path === '/chess')!
    chess.body += '<p>Demo Player A</p>'
    expect(checkLaunch(input).issues.some((item) => item.message.includes('Demo Player'))).toBe(true)
  })

  it('fails the export check for every seed demonstration name, including chess', () => {
    for (const person of people) {
      const input = passing('static')
      const chess = input.pages.find((entry) => entry.path === '/chess')!
      chess.body += `<p>${person.name}</p>`
      const report = checkLaunch(input)
      expect(report.ok, person.name).toBe(false)
      expect(report.issues.some((item) => item.message.includes('demo marker')), person.name).toBe(true)
    }
  })

  it('fails when a disabled sport is served', () => {
    const input = passing('server')
    const snooker = input.pages.find((entry) => entry.path === '/snooker')!
    snooker.status = 200
    expect(checkLaunch(input).issues.some((item) => item.path === '/snooker')).toBe(true)
  })

  it('fails when forecasts are readable', () => {
    const input = passing('server')
    const predictions = input.pages.find((entry) => entry.path === '/predictions')!
    predictions.status = 200
    const api = input.forecastReads!.find((entry) => entry.path === '/api/predictions')!
    api.status = 200
    const report = checkLaunch(input)
    expect(report.issues.some((item) => item.path === '/predictions')).toBe(true)
    expect(report.issues.some((item) => item.path === '/api/predictions')).toBe(true)
  })

  it('fails when an anonymous write succeeds', () => {
    const input = passing('server')
    input.writes!.find((entry) => entry.path === '/api/people')!.status = 201
    expect(checkLaunch(input).issues.some((item) => item.path === '/api/people')).toBe(true)
  })

  it('fails when a placeholder operator value is printed', () => {
    const input = passing('server')
    const privacy = input.pages.find((entry) => entry.path === '/privacy')!
    privacy.body += '<p>placeholder@example.com</p>'
    expect(checkLaunch(input).issues.some((item) => item.path === '/privacy')).toBe(true)
  })

  it('accepts a real mailto once the placeholder sentence is gone', () => {
    const input = passing('server')
    const about = input.pages.find((entry) => entry.path === '/about')!
    about.body = about.body.replace(/A public contact email will appear here[^<]*/, '')
    about.body += '<a href="mailto:ada@example.org">ada@example.org</a>'
    expect(checkLaunch(input).ok).toBe(true)
  })

  it('fails when reviewer names are rendered', () => {
    const input = passing('server')
    const method = input.pages.find((entry) => entry.path.startsWith('/methodology/'))!
    method.body += '<h2>Config reviewed by</h2>'
    expect(checkLaunch(input).issues.some((item) => item.message.includes('reviewer'))).toBe(true)
  })

  it('fails when a configured secret is in a script', () => {
    const input = passing('server')
    input.forbidden = ['placeholder-payload-secret-not-for-production']
    input.scanned = [{ label: '/_next/static/chunks/app.js', body: 'const s="placeholder-payload-secret-not-for-production"' }]
    const report = checkLaunch(input)
    expect(report.ok).toBe(false)
    expect(report.issues[0]?.message).toBe('forbidden string 1 found')
    expect(report.issues[0]?.message.includes('placeholder-payload')).toBe(false)
  })

  it('flags a database url in a bundle without being given the secret', () => {
    expect(credentialLeakKinds('ok')).toEqual([])
    expect(credentialLeakKinds('postgres://bestontheplanet:bestontheplanet@127.0.0.1:5432/bestontheplanet')).toEqual(['postgres-url'])
  })

  it('treats graphql errors as not exposing docs', () => {
    expect(graphqlExposesDocs('{"errors":[{"message":"nope"}]}')).toBe(false)
    expect(graphqlExposesDocs('{"data":{"Predictions":{"docs":[{"id":1}]}}}')).toBe(true)
  })
})

describe('page weight', () => {
  it('keeps the html cap on the measured cricket document', () => {
    expect(baseline.htmlBytesUncompressed['/cricket']).toBe(423111)
    expect(baseline.htmlBytesUncompressed['/compare']).toBe(289382)
    expect(baseline.htmlBytesUncompressed['/cricket']).toBeLessThan(MAX_PUBLIC_HTML_BYTES)
    expect(baseline.htmlBytesUncompressed['/compare']).toBeLessThan(MAX_PUBLIC_HTML_BYTES)
    expect(MAX_PUBLIC_HTML_BYTES).toBe(baseline.budgets.launchHtmlMax)
    expect(baseline.budgets.totalByteWeightMax).toBe(476946)
    expect(baseline.budgets.performanceMin).toBe(0.9)
    expect(MAX_PUBLIC_HTML_BYTES).toBe(Math.ceil(423046 * 1.25))
    expect(baseline.budgets.numberOfRuns).toBe(3)
    expect(baseline.budgets.aggregationMethod).toBe('median')
  })

  it('counts utf-8 bytes, so an accented name is larger than its string length', () => {
    expect(htmlByteLength('é')).toBe(2)
    expect('é'.length).toBe(1)
    const input = passing('static')
    const cricket = input.pages.find((entry) => entry.path === '/cricket')!
    const room = MAX_PUBLIC_HTML_BYTES - htmlByteLength(cricket.body)
    cricket.body += 'é'.repeat(Math.floor(room / 2) + 1)
    expect(cricket.body.length).toBeLessThan(MAX_PUBLIC_HTML_BYTES)
    expect(checkLaunch(input).issues.some((item) => item.path === '/cricket' && item.message.includes('byte budget'))).toBe(true)
  })

  it('fails a sized page that is not 200, including a large error body', () => {
    const input = passing('static')
    const compare = input.pages.find((entry) => entry.path === '/compare')!
    compare.status = 500
    compare.body = 'x'.repeat(700_000)
    const report = checkLaunch(input)
    expect(report.issues.some((item) => item.path === '/compare' && item.message.includes('expected 200'))).toBe(true)
    expect(report.issues.some((item) => item.path === '/compare' && item.message.includes('byte budget'))).toBe(true)

    const cricket = input.pages.find((entry) => entry.path === '/cricket')!
    cricket.status = 500
    cricket.body += 'x'.repeat(MAX_PUBLIC_HTML_BYTES)
    const again = checkLaunch(input)
    expect(again.issues.some((item) => item.path === '/cricket' && item.message.includes('byte budget'))).toBe(true)
  })

  it('fails when /compare carries more player entries than /about', () => {
    const input = passing('server')
    const token = String.raw`\"kind\":\"player\"`
    const about = input.pages.find((entry) => entry.path === '/about')!
    const compare = input.pages.find((entry) => entry.path === '/compare')!
    about.body += token
    compare.body += token + token
    expect(playerEntryCount(compare.body)).toBe(playerEntryCount(about.body) + 1)
    expect(checkLaunch(input).issues.some((item) => item.path === '/compare' && item.message.includes('above zero'))).toBe(true)
  })

  it('fails when a page has no player entries', () => {
    const input = passing('server')
    const about = input.pages.find((entry) => entry.path === '/about')!
    const compare = input.pages.find((entry) => entry.path === '/compare')!
    about.body = html('About this ranking')
    compare.body = html('Compare players')
    expect(checkLaunch(input).issues.some((item) => item.message.includes('above zero'))).toBe(true)
  })

  it('prints a page size as a share of the cap', () => {
    expect(htmlSizeLine('/compare', 200, 'x'.repeat(264404))).toBe('/compare status 200, 264404 bytes, 50.0% of 528808')
  })

  it('fails /compare when its html is over the same byte cap', () => {
    const input = passing('static')
    input.pages.push(page('/compare', 200, html('Compare players') + 'x'.repeat(MAX_PUBLIC_HTML_BYTES)))
    expect(checkLaunch(input).issues.some((item) => item.path === '/compare' && item.message.includes('byte budget'))).toBe(true)
  })

  it('fails a launch page over the html budget', () => {
    const input = passing('static')
    const cricket = input.pages.find((entry) => entry.path === '/cricket')!
    cricket.body += 'x'.repeat(MAX_PUBLIC_HTML_BYTES)
    const report = checkLaunch(input)
    expect(report.issues.some((item) => item.path === '/cricket' && item.message.includes('byte budget'))).toBe(true)
  })

  it('requires a fetched continuation page to stay under the same budget', () => {
    const input = passing('static')
    const cricket = input.pages.find((entry) => entry.path === '/cricket')!
    cricket.body += '<a href="/cricket/places/2">Next</a>'
    expect(checkLaunch(input).issues.some((item) => item.path === '/cricket/places/2')).toBe(true)

    input.pages.push(page('/cricket/places/2', 200, html('Cricket places 41 to 80'), { 'x-robots-tag': 'noindex, nofollow' }))
    expect(checkLaunch(input).ok).toBe(true)

    const places = input.pages.find((entry) => entry.path === '/cricket/places/2')!
    places.body += 'x'.repeat(MAX_PUBLIC_HTML_BYTES)
    expect(checkLaunch(input).issues.some((item) => item.path === '/cricket/places/2' && item.message.includes('byte budget'))).toBe(true)

    places.status = 500
    const failed = checkLaunch(input)
    expect(failed.issues.some((item) => item.path === '/cricket/places/2' && item.message.includes('expected 200'))).toBe(true)
    expect(failed.issues.some((item) => item.path === '/cricket/places/2' && item.message.includes('byte budget'))).toBe(true)
  })
})

describe('player link sample', () => {
  it('reads a cricket player href and skips places', async () => {
    const { firstPlayerPath } = await import('./smoke')
    const html =
      '<a href="/cricket/places/2">Next</a><a href="/cricket/demo-batter-a">Batter</a><a href="/chess/demo-chess-player-a">Chess</a>'
    expect(firstPlayerPath(html, 'cricket')).toBe('/cricket/demo-batter-a')
    expect(firstPlayerPath(html, 'chess')).toBe('/chess/demo-chess-player-a')
  })
})

describe('headers file', () => {
  it('drops X-Robots-Tag for the default allowlist and keeps it everywhere else', () => {
    for (const path of ['/', '/index.html', '/about', '/about/index.html', '/methodology', '/methodology/forecasting', '/methodology/backtests', '/methodology/chess-form-v0-2-0-draft']) {
      expect(headersForPath(NOINDEX_HEADERS_FILE, path)['x-robots-tag'], path).toBeUndefined()
    }
    for (const path of ['/chess', '/cricket', '/cricket/demo-batter-a', '/predictions', '/predictions/cricket', '/predictions/chess', '/predictions/model-card', '/methodology/calibration', '/privacy', '/terms', '/search', '/sports']) {
      expect(headersForPath(NOINDEX_HEADERS_FILE, path)['x-robots-tag'], path).toMatch(/noindex/)
    }
  })

  it('drops the header for an allowlisted section and keeps it everywhere else', () => {
    const file = noindexHeadersFile({ INDEXABLE_PATHS: '/,/cricket,/chess' })
    expect(headersForPath(file, '/')['x-robots-tag']).toBeUndefined()
    expect(headersForPath(file, '/cricket')['x-robots-tag']).toBeUndefined()
    expect(headersForPath(file, '/cricket/someone')['x-robots-tag']).toBeUndefined()
    expect(headersForPath(file, '/chess/demo-chess-player-a')['x-robots-tag']).toBeUndefined()
    expect(headersForPath(file, '/predictions')['x-robots-tag']).toMatch(/noindex/)
  })

  it('sends X-Robots-Tag for the homepage when the kill switch is on', () => {
    const file = noindexHeadersFile({ SITE_NOINDEX: 'all' })
    expect(headersForPath(file, '/')['x-robots-tag']).toMatch(/noindex/)
    expect(headersForPath(file, '/chess')['x-robots-tag']).toMatch(/noindex/)
    expect(noindexHeadersFile({ SITE_NOINDEX: 'true' })).toBe(file)
  })
})

describe('checkExportFile', () => {
  it('flags a missing robots meta, a loopback URL and a configured secret in one file', async () => {
    const { checkExportFile } = await import('./smoke')
    const issues = checkExportFile(
      { label: 'a/index.html', body: '<html><a href="http://127.0.0.1:4317/x">x</a> topsecretvalue</html>', html: true },
      { forbidden: ['topsecretvalue'], forbidLocalUrls: true },
    )
    const messages = issues.map((entry) => entry.message).join('\n')
    expect(messages).toMatch(/forbidden string 1 found/)
    expect(messages).toMatch(/local URL remains/)
    expect(messages).toMatch(/missing robots meta noindex/)
  })

  it('flags the demonstration ledger in an exported page', async () => {
    const { checkExportFile } = await import('./smoke')
    const issues = checkExportFile(
      {
        label: 'cricket/index.html',
        body: '<html><meta name="robots" content="noindex"><a href="https://example.com/demo">Demonstration ledger</a> · Fictional. Not a real source. · demonstration source</html>',
        html: true,
      },
      {},
    )
    const messages = issues.map((entry) => entry.message)
    expect(messages).toContain('fictional source still visible: Demonstration ledger')
    expect(messages).toContain('fictional source still visible: example.com/demo')
  })

  it('accepts a ranking page that lists only the real sources', async () => {
    const { checkExportFile } = await import('./smoke')
    const issues = checkExportFile(
      {
        label: 'chess/index.html',
        body: '<html><meta name="robots" content="noindex"><ul><li><a href="https://cricsheet.org/">Cricsheet</a> · Open Data Commons Attribution License (ODC-By)</li><li><a href="https://www.wikidata.org/">Wikidata</a> · CC0</li></ul><p>For demonstration only, not betting advice. 18+ if you gamble</p></html>',
        html: true,
      },
      {},
    )
    expect(issues.filter((entry) => entry.message.startsWith('fictional source'))).toEqual([])
  })
})

describe('smoke indexability', () => {
  const env = { SITE_NOINDEX: 'allowlist' }

  it('keeps the editorial allowlist and does not treat every methodology URL as indexable', () => {
    expect([...CORE_INDEXABLE_PATHS]).toEqual([
      '/',
      '/methodology',
      '/methodology/forecasting',
      '/methodology/backtests',
      '/about',
      '/privacy',
      '/terms',
    ])
    for (const path of ['/', '/methodology', '/methodology/forecasting', '/methodology/backtests', '/about']) {
      expect(exportPathIsIndexable(path, env), path).toBe(true)
    }
    expect(exportPathIsIndexable('/methodology/cricket-form-v0-2-0-draft', env)).toBe(true)
    expect(exportPathIsIndexable('/methodology/chess-form-v0-2-0-draft', env)).toBe(true)
    for (const path of ['/privacy', '/terms', '/chess', '/cricket', CALIBRATION_PATH, RESPONSIBLE_AI_PATH, '/methodology/model-cards']) {
      expect(exportPathIsIndexable(path, env), path).toBe(false)
    }
    for (const card of modelCards()) {
      expect(exportPathIsIndexable(modelCardPath(card.slug), env), card.slug).toBe(false)
    }
    expect(exportPathIsIndexable('/methodology/snooker-form-v0-2-0-draft', env)).toBe(false)
    expect(exportPathIsIndexable('/methodology/darts-form-v0-2-0-draft', env)).toBe(false)
    expect(exportPathIsIndexable('/methodology/formula-1-form-v0-2-0-draft', env)).toBe(false)
    expect(exportPathIsIndexable('/', { SITE_NOINDEX: 'all' })).toBe(false)
    expect(exportPathIsIndexable('/methodology/forecasting', { SITE_NOINDEX: 'allowlist', INDEXABLE_PATHS: '/,/about' })).toBe(false)
  })

  it('fails indexable exports that are noindex, and noindex exports that dropped the meta', async () => {
    const { checkExportFile } = await import('./smoke')
    const messages = (label: string, body: string) =>
      checkExportFile({ label, body, html: true }, { indexing: 'allowlist' }).map((entry) => entry.message)

    expect(messages('index.html', '<html><meta name="robots" content="noindex"></html>')).toContain(
      'homepage robots meta is noindex',
    )
    expect(messages('methodology/forecasting/index.html', '<html><meta name="robots" content="noindex"></html>')).toContain(
      'indexable page robots meta is noindex',
    )
    expect(messages('methodology/forecasting/index.html', '<html><title>How forecasts are made</title></html>')).toEqual([])
    expect(messages('methodology/chess-form-v0-2-0-draft/index.html', '<html></html>')).toEqual([])

    expect(messages('privacy/index.html', '<html><meta name="robots" content="noindex, nofollow"></html>')).toEqual([])
    expect(messages('privacy/index.html', '<html></html>')).toContain('missing robots meta noindex')
    expect(messages('terms/index.html', '<html></html>')).toContain('missing robots meta noindex')

    expect(messages('methodology/model-cards/index.html', '<html><meta name="robots" content="noindex, nofollow"></html>')).toEqual([])
    expect(messages('methodology/model-cards/index.html', '<html></html>')).toContain('missing robots meta noindex')
    for (const card of modelCards()) {
      const label = `methodology/model-cards/${card.slug}/index.html`
      expect(messages(label, '<html><meta name="robots" content="noindex, nofollow"></html>'), label).toEqual([])
      expect(messages(label, '<html></html>'), label).toContain('missing robots meta noindex')
    }
    expect(messages('methodology/responsible-ai/index.html', '<html><meta name="robots" content="noindex"></html>')).toEqual([])
    expect(messages('methodology/responsible-ai/index.html', '<html></html>')).toContain('missing robots meta noindex')
    expect(messages('methodology/calibration/index.html', '<html><meta name="robots" content="noindex, nofollow"></html>')).toEqual([])
    expect(messages('methodology/calibration/index.html', '<html></html>')).toContain('missing robots meta noindex')
  })

  it('requires the static headers file to noindex calibration', () => {
    const input = passing('static')
    input.headersFile = (input.headersFile ?? '').replace('/methodology/calibration\n  X-Robots-Tag: noindex, nofollow\n', '')
    const report = checkLaunch(input)
    expect(report.issues.some((item) => item.message.includes('/methodology/calibration'))).toBe(true)
  })
})

describe('forecast page copy', async () => {
  const { forecastCopyIssues } = await import('./smoke')
  const { BEGAMBLEAWARE_URL, FORECAST_DISCLAIMER } = await import('../forecasts/public')
  const good = `<main><p><strong>${FORECAST_DISCLAIMER}</strong> <a href="${BEGAMBLEAWARE_URL}">BeGambleAware</a></p><p>Model probability 55%.</p></main>`

  it('passes a page with the disclaimer and the link', () => {
    expect(forecastCopyIssues(good)).toEqual([])
  })

  it('flags a missing disclaimer, a missing link and betting words', () => {
    expect(forecastCopyIssues('<p>Model probability 55%.</p>')).toEqual([
      'forecast disclaimer is missing',
      'BeGambleAware link is missing',
    ])
    expect(forecastCopyIssues(good.replace('Model probability', 'Best odds and tips'))).toEqual([
      'betting language on a forecast page: odds',
    ])
  })
})
