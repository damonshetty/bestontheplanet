import { describe, expect, it } from 'vitest'

import { DEFAULT_STALE_DAYS, freshnessIssues, freshnessReport, isDeadLink, staleDaysFrom } from './check'

const events = [
  { id: 'e1', name: 'Seeded Missed Open', category: 'snooker', date: '2026-10-01' },
  { id: 'e2', name: 'Logged Masters', category: 'snooker', date: '2026-10-01' },
  { id: 'e3', name: 'Too Recent Cup', category: 'darts', date: '2026-10-25' },
  { id: 'e4', name: 'Future Final', category: 'chess', date: '2026-12-01' },
]

describe('results freshness check', () => {
  it('a seeded missed event appears in the report', () => {
    const issues = freshnessIssues({ today: '2026-11-01', staleDays: 14, events, results: [{ eventId: 'e2', category: 'snooker' }] })
    expect(issues).toEqual([{ kind: 'missed-event', category: 'snooker', event: 'Seeded Missed Open', date: '2026-10-01', daysSince: 31 }])
    expect(freshnessReport('2026-11-01', 14, issues)).toContain('snooker: Seeded Missed Open (2026-10-01, 31 days ago)')
  })
  it('N is configurable and defaults to 14', () => {
    expect(staleDaysFrom({})).toBe(DEFAULT_STALE_DAYS)
    expect(DEFAULT_STALE_DAYS).toBe(14)
    expect(staleDaysFrom({ FRESHNESS_DAYS: '5' })).toBe(5)
    expect(staleDaysFrom({ FRESHNESS_DAYS: 'nonsense' })).toBe(14)
    const issues = freshnessIssues({ today: '2026-11-01', staleDays: 5, events, results: [{ eventId: 'e1', category: 'snooker' }, { eventId: 'e2', category: 'snooker' }] })
    expect(issues.map((i) => (i.kind === 'missed-event' ? i.event : ''))).toEqual(['Too Recent Cup'])
  })
  it('flags dead links but not bot blocks', () => {
    expect(isDeadLink({ url: 'x', status: 404 })).toBe(true)
    expect(isDeadLink({ url: 'x', status: null, error: 'timeout' })).toBe(true)
    expect(isDeadLink({ url: 'x', status: 403 })).toBe(false)
    expect(isDeadLink({ url: 'x', status: 200 })).toBe(false)
    const issues = freshnessIssues({ today: '2026-11-01', staleDays: 14, events: [], results: [], links: [{ url: 'https://gone.test', status: 410 }] })
    expect(freshnessReport('2026-11-01', 14, issues)).toContain('https://gone.test (HTTP 410)')
  })
})
