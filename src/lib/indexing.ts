import { ukDay } from '@/lib/format'
import { normalizeIndexPath, pathIsIndexable } from '@/lib/indexing-policy'
import { isSportEnabled } from '@/lib/sports'
import { pickFreshest } from '@/lib/snapshots'
import { methodVersionSlug, methods } from '@/seed/methods'

/**
 * Minimum-content gate for search indexing.
 *
 * A page may appear in the sitemap, and may be served without meta robots
 * noindex, only when it is on the INDEXABLE_PATHS allowlist (see
 * indexing-policy.ts) *and* it meets the thresholds below. The default
 * allowlist is `/`, `/methodology` and `/about`. Demo records are never indexable. Utility, game,
 * widget, forecast and query-variant routes set indexable false and stay
 * noindex even when a parent section is opened.
 *
 * These numbers are a conservative floor for a "rich" page (a short published
 * board plus a meaningful set of sourced results). Raise them before adding a
 * section such as /cricket or /chess to INDEXABLE_PATHS if that board still
 * looks thin. SITE_NOINDEX=all (or true) forces every page noindex again.
 */
export const MIN_INDEXABLE_RANKED_ENTRIES = 8

/** Verified, non-demo results required in a category before its ranking page may be indexed. */
export const MIN_INDEXABLE_VERIFIED_RESULTS = 15

/** Verified, non-demo results required for a person page to be indexed. */
export const MIN_INDEXABLE_PERSON_RESULTS = 3

/** Payload page size used when collecting sitemap records. The previous hard cap of 500 is no longer a ceiling. */
export const SITEMAP_PAGE_SIZE = 500

/**
 * Editorial pages that may be indexed on a public build, independent of ranking volume.
 * `/methodology/backtests` is one of these. It is indexable whenever `/methodology`
 * is, and it has to be listed here or the sitemap omits a page the robots tags allow.
 */
export const CORE_INDEXABLE_PATHS = [
  '/',
  '/methodology',
  '/methodology/forecasting',
  '/methodology/backtests',
  '/about',
  '/privacy',
  '/terms',
] as const

type IndexEnv = Record<string, string | undefined>

/**
 * Method notes the sitemap adds for sports the public site actually shows.
 * The seed slug is the page `getMethods` publishes.
 */
export function publishedMethodNotePaths(env: IndexEnv = process.env): string[] {
  return (Object.keys(methods) as Array<keyof typeof methods>)
    .filter((sport) => isSportEnabled(sport, env))
    .map((sport) => `/methodology/${methodVersionSlug(sport, methods[sport].version)}`)
}

/**
 * Whether the launch smoke should treat a page as indexable.
 *
 * `pathIsIndexable` opens a whole section, so `/methodology` also matches
 * model cards, responsible AI and calibration. Those pages set `indexable:
 * false` and must stay noindex. This helper is the narrower list: an editorial
 * path in `CORE_INDEXABLE_PATHS`, or a published method note, and only when
 * that path is on the robots allowlist. `/privacy` and `/terms` are editorial
 * and still noindex, because they are not on that allowlist.
 */
export function exportPathIsIndexable(pathname: string, env: IndexEnv = process.env): boolean {
  const path = normalizeIndexPath(pathname)
  if (!path) return false
  const editorial = (CORE_INDEXABLE_PATHS as readonly string[]).includes(path)
  const methodNote = publishedMethodNotePaths(env).includes(path)
  if (!editorial && !methodNote) return false
  return pathIsIndexable(path, env)
}

/**
 * Routes that stay noindex and out of the sitemap. /search is already marked
 * noindex. /compare is a query-string variant page. Games, quizzes and the
 * widget are utility surfaces. /predictions stays out until forecasts are
 * approved for a public, indexable release.
 */
export const NEVER_INDEX_PATHS = [
  '/search',
  '/compare',
  '/games',
  '/games/higher-or-lower',
  '/games/order-five',
  '/games/whos-number-one',
  '/games/picks',
  '/quizzes',
  '/quizzes/easy',
  '/quizzes/medium',
  '/quizzes/hard',
  '/widgets',
  '/predictions',
  '/log-a-result',
  '/propose-a-category',
] as const

export type FindResult<T> = {
  docs: T[]
  totalPages?: number
  totalDocs?: number
  hasNextPage?: boolean
}

export type PayloadFinder = {
  // Accepts Payload.find and the lightweight mocks used in tests.
  find: (options: never) => Promise<FindResult<unknown>>
}

function callFind<T>(payload: PayloadFinder, args: Record<string, unknown>): Promise<FindResult<T>> {
  return (payload.find as (options: Record<string, unknown>) => Promise<FindResult<T>>)(args)
}

