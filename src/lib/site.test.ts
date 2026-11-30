import { describe, expect, it } from 'vitest'

import { organizationJsonLd, showAdminLink, showMcpFooterLink } from './site'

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
