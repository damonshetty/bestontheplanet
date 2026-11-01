import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/data', () => ({
  getHome: async () => ({ rankings: [{ slug: 'snooker' }], hubs: [{ slug: 'sports' }] }),
  getMethods: async () => [{ slug: 'snooker-v0-2-0' }],
  db: async () => ({
    find: async () => ({
      docs: [
        { slug: 'real-player', categories: [{ slug: 'snooker' }] },
        { slug: 'no-category', categories: [] },
      ],
    }),
  }),
}))

import sitemap from './sitemap'

afterEach(() => {
  delete process.env.SITE_NOINDEX
  delete process.env.SITE_URL
})

describe('sitemap', () => {
  it('is empty while the site is noindex', async () => {
    expect(await sitemap()).toEqual([])
  })
  it('lists core pages, rankings, methods and players once on a public build', async () => {
    process.env.SITE_NOINDEX = 'false'
    process.env.SITE_URL = 'https://bestontheplanet.org'
    const urls = (await sitemap()).map((entry) => entry.url)
    expect(urls).toContain('https://bestontheplanet.org/')
    expect(urls).toContain('https://bestontheplanet.org/methodology')
    expect(urls).toContain('https://bestontheplanet.org/snooker')
    expect(urls).toContain('https://bestontheplanet.org/methodology/snooker-v0-2-0')
    expect(urls).toContain('https://bestontheplanet.org/snooker/real-player')
    expect(urls.some((url) => url.includes('no-category'))).toBe(false)
    expect(new Set(urls).size).toBe(urls.length)
    expect(urls.every((url) => url.startsWith('https://bestontheplanet.org/'))).toBe(true)
  })
})
