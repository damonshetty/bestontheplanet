import { describe, expect, it } from 'vitest'

import { formatShortUk, formatUkDate, ukDay, ukToday } from './format'

// Payload stores a date-only field as UK midnight. In British Summer Time that is 23:00 UTC the day before,
// so slicing the ISO string shows the wrong day.
describe('UK dates in summer time', () => {
  const summerMidnight = '2026-07-14T23:00:00.000Z' // 15 July, 00:00 BST
  const winterMidnight = '2026-12-15T00:00:00.000Z' // 15 December, 00:00 GMT

  it('ukDay gives the UK day, not the UTC one', () => {
    expect(summerMidnight.slice(0, 10)).toBe('2026-07-14') // the old bug
    expect(ukDay(summerMidnight)).toBe('2026-07-15')
    expect(ukDay(new Date(summerMidnight))).toBe('2026-07-15')
    expect(ukDay(winterMidnight)).toBe('2026-12-15')
    expect(ukDay('2026-07-15')).toBe('2026-07-15')
  })

  it('date displays use the UK day', () => {
    expect(formatUkDate(summerMidnight)).toBe('Wednesday, 15 July 2026')
    expect(formatShortUk(summerMidnight)).toBe('15 Jul')
  })

  it('handles the clock change days', () => {
    expect(ukDay('2026-03-28T23:30:00.000Z')).toBe('2026-03-28') // before clocks go forward
    expect(ukDay('2026-03-29T23:00:00.000Z')).toBe('2026-03-30') // first BST midnight
    expect(ukDay('2026-10-24T23:00:00.000Z')).toBe('2026-10-25') // last BST midnight
    expect(ukDay('2026-10-26T00:00:00.000Z')).toBe('2026-10-26') // back on GMT
  })

  it("ukToday is the UK date just after midnight in summer", () => {
    expect(ukToday(Date.parse('2026-07-14T23:30:00Z'))).toBe('2026-07-15')
  })

  it('rejects junk', () => {
    expect(ukDay('')).toBeNull()
    expect(ukDay('not a date')).toBeNull()
    expect(ukDay(new Date('x'))).toBeNull()
    expect(ukDay(42)).toBeNull()
  })
})
