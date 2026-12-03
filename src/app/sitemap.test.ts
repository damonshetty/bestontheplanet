import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  MIN_INDEXABLE_PERSON_RESULTS,
  MIN_INDEXABLE_RANKED_ENTRIES,
  MIN_INDEXABLE_VERIFIED_RESULTS,
  NEVER_INDEX_PATHS,
  SITEMAP_PAGE_SIZE,
} from '@/lib/indexing'

const richRanked = Array.from({ length: MIN_INDEXABLE_RANKED_ENTRIES }, (_, index) => ({
  personCode: `P${index + 1}`,
  name: `Player ${index + 1}`,
  slug: `player-${index + 1}`,
  isDemo: false,
}))

const people = [
  ...Array.from({ length: SITEMAP_PAGE_SIZE }, (_, index) => ({
    id: index + 1,
    slug: `extra-${index + 1}`,
    isDemo: false,
    categories: [{ slug: 'cricket' }],
  })),
  { id: 601, slug: 'real-player', isDemo: false, categories: [{ slug: 'cricket' }] },
  { id: 602, slug: 'demo-player', isDemo: true, categories: [{ slug: 'cricket' }] },
  { id: 603, slug: 'no-category', isDemo: false, categories: [] },
  { id: 604, slug: 'thin-player', isDemo: false, categories: [{ slug: 'cricket' }] },
]

const results = [
  ...Array.from({ length: MIN_INDEXABLE_VERIFIED_RESULTS }, (_, index) => ({
    id: index + 1,
    person: 601,
    category: 10,
  })),
  { id: 200, person: 604, category: 10 },
]

vi.mock('@/lib/data', () => ({
  getHome: async () => ({
    rankings: [
      {
        id: 10,
        slug: 'cricket',
        kind: 'ranking',
        parent: { name: 'Sports', slug: 'sports' },
      },
      {
        id: 11,
        slug: 'thin-sport',
        kind: 'ranking',
        parent: { name: 'Sports', slug: 'sports' },
      },
    ],
    hubs: [{ id: 1, slug: 'sports', kind: 'hub', parent: null }],
  }),
  getMethods: async () => [{ slug: 'cricket-v0-2-0' }],
  db: async () => ({
    find: async (args: { collection: string; page?: number; limit?: number }) => {
      const page = args.page ?? 1
      const limit = args.limit ?? SITEMAP_PAGE_SIZE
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
        return { docs: results, totalPages: 1, totalDocs: results.length, hasNextPage: false }
      }
      if (args.collection === 'ranking-snapshots') {
        return {
          docs: [
            {
              category: 10,
              asOf: '2026-10-24',
              computedAt: '2026-10-24T12:00:00.000Z',
              ranked: richRanked,
            },
            {
              category: 11,
              asOf: '2026-10-24',
              computedAt: '2026-10-24T12:00:00.000Z',
              ranked: [{ personCode: 'T1', name: 'Thin', slug: 'thin', isDemo: false }],
            },
          ],
          totalPages: 1,
          hasNextPage: false,
        }
      }
      return { docs: [] }
    },
  }),
  readRows: (value: unknown) => (Array.isArray(value) ? value : []),
}))

import sitemap from './sitemap'

afterEach(() => {
  delete process.env.SITE_NOINDEX
  delete process.env.SITE_URL
  delete process.env.INDEXABLE_PATHS
})

describe('sitemap', () => {
  it('lists nothing while the kill switch forces every page noindex', async () => {
    process.env.SITE_NOINDEX = 'true'
    process.env.SITE_URL = 'https://bestontheplanet.org'
    expect(await sitemap()).toEqual([])
  })

  it('lists the default allowlist, including methodology children that pass the gates', async () => {
    delete process.env.SITE_NOINDEX
    process.env.SITE_URL = 'https://bestontheplanet.org'
    const urls = (await sitemap()).map((entry) => entry.url)
    expect(urls).toEqual([
      'https://bestontheplanet.org/',
      'https://bestontheplanet.org/methodology',
      'https://bestontheplanet.org/methodology/forecasting',
      'https://bestontheplanet.org/about',
      'https://bestontheplanet.org/methodology/cricket-v0-2-0',
    ])
    expect(urls).not.toContain('https://bestontheplanet.org/privacy')
    expect(urls).not.toContain('https://bestontheplanet.org/terms')
    expect(urls).not.toContain('https://bestontheplanet.org/cricket')
    expect(urls).not.toContain('https://bestontheplanet.org/predictions')
  })

  it('lists core pages and qualifying rankings once a section is allowlisted, after paging past 500 people', async () => {
    process.env.INDEXABLE_PATHS = '/,/methodology,/about,/privacy,/terms,/cricket,/sports'
    process.env.SITE_NOINDEX = 'false'
    process.env.SITE_URL = 'https://bestontheplanet.org'
    const urls = (await sitemap()).map((entry) => entry.url)
    expect(urls).toContain('https://bestontheplanet.org/')
    expect(urls).toContain('https://bestontheplanet.org/methodology')
    expect(urls).toContain('https://bestontheplanet.org/methodology/forecasting')
    expect(urls).toContain('https://bestontheplanet.org/about')
    expect(urls).toContain('https://bestontheplanet.org/privacy')
    expect(urls).toContain('https://bestontheplanet.org/terms')
    expect(urls).toContain('https://bestontheplanet.org/cricket')
    expect(urls).toContain('https://bestontheplanet.org/sports')
    expect(urls).toContain('https://bestontheplanet.org/methodology/cricket-v0-2-0')
    expect(urls).toContain('https://bestontheplanet.org/cricket/real-player')
    expect(urls).not.toContain('https://bestontheplanet.org/thin-sport')
    expect(urls).not.toContain('https://bestontheplanet.org/cricket/demo-player')
    expect(urls).not.toContain('https://bestontheplanet.org/cricket/thin-player')
    expect(urls.some((url) => url.includes('no-category'))).toBe(false)
    expect(urls.some((url) => url.includes('/cricket/extra-'))).toBe(false)
    for (const path of NEVER_INDEX_PATHS) {
      expect(urls).not.toContain(`https://bestontheplanet.org${path}`)
    }
    expect(MIN_INDEXABLE_PERSON_RESULTS).toBe(3)
    expect(new Set(urls).size).toBe(urls.length)
    expect(urls.every((url) => url.startsWith('https://bestontheplanet.org/'))).toBe(true)
  })
})
