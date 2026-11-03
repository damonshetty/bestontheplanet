import { describe, expect, it } from 'vitest'

import { gapCard, gapCardSvg } from './card'
import type { OfficialList } from './gap'

const official: OfficialList = { body: 'WST world rankings', sourceUrl: 'https://www.wst.tv/rankings', asOf: '2026-10-24', isTest: true, ranks: { A: 7, B: 1, C: 2 } }
const rows = [
  { personCode: 'A', name: 'Demo Player A', slug: 'a', rank: 1, isDemo: true },
  { personCode: 'B', name: 'Demo Player B', slug: 'b', rank: 2, isDemo: true },
  { personCode: 'C', name: 'Demo Player C', slug: 'c', rank: 3, isDemo: true },
]
const base = { sport: 'Snooker', sportSlug: 'snooker', rows, official, siteUrl: 'https://example.org' }

describe('biggest gap card', () => {
  it('refuses to compute a gap when the form and official dates differ', () => {
    const card = gapCard({ ...base, formAsOf: '2026-10-31' })
    expect(card.ok).toBe(false)
    if (!card.ok) expect(card.reason).toMatch(/dates do not match \(form 2026-10-31, official 2026-10-24\)/)
  })
  it('refuses when either date is missing or malformed', () => {
    expect(gapCard({ ...base, formAsOf: null }).ok).toBe(false)
    expect(gapCard({ ...base, formAsOf: '2026-10-24', official: { ...official, asOf: '24/10/2026' } }).ok).toBe(false)
    expect(gapCard({ ...base, formAsOf: '2026-10-24', official: null }).ok).toBe(false)
  })
  it('shows both figures, the as-of date and the source when the dates match', () => {
    const card = gapCard({ ...base, formAsOf: '2026-10-24' })
    expect(card.ok).toBe(true)
    if (!card.ok) return
    expect(card).toMatchObject({ name: 'Demo Player A', formRank: 1, officialRank: 7, asOf: '2026-10-24' })
    expect(card.text).toContain('number 1 on form, number 7 on the WST world rankings')
    expect(card.text).toContain('As of 2026-10-24. Official source: https://www.wst.tv/rankings')
    expect(card.text.startsWith('[TEST DATA, DO NOT POST')).toBe(true)
    expect(gapCardSvg(card)).toContain('TEST DATA')
  })
  it('labels only what is test data', () => {
    const real = rows.map((r) => ({ ...r, isDemo: false }))
    const card = gapCard({ ...base, rows: real, formAsOf: '2026-10-24' })
    expect(card.ok && card.text.split('\n')[0]).toBe('[TEST DATA, DO NOT POST. Official ranks are invented.]')
    const live = gapCard({ ...base, rows: real, formAsOf: '2026-10-24', official: { ...official, isTest: false } })
    expect(live.ok && live.text.startsWith('Snooker:')).toBe(true)
  })
  it('says nothing when the lists agree', () => {
    const same = { ...official, ranks: { A: 1, B: 2, C: 3 } }
    expect(gapCard({ ...base, formAsOf: '2026-10-24', official: same }).ok).toBe(false)
  })
})

describe('ukDay', async () => {
  const { ukDay } = await import('../format')
  it('reads a UK-midnight timestamp as the UK day, in summer and winter', () => {
    expect(ukDay('2026-10-23T23:00:00.000Z')).toBe('2026-10-24')
    expect(ukDay('2026-11-20T00:00:00.000Z')).toBe('2026-11-20')
    expect(ukDay('2026-10-24')).toBe('2026-10-24')
    expect(ukDay(null)).toBeNull()
  })
})
