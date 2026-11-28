/** How many ranked, provisional or inactive rows one HTML page carries. */
export const RANK_PAGE_SIZE = 40

export type ListKind = 'ranked' | 'provisional' | 'inactive'

export type RankWindow = {
  page: number
  pages: number
  pageSize: number
  start: number
  end: number
  total: number
  fromPlace: number
  toPlace: number
}

export function rankPageCount(total: number, pageSize = RANK_PAGE_SIZE): number {
  if (!Number.isInteger(total) || total <= 0) return 1
  return Math.ceil(total / pageSize)
}

/** A real page of the list, or null when the number is out of range. */
export function rankWindow(total: number, page: number, pageSize = RANK_PAGE_SIZE): RankWindow | null {
  if (!Number.isInteger(total) || total < 0) return null
  if (!Number.isInteger(page) || page < 1) return null
  if (!Number.isInteger(pageSize) || pageSize < 1) return null
  const pages = rankPageCount(total, pageSize)
  if (page > pages) return null
  const start = (page - 1) * pageSize
  const end = Math.min(total, start + pageSize)
  return {
    page,
    pages,
    pageSize,
    start,
    end,
    total,
    fromPlace: total === 0 ? 0 : start + 1,
    toPlace: end,
  }
}

/** Page 1 of the ranked list stays on the sport URL. Later pages and the side lists have their own paths. */
export function rankPageHref(slug: string, kind: ListKind, page: number): string {
  if (kind === 'ranked') return page <= 1 ? `/${slug}` : `/${slug}/places/${page}`
  return page <= 1 ? `/${slug}/lists/${kind}` : `/${slug}/lists/${kind}/${page}`
}

export function parseRankPage(raw: string): number | null {
  if (!/^[1-9]\d{0,4}$/.test(raw)) return null
  return Number(raw)
}

/** Paths the crawler should save before it fills up on person pages. */
export function isRankingContinuation(urlPath: string): boolean {
  return (
    /^\/[a-z0-9-]+\/places\/[1-9]\d*$/.test(urlPath) ||
    /^\/[a-z0-9-]+\/lists\/(?:provisional|inactive)(?:\/[1-9]\d*)?$/.test(urlPath)
  )
}

const CONTINUATION_HREF =
  /href=["'](\/[a-z0-9-]+\/(?:places\/[1-9]\d*|lists\/(?:provisional|inactive)(?:\/[1-9]\d*)?))["']/gi

export function continuationPaths(html: string): string[] {
  const found: string[] = []
  for (const match of html.matchAll(CONTINUATION_HREF)) found.push(match[1])
  return [...new Set(found)]
}