export function rankingMeetsIndexGate(input: {
  rankedNonDemoCount: number
  verifiedNonDemoResultCount: number
}): boolean {
  return (
    input.rankedNonDemoCount >= MIN_INDEXABLE_RANKED_ENTRIES &&
    input.verifiedNonDemoResultCount >= MIN_INDEXABLE_VERIFIED_RESULTS
  )
}

export function personMeetsIndexGate(input: { isDemo: boolean; verifiedNonDemoResultCount: number }): boolean {
  if (input.isDemo) return false
  return input.verifiedNonDemoResultCount >= MIN_INDEXABLE_PERSON_RESULTS
}

export function hubMeetsIndexGate(childRankingIndexable: boolean[]): boolean {
  return childRankingIndexable.some(Boolean)
}


/** Count published-board rows that are not demo records. Mirrors readRows in data.ts without importing Payload. */
export function nonDemoRankedCount(value: unknown): number {
  if (!Array.isArray(value)) return 0
  return value.filter((row) => {
    if (!row || typeof row !== 'object') return false
    const entry = row as { personCode?: unknown; name?: unknown; slug?: unknown; isDemo?: unknown }
    if (typeof entry.personCode !== 'string' || typeof entry.name !== 'string' || typeof entry.slug !== 'string') return false
    return entry.isDemo !== true
  }).length
}

export function relationId(value: unknown): number | string | null {
  if (typeof value === 'number' || typeof value === 'string') return value
  if (value && typeof value === 'object' && 'id' in value) {
    const id = (value as { id: unknown }).id
    if (typeof id === 'number' || typeof id === 'string') return id
  }
  return null
}

export async function findAllDocs<T>(
  payload: PayloadFinder,
  args: Record<string, unknown>,
  pageSize = SITEMAP_PAGE_SIZE,
): Promise<T[]> {
  const limit = pageSize
  const all: T[] = []
  let page = 1
  for (;;) {
    const result = await callFind<T>(payload, { ...args, limit, page, pagination: true })
    const docs = (result.docs ?? []) as T[]
    all.push(...docs)
    const hasNext =
      result.hasNextPage ?? (typeof result.totalPages === 'number' ? page < result.totalPages : docs.length === limit)
    if (!hasNext || docs.length === 0) break
    page += 1
    if (page > 10_000) break
  }
  return all
}

export async function countVerifiedNonDemoResults(
  payload: PayloadFinder,
  extraWhere?: Record<string, unknown>,
): Promise<number> {
  const where = {
    and: [{ status: { equals: 'verified' } }, { isDemo: { not_equals: true } }, ...(extraWhere ? [extraWhere] : [])],
  }
  const found = await callFind(payload, {
    collection: 'results',
    where,
    limit: 1,
    page: 1,
    depth: 0,
    overrideAccess: true,
    pagination: true,
  })
  return found.totalDocs ?? found.docs.length
}

export type SitemapPerson = {
  slug: string
  isDemo: boolean
  categorySlug: string | null
  verifiedNonDemoResultCount: number
}

export type SitemapRanking = {
  slug: string
  rankedNonDemoCount: number
  verifiedNonDemoResultCount: number
}

export type SitemapHub = {
  slug: string
  childRankingSlugs: string[]
}

export type SitemapMethod = { slug: string }

export function buildSitemapPaths(input: {
  rankings: SitemapRanking[]
  hubs: SitemapHub[]
  methods: SitemapMethod[]
  people: SitemapPerson[]
}): string[] {
  const paths: string[] = [...CORE_INDEXABLE_PATHS]
  const indexableRankingSlugs = new Set<string>()
  for (const ranking of input.rankings) {
    if (!rankingMeetsIndexGate(ranking)) continue
    indexableRankingSlugs.add(ranking.slug)
    paths.push(`/${ranking.slug}`)
  }
  for (const hub of input.hubs) {
    if (!hubMeetsIndexGate(hub.childRankingSlugs.map((slug) => indexableRankingSlugs.has(slug)))) continue
    paths.push(`/${hub.slug}`)
  }
  for (const method of input.methods) paths.push(`/methodology/${method.slug}`)
  for (const person of input.people) {
    if (!person.categorySlug) continue
    if (!indexableRankingSlugs.has(person.categorySlug)) continue
    if (!personMeetsIndexGate(person)) continue
    paths.push(`/${person.categorySlug}/${person.slug}`)
  }
  return [...new Set(paths)]
}

type SnapshotDoc = { category?: unknown; asOf?: unknown; computedAt?: unknown; ranked?: unknown }
type ResultDoc = { person?: unknown; category?: unknown }
type PersonDoc = {
  id?: unknown
  slug?: unknown
  isDemo?: boolean | null
  categories?: unknown
}

