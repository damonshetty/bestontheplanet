import { describe, expect, it } from 'vitest'

import { AUTO_PUBLISH_SUBMISSIONS, forecastsPublic, publicResultsEnabled, publicWidgetEnabled, SETTINGS } from './settings'

describe('settings', () => {
  it('public results and the public widget are off by default', () => {
    expect(publicResultsEnabled({})).toBe(false)
    expect(publicWidgetEnabled({})).toBe(false)
    expect(publicResultsEnabled({ BOTP_PUBLIC_RESULTS: 'true' })).toBe(false)
    expect(publicResultsEnabled({ BOTP_PUBLIC_RESULTS: 'on' })).toBe(true)
    expect(publicWidgetEnabled({ BOTP_PUBLIC_WIDGET: 'on' })).toBe(true)
    expect(forecastsPublic({})).toBe(false)
    expect(forecastsPublic({ BOTP_PUBLIC_FORECASTS: 'true' })).toBe(false)
    expect(forecastsPublic({ BOTP_PUBLIC_FORECASTS: 'on' })).toBe(true)
  })
  it('keeps the agreed labels and never auto-publishes', () => {
    expect(SETTINGS.publicResults.label).toBe('[BOTP PUBLIC RESULTS TBC]')
    expect(AUTO_PUBLISH_SUBMISSIONS).toBe(false)
  })
})

describe('reviewer credit switch', async () => {
  const { reviewerCreditEnabled, SETTINGS } = await import('./settings')
  it('is off unless exactly on', () => {
    expect(reviewerCreditEnabled({})).toBe(false)
    expect(reviewerCreditEnabled({ BOTP_REVIEWER_CREDIT: 'true' })).toBe(false)
    expect(reviewerCreditEnabled({ BOTP_REVIEWER_CREDIT: 'on' })).toBe(true)
    expect(SETTINGS.reviewerCredit.label).toContain('TBC')
  })
})
