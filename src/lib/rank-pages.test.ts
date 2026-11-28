import { describe, expect, it } from 'vitest'

import {
  RANK_PAGE_SIZE,
  continuationPaths,
  isRankingContinuation,
  parseRankPage,
  rankPageCount,
  rankPageHref,
  rankWindow,
} from './rank-pages'

describe('rank pages', () => {
  it('keeps a short board on one page', () => {
    expect(rankPageCount(4)).toBe(1)
    const window = rankWindow(4, 1)
    expect(window).toMatchObject({ page: 1, pages: 1, start: 0, end: 4, fromPlace: 1, toPlace: 4 })
    expect(rankPageHref('cricket', 'ranked', 1)).toBe('/cricket')
    expect(rankWindow(4, 2)).toBeNull()
  })

  it('splits a cricket-sized board so every page stays within the page size', () => {
    const total = 1139
    expect(rankPageCount(total)).toBe(29)
    expect(rankPageHref('cricket', 'ranked', 1)).toBe('/cricket')
    expect(rankPageHref('cricket', 'ranked', 2)).toBe('/cricket/places/2')
    expect(rankPageHref('cricket', 'ranked', 29)).toBe('/cricket/places/29')
    for (let page = 1; page <= 29; page += 1) {
      const window = rankWindow(total, page)
      expect(window).not.toBeNull()
      expect(window!.end - window!.start).toBeLessThanOrEqual(RANK_PAGE_SIZE)
      expect(window!.end - window!.start).toBeGreaterThan(0)
    }
    const last = rankWindow(total, 29)!
    expect(last.fromPlace).toBe(1121)
    expect(last.toPlace).toBe(1139)
    expect(rankWindow(total, 30)).toBeNull()
  })

  it('gives provisional and inactive lists their own paths', () => {
    expect(rankPageHref('cricket', 'provisional', 1)).toBe('/cricket/lists/provisional')
    expect(rankPageHref('cricket', 'inactive', 3)).toBe('/cricket/lists/inactive/3')
  })

  it('rejects page numbers that are not plain positive integers', () => {
    expect(parseRankPage('2')).toBe(2)
    expect(parseRankPage('01')).toBeNull()
    expect(parseRankPage('0')).toBeNull()
    expect(parseRankPage('2a')).toBeNull()
    expect(parseRankPage('-1')).toBeNull()
  })

  it('recognises continuation URLs and the links a page emits', () => {
    expect(isRankingContinuation('/cricket/places/2')).toBe(true)
    expect(isRankingContinuation('/cricket/lists/provisional')).toBe(true)
    expect(isRankingContinuation('/cricket/lists/inactive/4')).toBe(true)
    expect(isRankingContinuation('/cricket')).toBe(false)
    expect(isRankingContinuation('/cricket/joe-root')).toBe(false)
    const html =
      '<a href="/cricket/places/2">2</a><a href="/cricket/places/2">again</a><a href="/cricket/lists/provisional">Open</a>'
    expect(continuationPaths(html)).toEqual(['/cricket/places/2', '/cricket/lists/provisional'])
  })
})
