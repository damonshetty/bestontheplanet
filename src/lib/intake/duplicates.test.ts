import { describe, expect, it } from 'vitest'

import { findDuplicates, normalise, playerKey, type Existing } from './duplicates'

const existing: Existing[] = [
  { kind: 'result', ref: 'event:1', eventName: 'The Shanghai Masters – Final', date: '2026-10-20', players: ['Demo Player A', 'Demo Player B'] },
  { kind: 'queued', ref: 'submission:7', eventName: 'Welsh Open final', date: '2026-10-12', players: ['Demo C', 'Demo D'] },
]

describe('duplicate result check', () => {
  it('normalises case, accents, punctuation and filler words', () => {
    expect(normalise('The Shanghai Masters – Final', true)).toBe('shanghai masters final')
    expect(normalise('Zoë  O’Brien')).toBe('zoe o brien')
    expect(playerKey(['B', 'a', 'A'])).toBe('a|b')
    expect(playerKey(['Demo Player A', 'Demo Player B'])).toBe('demo player a|demo player b')
  })
  it('finds a logged result whatever the player order or date format', () => {
    const r = findDuplicates({ eventName: 'shanghai masters final', date: '2026-10-20', players: ['demo player b', 'Demo Player A'] }, existing)
    expect(r.exact.map((e) => e.ref)).toEqual(['event:1'])
  })
  it('finds a result still waiting in the queue', () => {
    const r = findDuplicates({ eventName: 'Welsh Open Final', date: '2026-10-12', players: ['Demo D', 'Demo C'] }, existing)
    expect(r.exact.map((e) => e.kind)).toEqual(['queued'])
  })
  it('allows one day either side for time zones, not more', () => {
    const base = { eventName: 'Welsh Open final', players: ['Demo C', 'Demo D'] }
    expect(findDuplicates({ ...base, date: '2026-10-13' }, existing).exact).toHaveLength(1)
    expect(findDuplicates({ ...base, date: '2026-10-14' }, existing).exact).toHaveLength(0)
  })
  it('flags the same players on the same day under another event name as possible', () => {
    const r = findDuplicates({ eventName: 'Shanghai final', date: '2026-10-20', players: ['Demo Player A', 'Demo Player B'] }, existing)
    expect(r.exact).toHaveLength(0)
    expect(r.possible.map((e) => e.ref)).toEqual(['event:1'])
  })
  it('does not flag a different match at the same event', () => {
    const r = findDuplicates({ eventName: 'Shanghai Masters final', date: '2026-10-20', players: ['Demo Player A', 'Demo Player Z'] }, existing)
    expect(r.exact).toHaveLength(0)
    expect(r.possible).toHaveLength(0)
  })
  it('covers a multi-day event up to its last day', () => {
    const rows: Existing[] = [{ kind: 'result', ref: 'event:2', eventName: 'World Championship', date: '2026-04-18', dateTo: '2026-05-04', players: ['X', 'Y'] }]
    expect(findDuplicates({ eventName: 'World Championship', date: '2026-05-04', players: ['Y', 'X'] }, rows).exact).toHaveLength(1)
    expect(findDuplicates({ eventName: 'World Championship', date: '2026-05-07', players: ['Y', 'X'] }, rows).exact).toHaveLength(0)
  })
})
