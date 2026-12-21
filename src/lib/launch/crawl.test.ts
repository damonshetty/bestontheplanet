import { describe, expect, it } from 'vitest'

import { CrawlQueue, crawlTier, deadLinks, LinkIndex, documentLinks, EXPORT_PAGE_CAP, FEATURE_SEEDS, linkTarget, PAGES_MAX_FILES, personRoute } from './crawl'

describe('export crawl queue', () => {
  it('saves feature pages, then ranking continuations, then people, then their sub-pages and data', () => {
    const queue = new CrawlQueue()
    queue.add(['/cricket/joe-root/form', '/compare-data/cricket/joe-root.json', '/cricket/joe-root', '/cricket/places/2', '/sports', '/quizzes/hard'])
    const order: string[] = []
    for (let next = queue.next(); next; next = queue.next()) order.push(next)
    expect(order).toEqual(['/quizzes/hard', '/cricket/places/2', '/sports', '/cricket/joe-root', '/cricket/joe-root/form', '/compare-data/cricket/joe-root.json'])
  })

  it('does not queue a page twice', () => {
    const queue = new CrawlQueue(['/chess'])
    queue.add(['/chess', '/about', '/about'])
    expect(queue.size).toBe(2)
  })

  it('seeds every feature page that used to fall past the cap', () => {
    for (const path of ['/quizzes/easy', '/quizzes/medium', '/quizzes/hard', '/games', '/games/higher-or-lower', '/games/order-five', '/games/whos-number-one', '/games/picks', '/form-vs-official', '/scorecard', '/architecture']) {
      expect(FEATURE_SEEDS).toContain(path)
      expect(crawlTier(path)).toBe(0)
    }
    expect(crawlTier('/methodology/cricket-form-v0-2-0-draft')).toBe(0)
    expect(FEATURE_SEEDS).toContain('/predictions/cricket')
    expect(FEATURE_SEEDS).toContain('/predictions/chess')
    expect(crawlTier('/predictions/cricket')).toBe(0)
    expect(crawlTier('/predictions/chess')).toBe(0)
  })

  it('keeps the cap bounded and inside the Cloudflare Pages file limit', () => {
    expect(EXPORT_PAGE_CAP).toBeGreaterThanOrEqual(5000)
    expect(EXPORT_PAGE_CAP).toBeLessThan(PAGES_MAX_FILES)
  })
})

describe('export link check', () => {
  it('reads hrefs, sitemap locations and palette links, and drops queries and fragments', () => {
    const html = '<a href="/chess?x=1#top">x</a><a href="https://bestontheplanet.org/cricket/">c</a><a href="https://example.org/">e</a>' +
      '<loc>https://bestontheplanet.org/about</loc>{\\"href\\":\\"/quizzes\\"}<a href="//cdn.example/x">'
    expect(documentLinks(html, 'https://bestontheplanet.org').sort()).toEqual(['/about', '/chess', '/cricket', '/quizzes'])
  })

  it('normalises a trailing slash but keeps the root', () => {
    expect(linkTarget('/')).toBe('/')
    expect(linkTarget('/games/')).toBe('/games')
    expect(linkTarget('mailto:x@example.org')).toBeNull()
  })

  it('lists every link that has no file, with the pages that link to it', () => {
    const pages = new Map([
      ['/', ['/chess', '/snooker']],
      ['/risers-and-fallers', ['/snooker', '/darts']],
    ])
    const have = new Set(['/chess'])
    expect(deadLinks(pages, (target) => have.has(target))).toEqual([
      { target: '/darts', from: ['/risers-and-fallers'] },
      { target: '/snooker', from: ['/', '/risers-and-fallers'] },
    ])
  })

  it('knows a person page only for an enabled sport', () => {
    expect(personRoute('/cricket/joe-root', ['chess', 'cricket'])).toEqual({ category: 'cricket', person: 'joe-root' })
    expect(personRoute('/snooker/someone', ['chess', 'cricket'])).toBeNull()
    expect(personRoute('/cricket/places', ['cricket'])).toBeNull()
    expect(personRoute('/cricket/joe-root/form', ['cricket'])).toBeNull()
  })

  it('indexes links by target and keeps only a few sources each', () => {
    const index = new LinkIndex()
    for (const from of ['/a', '/b', '/c', '/d']) index.add(from, ['/snooker', '/chess'])
    expect(index.total).toBe(8)
    expect(index.pages).toBe(4)
    expect(index.dead((target) => target === '/chess')).toEqual([{ target: '/snooker', from: ['/a', '/b', '/c'] }])
  })
})
