import { isRankingContinuation } from '../rank-pages'

/**
 * Upper bound on routes the public crawler saves (HTML pages plus the small
 * JSON files the static compare and daily games read).
 *
 * History: 400, then 480. At 480 the 30 Nov 2026 snapshot saved 480 routes and
 * left 2,229 linked pages out (quizzes, games, form-vs-official, a draft method
 * and about 1,800 player pages), so those links opened the 404 page.
 *
 * Measured on 30 Nov 2026 the licensed chess and cricket data links to about
 * 3,700 pages, plus one compare JSON per player. 9,000 covers that with room
 * for the lists to grow, and stays well inside Cloudflare Pages' free limit of
 * 20,000 files. The export fails if the cap is reached before every linked
 * page is saved, so a growing list can never silently produce dead links.
 */
export const EXPORT_PAGE_CAP = 9000

/** Cloudflare Pages free plan: files per deployment and bytes per file. */
export const PAGES_MAX_FILES = 20000
export const PAGES_MAX_FILE_BYTES = 25 * 1024 * 1024

/** Pages a visitor reaches from the footer or the home page. Saved first. */
export const FEATURE_SEEDS = [
  '/',
  '/chess',
  '/cricket',
  '/about',
  '/methodology',
  '/methodology/forecasting',
  '/methodology/backtests',
  '/predictions',
  '/predictions/cricket',
  '/predictions/chess',
  '/predictions/model-card',
  '/try-it-live',
  '/forecast-data/upcoming.json',
  '/architecture',
  '/scorecard',
  '/changelog',
  '/compare',
  '/form-vs-official',
  '/quizzes',
  '/quizzes/easy',
  '/quizzes/medium',
  '/quizzes/hard',
  '/games',
  '/games/higher-or-lower',
  '/games/order-five',
  '/games/whos-number-one',
  '/games/picks',
  '/play-data/boards.json',
  '/privacy',
  '/terms',
  '/search',
  '/robots.txt',
  '/sitemap.xml',
] as const

const FEATURE_PREFIXES = ['/predictions', '/forecast-data', '/quizzes', '/games', '/form-vs-official', '/methodology', '/scorecard', '/architecture', '/compare', '/play-data']

/** Lower runs first. */
export function crawlTier(urlPath: string): number {
  if ((FEATURE_SEEDS as readonly string[]).includes(urlPath)) return 0
  if (FEATURE_PREFIXES.some((prefix) => urlPath === prefix || urlPath.startsWith(`${prefix}/`))) return 0
  if (urlPath.startsWith('/compare-data/')) return 5
  if (isRankingContinuation(urlPath)) return 1
  const parts = urlPath.split('/').filter(Boolean)
  if (parts.length <= 1) return 2
  if (parts.length === 2) return 3
  return 4
}

/** A queue that always hands out the lowest tier first, in the order pages were found. */
export class CrawlQueue {
  private tiers: string[][] = [[], [], [], [], [], []]
  private known = new Set<string>()

  constructor(seeds: readonly string[] = []) {
    this.add(seeds)
  }

  add(pages: readonly string[]): void {
    for (const page of pages) {
      if (this.known.has(page)) continue
      this.known.add(page)
      this.tiers[crawlTier(page)].push(page)
    }
  }

  next(): string | undefined {
    for (const tier of this.tiers) {
      if (tier.length > 0) return tier.shift()
    }
    return undefined
  }

  get size(): number {
    return this.tiers.reduce((total, tier) => total + tier.length, 0)
  }

  /** Everything still waiting, lowest tier first. */
  pending(): string[] {
    return this.tiers.flat()
  }
}

/** `/cricket/joe-root` for an enabled sport, or null. Used to queue that player's compare JSON. */
export function personRoute(urlPath: string, sports: readonly string[]): { category: string; person: string } | null {
  const parts = urlPath.split('/').filter(Boolean)
  if (parts.length !== 2) return null
  const [category, person] = parts
  if (!sports.includes(category)) return null
  if (person === 'places' || person === 'lists') return null
  return { category, person }
}

/**
 * A copy of a short string that does not keep the page it was cut from in
 * memory. V8 slices share the parent string, and a 300 KB page per kept link
 * ran the export out of heap on a CI runner.
 */
export function detach(value: string): string {
  return Buffer.from(value, 'utf8').toString('utf8')
}

/** Normalises an internal href to the path a static host would look up. */
export function linkTarget(raw: string, publicOrigin = ''): string | null {
  let value = raw.replace(/&amp;/g, '&').trim()
  if (publicOrigin && value.startsWith(publicOrigin)) value = value.slice(publicOrigin.length) || '/'
  if (!value.startsWith('/') || value.startsWith('//')) return null
  const path = value.split('#')[0].split('?')[0]
  if (!path) return null
  try {
    return decodeURI(path.length > 1 ? path.replace(/\/$/, '') : path)
  } catch {
    return path
  }
}

/** Every internal link in an HTML or XML document, as paths. */
export function documentLinks(text: string, publicOrigin = ''): string[] {
  const found = new Set<string>()
  const attr = /(?:href|src|action)=["']([^"']+)["']/gi
  let match: RegExpExecArray | null
  while ((match = attr.exec(text))) {
    const target = linkTarget(match[1], publicOrigin)
    if (target) found.add(target)
  }
  const loc = /<loc>([^<]+)<\/loc>/g
  while ((match = loc.exec(text))) {
    const target = linkTarget(match[1], publicOrigin)
    if (target) found.add(target)
  }
  // The command palette keeps its links in the flight payload, with escaped quotes.
  const jsonHref = /\\?"href\\?":\\?"(\/[^"\\]*)\\?"/g
  while ((match = jsonHref.exec(text))) {
    const target = linkTarget(match[1], publicOrigin)
    if (target) found.add(target)
  }
  return [...found].map(detach)
}

export type LinkProblem = { target: string; from: string[] }

/**
 * Links that would open the 404 page on the static host. `exists` answers
 * whether the export holds a file for a path.
 */
export function deadLinks(pages: ReadonlyMap<string, readonly string[]>, exists: (target: string) => boolean): LinkProblem[] {
  const problems = new Map<string, Set<string>>()
  for (const [from, links] of pages) {
    for (const target of links) {
      if (exists(target)) continue
      if (!problems.has(target)) problems.set(target, new Set())
      problems.get(target)!.add(from)
    }
  }
  return [...problems.entries()]
    .map(([target, from]) => ({ target, from: [...from].sort() }))
    .sort((left, right) => left.target.localeCompare(right.target))
}

/**
 * Every internal link seen in the export, by target, with up to three pages
 * that link to it. Keyed by target rather than by page so memory stays small:
 * the command palette repeats the same few hundred links on every page.
 */
export class LinkIndex {
  private sources = new Map<string, string[]>()
  total = 0
  pages = 0

  add(from: string, links: readonly string[]): void {
    this.pages += 1
    for (const target of links) {
      this.total += 1
      const list = this.sources.get(target)
      if (!list) this.sources.set(target, [from])
      else if (list.length < 3 && !list.includes(from)) list.push(from)
    }
  }

  dead(exists: (target: string) => boolean): LinkProblem[] {
    const problems: LinkProblem[] = []
    for (const [target, from] of this.sources) {
      if (!exists(target)) problems.push({ target, from: [...from].sort() })
    }
    return problems.sort((left, right) => left.target.localeCompare(right.target))
  }
}