export async function rankedNonDemoCount(payload: PayloadFinder, categoryId: number | string): Promise<number> {
  const found = await callFind<SnapshotDoc>(payload, {
    collection: 'ranking-snapshots',
    where: { category: { equals: categoryId } },
    sort: '-asOf',
    limit: 24,
    depth: 0,
    overrideAccess: true,
    pagination: false,
  })
  const stamped = (found.docs as SnapshotDoc[]).map((doc) => ({
    doc,
    asOf: ukDay(typeof doc.asOf === 'string' ? doc.asOf : null) ?? '',
    computedAt: typeof doc.computedAt === 'string' ? doc.computedAt : '',
  }))
  const current = pickFreshest(stamped)
  if (!current) return 0
  return nonDemoRankedCount(current.doc.ranked)
}

export function personCategorySlug(person: PersonDoc): string | null {
  const categories = Array.isArray(person.categories) ? person.categories : []
  const first = categories[0]
  if (first && typeof first === 'object' && typeof (first as { slug?: unknown }).slug === 'string') {
    return (first as { slug: string }).slug
  }
  return null
}

export function countResultsByRelation(results: ResultDoc[]): {
  byPerson: Map<string, number>
  byCategory: Map<string, number>
} {
  const byPerson = new Map<string, number>()
  const byCategory = new Map<string, number>()
  for (const result of results) {
    const personId = relationId(result.person)
    if (personId != null) byPerson.set(String(personId), (byPerson.get(String(personId)) ?? 0) + 1)
    const categoryId = relationId(result.category)
    if (categoryId != null) byCategory.set(String(categoryId), (byCategory.get(String(categoryId)) ?? 0) + 1)
  }
  return { byPerson, byCategory }
}

export function rankedCountsFromSnapshots(docs: SnapshotDoc[]): Map<string, number> {
  const byCategory = new Map<string, SnapshotDoc[]>()
  for (const doc of docs) {
    const id = relationId(doc.category)
    if (id == null) continue
    const key = String(id)
    const list = byCategory.get(key) ?? []
    list.push(doc)
    byCategory.set(key, list)
  }
  const counts = new Map<string, number>()
  for (const [key, list] of byCategory) {
    const stamped = list.map((doc) => ({
      doc,
      asOf: ukDay(typeof doc.asOf === 'string' ? doc.asOf : null) ?? '',
      computedAt: typeof doc.computedAt === 'string' ? doc.computedAt : '',
    }))
    const current = pickFreshest(stamped)
    counts.set(key, current ? nonDemoRankedCount(current.doc.ranked) : 0)
  }
  return counts
}

export type SitemapCategory = {
  id: number
  slug: string
  parent?: { name: string; slug: string } | null
}

export async function collectSitemapPaths(
  payload: PayloadFinder,
  home: { rankings: SitemapCategory[]; hubs: SitemapCategory[] },
  methods: SitemapMethod[],
): Promise<string[]> {
  const [people, results, snapshots] = await Promise.all([
    findAllDocs<PersonDoc>(payload, { collection: 'people', depth: 1, overrideAccess: true, sort: 'id' }),
    findAllDocs<ResultDoc>(payload, {
      collection: 'results',
      depth: 0,
      overrideAccess: true,
      sort: 'id',
      where: { and: [{ status: { equals: 'verified' } }, { isDemo: { not_equals: true } }] },
    }),
    findAllDocs<SnapshotDoc>(payload, {
      collection: 'ranking-snapshots',
      depth: 0,
      overrideAccess: true,
      sort: '-asOf',
    }),
  ])
  const resultCounts = countResultsByRelation(results)
  const rankedCounts = rankedCountsFromSnapshots(snapshots)
  const rankings: SitemapRanking[] = home.rankings.map((ranking) => ({
    slug: ranking.slug,
    rankedNonDemoCount: rankedCounts.get(String(ranking.id)) ?? 0,
    verifiedNonDemoResultCount: resultCounts.byCategory.get(String(ranking.id)) ?? 0,
  }))
  const rankingSlugsByParent = new Map<string, string[]>()
  for (const ranking of home.rankings) {
    const parentSlug = ranking.parent?.slug
    if (!parentSlug) continue
    const list = rankingSlugsByParent.get(parentSlug) ?? []
    list.push(ranking.slug)
    rankingSlugsByParent.set(parentSlug, list)
  }
  const hubs: SitemapHub[] = home.hubs.map((hub) => ({
    slug: hub.slug,
    childRankingSlugs: rankingSlugsByParent.get(hub.slug) ?? [],
  }))
  const sitemapPeople: SitemapPerson[] = people.map((person) => ({
    slug: typeof person.slug === 'string' ? person.slug : '',
    isDemo: person.isDemo === true,
    categorySlug: personCategorySlug(person),
    verifiedNonDemoResultCount: resultCounts.byPerson.get(String(person.id)) ?? 0,
  }))
  return buildSitemapPaths({ rankings, hubs, methods, people: sitemapPeople.filter((person) => person.slug) })
}
