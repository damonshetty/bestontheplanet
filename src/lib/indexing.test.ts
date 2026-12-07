import { describe, expect, it } from 'vitest'

import {
  CORE_INDEXABLE_PATHS,
  MIN_INDEXABLE_PERSON_RESULTS,
  MIN_INDEXABLE_RANKED_ENTRIES,
  MIN_INDEXABLE_VERIFIED_RESULTS,
  NEVER_INDEX_PATHS,
  SITEMAP_PAGE_SIZE,
  buildSitemapPaths,
  collectSitemapPaths,
  countVerifiedNonDemoResults,
  exportPathIsIndexable,
  findAllDocs,
  hubMeetsIndexGate,
  personMeetsIndexGate,
  publishedMethodNotePaths,
  rankingMeetsIndexGate,
} from './indexing'

describe('export path indexability', () => {
  it('keeps the editorial list exactly, and only indexes a path on that list or a published method note', () => {
    expect([...CORE_INDEXABLE_PATHS]).toEqual([
      '/',
      '/methodology',
      '/methodology/forecasting',
      '/methodology/backtests',
      '/about',
      '/privacy',
      '/terms',
    ])
    const env = { SITE_NOINDEX: 'allowlist', BOTP_ENABLED_SPORTS: 'chess,cricket' }
    expect([...publishedMethodNotePaths(env)].sort()).toEqual([
      '/methodology/chess-form-v0-2-0-draft',
      '/methodology/cricket-form-v0-2-0-draft',
    ])
    expect(exportPathIsIndexable('/methodology/model-cards/darts-form-v0-2-0-draft', env)).toBe(false)
    expect(exportPathIsIndexable('/methodology/calibration', env)).toBe(false)
    expect(exportPathIsIndexable('/methodology/cricket-form-v0-2-0-draft', env)).toBe(true)
    expect(exportPathIsIndexable('/privacy', env)).toBe(false)
  })
})

describe('index gate thresholds', () => {
  it('publishes the named constants used by the sitemap and page metadata', () => {
    expect(MIN_INDEXABLE_RANKED_ENTRIES).toBe(8)
    expect(MIN_INDEXABLE_VERIFIED_RESULTS).toBe(15)
    expect(MIN_INDEXABLE_PERSON_RESULTS).toBe(3)
  })

  it('indexes a ranking only when both the board and the sourced results clear the floor', () => {
    expect(
      rankingMeetsIndexGate({
        rankedNonDemoCount: MIN_INDEXABLE_RANKED_ENTRIES,
        verifiedNonDemoResultCount: MIN_INDEXABLE_VERIFIED_RESULTS,
      }),
    ).toBe(true)
    expect(
      rankingMeetsIndexGate({
        rankedNonDemoCount: MIN_INDEXABLE_RANKED_ENTRIES - 1,
        verifiedNonDemoResultCount: MIN_INDEXABLE_VERIFIED_RESULTS,
      }),
    ).toBe(false)
    expect(
      rankingMeetsIndexGate({
        rankedNonDemoCount: MIN_INDEXABLE_RANKED_ENTRIES,
        verifiedNonDemoResultCount: MIN_INDEXABLE_VERIFIED_RESULTS - 1,
      }),
    ).toBe(false)
  })

  it('never indexes a demo person, even with many verified results', () => {
    expect(personMeetsIndexGate({ isDemo: true, verifiedNonDemoResultCount: 50 })).toBe(false)
    expect(personMeetsIndexGate({ isDemo: false, verifiedNonDemoResultCount: MIN_INDEXABLE_PERSON_RESULTS })).toBe(true)
    expect(personMeetsIndexGate({ isDemo: false, verifiedNonDemoResultCount: MIN_INDEXABLE_PERSON_RESULTS - 1 })).toBe(
      false,
    )
  })

  it('indexes a hub only when at least one child ranking is indexable', () => {
    expect(hubMeetsIndexGate([false, false])).toBe(false)
    expect(hubMeetsIndexGate([false, true])).toBe(true)
    expect(hubMeetsIndexGate([])).toBe(false)
  })
})

describe('findAllDocs', () => {
  it('pages past the first 500 records', async () => {
    const docs = Array.from({ length: 620 }, (_, index) => ({ id: index + 1 }))
    const payload = {
      find: async (args: Record<string, unknown>) => {
        const page = Number(args.page)
        const limit = Number(args.limit)
        const start = (page - 1) * limit
        return {
          docs: docs.slice(start, start + limit),
          totalPages: Math.ceil(docs.length / limit),
          totalDocs: docs.length,
          hasNextPage: start + limit < docs.length,
        }
      },
    }
    const all = await findAllDocs<{ id: number }>(payload, { collection: 'people' })
    expect(SITEMAP_PAGE_SIZE).toBe(500)
    expect(all).toHaveLength(620)
    expect(all[0].id).toBe(1)
    expect(all[619].id).toBe(620)
  })
})

describe('countVerifiedNonDemoResults', () => {
  it('reads totalDocs from a verified, non-demo filter', async () => {
    const payload = {
      find: async (args: Record<string, unknown>) => {
        expect(args.collection).toBe('results')
        const where = args.where as { and: Array<Record<string, unknown>> }
        expect(where.and).toContainEqual({ status: { equals: 'verified' } })
        expect(where.and).toContainEqual({ isDemo: { not_equals: true } })
        expect(where.and).toContainEqual({ person: { equals: 9 } })
        return { docs: [{ id: 1 }], totalDocs: 4 }
      },
    }
    expect(await countVerifiedNonDemoResults(payload, { person: { equals: 9 } })).toBe(4)
  })
})

