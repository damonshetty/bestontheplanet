import { describe, expect, it } from 'vitest'

import { canonicalUrl, organizationJsonLd, publicOrigin, showAdminLink, showMcpFooterLink } from './site'

describe('organizationJsonLd', () => {
  it('omits the founder when the operator name is unset or a placeholder', () => {
    expect(organizationJsonLd('https://bestontheplanet.org/', {})).not.toHaveProperty('founder')
    expect(organizationJsonLd('https://bestontheplanet.org/', { OPERATOR_NAME: 'PLACEHOLDER' })).not.toHaveProperty('founder')
  })

  it('uses the real operator name as the founder', () => {
    expect(organizationJsonLd('https://bestontheplanet.org/', { OPERATOR_NAME: 'Ada Lovelace' }).founder).toEqual({
      '@type': 'Person',
      name: 'Ada Lovelace',
    })
  })
})

describe('canonical URLs', () => {
  it('uses the apex origin and no trailing slash, including for www', () => {
    const apex = { SITE_URL: 'https://bestontheplanet.org' }
    const www = { SITE_URL: 'https://www.bestontheplanet.org/' }
    expect(publicOrigin(apex)).toBe('https://bestontheplanet.org')
    expect(publicOrigin(www)).toBe('https://bestontheplanet.org')
    expect(canonicalUrl('/', www)).toBe('https://bestontheplanet.org')
    expect(canonicalUrl('/methodology/backtests/', www)).toBe('https://bestontheplanet.org/methodology/backtests')
    expect(canonicalUrl('/about', { SITE_URL: 'http://127.0.0.1:4317' })).toBe('http://127.0.0.1:4317/about')
  })
})

describe('showAdminLink', () => {
  it('stays on for the noindex preview', () => {
    expect(showAdminLink({ SITE_NOINDEX: 'true' })).toBe(true)
    expect(showAdminLink({})).toBe(true)
  })

  it('is hidden on a public build and while rendering a static export', () => {
    expect(showAdminLink({ SITE_NOINDEX: 'false' })).toBe(false)
    expect(showAdminLink({ SITE_NOINDEX: 'true', BOTP_STATIC_EXPORT: 'on' })).toBe(false)
  })
})

describe('MCP footer link', () => {
  it('hides the simulation link on a public or static chess and cricket launch', () => {
    expect(showMcpFooterLink({ SITE_NOINDEX: 'false' })).toBe(false)
    expect(showMcpFooterLink({ SITE_NOINDEX: 'true', BOTP_STATIC_EXPORT: 'on', BOTP_ENABLED_SPORTS: 'chess,cricket' })).toBe(false)
    expect(showMcpFooterLink({ SITE_NOINDEX: 'true' })).toBe(true)
  })
})
