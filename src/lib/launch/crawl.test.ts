import { describe, expect, it } from 'vitest'

import { EXPORT_PAGE_CAP, enqueueCrawl } from './crawl'

describe('export crawl queue', () => {
  it('puts ranking continuation pages ahead of person pages', () => {
    const queue = ['/cricket']
    const seen = new Set<string>()
    enqueueCrawl(queue, seen, ['/cricket/joe-root', '/cricket/places/2', '/cricket/lists/provisional', '/about'])
    expect(queue).toEqual(['/cricket/places/2', '/cricket/lists/provisional', '/cricket', '/cricket/joe-root', '/about'])
  })

  it('does not queue a page that was already saved or already waiting', () => {
    const queue = ['/cricket/places/2']
    const seen = new Set(['/about'])
    enqueueCrawl(queue, seen, ['/about', '/cricket/places/2', '/chess'])
    expect(queue).toEqual(['/cricket/places/2', '/chess'])
  })

  it('keeps room above the old 400 cap for the split ranking pages', () => {
    expect(EXPORT_PAGE_CAP).toBe(480)
  })
})
