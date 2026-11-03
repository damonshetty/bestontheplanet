import { describe, expect, it } from 'vitest'

import { EMBED_HEADERS, embedAllowed, widgetData, widgetHtml } from './widget'

const rows = Array.from({ length: 12 }, (_, i) => ({ rank: 12 - i, name: `P<${i}>`, slug: `p${i}`, score: 50 + i, isDemo: true }))

describe('embed widget', () => {
  const data = widgetData({ sport: 'Snooker', slug: 'snooker', asOf: '2026-10-23', baseUrl: 'https://bestontheplanet.org', rows })
  it('takes the top 10 in rank order from the JSON', () => {
    expect(data.entries).toHaveLength(10)
    expect(data.entries.map((e) => e.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(data.demo).toBe(true)
  })
  it('renders with a credit link, escaped names, no scripts and no cookies', () => {
    const html = widgetHtml(JSON.parse(JSON.stringify(data)))
    expect(html).toContain('href="https://bestontheplanet.org/snooker"')
    expect(html).toContain('See the full list on Best on the Planet')
    expect(html).toContain('P&lt;11&gt;')
    expect(html).not.toMatch(/<script|cookie|https?:\/\/(?!bestontheplanet\.org)/i)
    expect(html).toContain('Demonstration test data')
    expect(html).toContain('Private preview. Not indexed.')
    expect(html).toContain('<meta name="robots" content="noindex">')
    expect(html).toContain('Updated 23 Oct 2026')
    expect(Object.keys(EMBED_HEADERS).map((k) => k.toLowerCase())).not.toContain('set-cookie')
    expect(EMBED_HEADERS['Content-Security-Policy']).toContain("default-src 'none'")
  })
  it('drops the private label only when told the site is public', () => {
    const pub = widgetData({ sport: 'Snooker', slug: 'snooker', asOf: null, baseUrl: 'https://x.org', rows, private: false })
    expect(widgetHtml(pub)).not.toContain('Private preview')
  })
  it('404s while private unless the widget flag is exactly on', () => {
    expect(embedAllowed({})).toBe(false)
    expect(embedAllowed({ SITE_NOINDEX: 'true' })).toBe(false)
    expect(embedAllowed({ SITE_NOINDEX: 'true', BOTP_PUBLIC_WIDGET: 'yes' })).toBe(false)
    expect(embedAllowed({ SITE_NOINDEX: 'true', BOTP_PUBLIC_WIDGET: 'on' })).toBe(true)
    expect(embedAllowed({ SITE_NOINDEX: 'false' })).toBe(true)
  })
})
