import { describe, expect, it } from 'vitest'

import { isLocalSiteUrl, localUrlKinds, stripAdminLink, toPublicOrigin } from './origins'

describe('public origin rewrite', () => {
  it('rewrites canonicals, sitemap and open graph hosts', () => {
    const html = [
      '<link rel="canonical" href="http://127.0.0.1:4317/chess">',
      '<meta property="og:url" content="http://localhost:4317/privacy">',
      '<loc>http://0.0.0.0:4317/</loc>',
      '<a href="https://lichess.org/">Lichess</a>',
    ].join('')
    const out = toPublicOrigin(html, 'https://bestontheplanet.org/')
    expect(out).toContain('https://bestontheplanet.org/chess')
    expect(out).toContain('https://bestontheplanet.org/privacy')
    expect(out).toContain('https://bestontheplanet.org/')
    expect(out).toContain('https://lichess.org/')
    expect(localUrlKinds(out)).toEqual([])
  })

  it('leaves a local preview export unchanged when SITE_URL is still loopback', () => {
    const html = '<link rel="canonical" href="http://127.0.0.1:4317/">'
    expect(toPublicOrigin(html, 'http://127.0.0.1:4317')).toBe(html)
    expect(isLocalSiteUrl('http://localhost:4317')).toBe(true)
  })

  it('removes the footer admin link from html and the flight payload', () => {
    const html = '<p class="footer-links"><a href="/about">About</a><a href="/admin">Admin</a></p>'
    const flight = String.raw`[\"$\",\"$L1d\",null,{\"href\":\"/admin\",\"children\":\"Admin\"}]`
    const out = stripAdminLink(html + flight)
    expect(out).not.toContain('/admin')
    expect(out).toContain('href="/about"')
  })

  it('names the loopback hosts it finds', () => {
    expect(localUrlKinds('see http://127.0.0.1:4317 and http://localhost/robots.txt')).toEqual(['127.0.0.1', 'localhost'])
    expect(localUrlKinds('the word localhost is not a url')).toEqual([])
  })
})
