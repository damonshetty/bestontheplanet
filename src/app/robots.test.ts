import { afterEach, describe, expect, it } from 'vitest'

import robots from './robots'

afterEach(() => {
  delete process.env.SITE_NOINDEX
  delete process.env.SITE_URL
})

describe('robots.txt', () => {
  it('allows crawling and advertises the sitemap while the allowlist is on', () => {
    delete process.env.SITE_NOINDEX
    process.env.SITE_URL = 'https://bestontheplanet.org'
    expect(robots()).toEqual({
      rules: { userAgent: '*', allow: '/' },
      sitemap: 'https://bestontheplanet.org/sitemap.xml',
    })
  })

  it('does not disallow noindex paths, so a crawler can read their meta tags', () => {
    process.env.SITE_NOINDEX = 'allowlist'
    const body = robots()
    expect(body.rules).toEqual({ userAgent: '*', allow: '/' })
    expect(JSON.stringify(body)).not.toMatch(/disallow/i)
  })

  it('advertises the apex sitemap when SITE_URL uses www', () => {
    process.env.SITE_NOINDEX = 'allowlist'
    process.env.SITE_URL = 'https://www.bestontheplanet.org'
    expect(robots()).toMatchObject({ sitemap: 'https://bestontheplanet.org/sitemap.xml' })
  })

  it('blocks the whole site when the kill switch is on', () => {
    process.env.SITE_NOINDEX = 'all'
    expect(robots()).toEqual({ rules: { userAgent: '*', disallow: '/' } })
    process.env.SITE_NOINDEX = 'true'
    expect(robots()).toEqual({ rules: { userAgent: '*', disallow: '/' } })
  })
})
