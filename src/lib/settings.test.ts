import { describe, expect, it } from 'vitest'

import { AUTO_PUBLISH_SUBMISSIONS, publicResultsEnabled, publicWidgetEnabled, SETTINGS } from './settings'

describe('settings', () => {
  it('public results and the public widget are off by default', () => {
    expect(publicResultsEnabled({})).toBe(false)
    expect(publicWidgetEnabled({})).toBe(false)
    expect(publicResultsEnabled({ BOTP_PUBLIC_RESULTS: 'true' })).toBe(false)
    expect(publicResultsEnabled({ BOTP_PUBLIC_RESULTS: 'on' })).toBe(true)
    expect(publicWidgetEnabled({ BOTP_PUBLIC_WIDGET: 'on' })).toBe(true)
  })
  it('keeps the agreed labels and never auto-publishes', () => {
    expect(SETTINGS.publicResults.label).toBe('[BOTP PUBLIC RESULTS TBC]')
    expect(AUTO_PUBLISH_SUBMISSIONS).toBe(false)
  })
})
