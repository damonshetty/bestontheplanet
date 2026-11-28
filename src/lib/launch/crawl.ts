import { isRankingContinuation } from '../rank-pages'

/**
 * The public crawler stops after this many routes. Place pages are queued
 * ahead of person pages. The old cap was 400. The 28 Nov 2026 licensed
 * recompute needs 28 extra cricket place pages, 22 provisional pages and 2
 * chess provisional pages (52 routes). 480 keeps those and the person pages
 * that previously fit.
 */
export const EXPORT_PAGE_CAP = 480

export function enqueueCrawl(queue: string[], seen: Set<string>, pages: string[]): void {
  const ahead: string[] = []
  const rest: string[] = []
  const queued = new Set(queue)
  for (const page of pages) {
    if (seen.has(page) || queued.has(page)) continue
    queued.add(page)
    if (isRankingContinuation(page)) ahead.push(page)
    else rest.push(page)
  }
  if (ahead.length > 0) queue.unshift(...ahead)
  queue.push(...rest)
}