function richRanking(slug: string) {
  return {
    slug,
    rankedNonDemoCount: MIN_INDEXABLE_RANKED_ENTRIES,
    verifiedNonDemoResultCount: MIN_INDEXABLE_VERIFIED_RESULTS,
  }
}

describe('buildSitemapPaths', () => {
  it('lists core pages plus qualifying rankings, hubs and people, and omits utility routes', () => {
    const paths = buildSitemapPaths({
      rankings: [
        richRanking('cricket'),
        { slug: 'thin-sport', rankedNonDemoCount: 2, verifiedNonDemoResultCount: 2 },
      ],
      hubs: [
        { slug: 'sports', childRankingSlugs: ['cricket', 'thin-sport'] },
        { slug: 'empty-hub', childRankingSlugs: ['thin-sport'] },
      ],
      methods: [{ slug: 'cricket-v0-2-0' }],
      people: [
        { slug: 'real-player', isDemo: false, categorySlug: 'cricket', verifiedNonDemoResultCount: 5 },
        { slug: 'demo-player', isDemo: true, categorySlug: 'cricket', verifiedNonDemoResultCount: 20 },
        { slug: 'thin-player', isDemo: false, categorySlug: 'cricket', verifiedNonDemoResultCount: 1 },
        { slug: 'no-category', isDemo: false, categorySlug: null, verifiedNonDemoResultCount: 10 },
        { slug: 'on-thin-sport', isDemo: false, categorySlug: 'thin-sport', verifiedNonDemoResultCount: 10 },
      ],
    })
    expect(paths).toContain('/')
    expect(paths).toContain('/methodology')
    expect(paths).toContain('/methodology/forecasting')
    expect(paths).toContain('/methodology/backtests')
    expect(paths).toContain('/about')
    expect(paths).toContain('/privacy')
    expect(paths).toContain('/terms')
    expect(paths).toContain('/cricket')
    expect(paths).toContain('/sports')
    expect(paths).toContain('/methodology/cricket-v0-2-0')
    expect(paths).toContain('/cricket/real-player')
    expect(paths).not.toContain('/thin-sport')
    expect(paths).not.toContain('/empty-hub')
    expect(paths).not.toContain('/cricket/demo-player')
    expect(paths).not.toContain('/cricket/thin-player')
    expect(paths).not.toContain('/thin-sport/on-thin-sport')
    for (const path of NEVER_INDEX_PATHS) expect(paths).not.toContain(path)
    expect(new Set(paths).size).toBe(paths.length)
  })
})

describe('collectSitemapPaths', () => {
  it('joins paginated people, verified results and snapshots into the gate', async () => {
    const people = [
      ...Array.from({ length: 500 }, (_, index) => ({
        id: index + 1,
        slug: `bulk-${index + 1}`,
        isDemo: false,
        categories: [{ slug: 'cricket' }],
      })),
      { id: 501, slug: 'star', isDemo: false, categories: [{ slug: 'cricket' }] },
      { id: 502, slug: 'demo-player', isDemo: true, categories: [{ slug: 'cricket' }] },
    ]
    const payload = {
      find: async (args: Record<string, unknown>) => {
        const page = Number(args.page ?? 1)
        const limit = Number(args.limit ?? SITEMAP_PAGE_SIZE)
        if (args.collection === 'people') {
          const start = (page - 1) * limit
          return {
            docs: people.slice(start, start + limit),
            totalPages: Math.ceil(people.length / limit),
            totalDocs: people.length,
            hasNextPage: start + limit < people.length,
          }
        }
        if (args.collection === 'results') {
          return {
            docs: [
              ...Array.from({ length: MIN_INDEXABLE_VERIFIED_RESULTS }, (_, index) => ({
                person: 501,
                category: 10,
                id: index + 1,
              })),
              { id: 100, person: 502, category: 10 },
            ],
          }
        }
        if (args.collection === 'ranking-snapshots') {
          return {
            docs: [
              {
                category: 10,
                asOf: '2026-10-24',
                computedAt: '2026-10-24T12:00:00.000Z',
                ranked: Array.from({ length: MIN_INDEXABLE_RANKED_ENTRIES }, (_, index) => ({
                  personId: index + 1,
                  personCode: `P${index + 1}`,
                  name: `Player ${index + 1}`,
                  slug: `player-${index + 1}`,
                  isDemo: false,
                  rank: index + 1,
                  score: 1,
                  movement: null,
                  movementLabel: '',
                  resultCount: 3,
                  coverage: 1,
                  excludedInputs: [],
                  elo: 1500,
                  ratingDeviation: 50,
                  ratingLow: 1400,
                  ratingHigh: 1600,
                  rankLow: index + 1,
                  rankHigh: index + 1,
                  lastResultDate: '2026-10-01',
                  components: [],
                })),
              },
            ],
          }
        }
        throw new Error(`unexpected collection ${String(args.collection)}`)
      },
    }
    const paths = await collectSitemapPaths(
      payload,
      {
        rankings: [{ id: 10, slug: 'cricket', parent: { name: 'Sports', slug: 'sports' } }],
        hubs: [{ id: 1, slug: 'sports', parent: null }],
      },
      [{ slug: 'cricket-v0-2-0' }],
    )
    expect(paths).toContain('/cricket')
    expect(paths).toContain('/sports')
    expect(paths).toContain('/cricket/star')
    expect(paths).not.toContain('/cricket/demo-player')
    expect(paths).not.toContain('/cricket/bulk-1')
    expect(paths.filter((path) => path.startsWith('/cricket/bulk-'))).toEqual([])
  })
})
