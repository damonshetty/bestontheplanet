import { describe, expect, it } from 'vitest'

import { diffSnapshots, draftPost, risersAndFallers, type SnapRow } from './diff'

const before: SnapRow[] = [
  { personCode: 'A', name: 'Alpha', slug: 'a', rank: 1, score: 90 },
  { personCode: 'B', name: 'Bravo', slug: 'b', rank: 2, score: 80 },
  { personCode: 'C', name: 'Charlie', slug: 'c', rank: 3, score: 70 },
  { personCode: 'D', name: 'Delta', slug: 'd', rank: 4, score: 60 },
]

// A test event is logged: Delta wins it, Echo enters, Bravo drops off the list.
const after: SnapRow[] = [
  { personCode: 'D', name: 'Delta', slug: 'd', rank: 1, score: 95 },
  { personCode: 'A', name: 'Alpha', slug: 'a', rank: 2, score: 88 },
  { personCode: 'E', name: 'Echo', slug: 'e', rank: 3, score: 75 },
  { personCode: 'C', name: 'Charlie', slug: 'c', rank: 4, score: 70 },
]

describe('weekly risers and fallers', () => {
  it('the risers and fallers lists match the snapshot diff exactly', () => {
    const movers = diffSnapshots(before, after)
    const lists = risersAndFallers(movers)
    // Expected straight from the two lists: rank before minus rank after, for players on both.
    const expected = before
      .map((old) => ({ code: old.personCode, now: after.find((row) => row.personCode === old.personCode) }))
      .filter((pair) => pair.now)
      .map((pair) => ({ code: pair.code, change: (before.find((b) => b.personCode === pair.code)?.rank as number) - (pair.now?.rank as number) }))
    const expectedRisers = expected.filter((e) => e.change > 0).sort((a, b) => b.change - a.change)
    const expectedFallers = expected.filter((e) => e.change < 0).sort((a, b) => a.change - b.change)
    expect(lists.risers.map((m) => [m.personCode, m.change])).toEqual(expectedRisers.map((e) => [e.code, e.change]))
    expect(lists.fallers.map((m) => [m.personCode, m.change])).toEqual(expectedFallers.map((e) => [e.code, e.change]))
    expect(lists.risers.map((m) => m.personCode)).toEqual(['D'])
    expect(lists.fallers.map((m) => m.personCode)).toEqual(['A', 'C'])
    expect(lists.entered.map((m) => m.personCode)).toEqual(['E'])
    expect(lists.left.map((m) => m.personCode)).toEqual(['B'])
    expect(movers.find((m) => m.personCode === 'D')?.scoreChange).toBe(35)
  })
  it('reports nobody when nothing moved', () => {
    const lists = risersAndFallers(diffSnapshots(before, before))
    expect(lists).toEqual({ risers: [], fallers: [], entered: [], left: [] })
  })
  it('writes a short draft post', () => {
    const text = draftPost('Snooker', '2026-10-24', risersAndFallers(diffSnapshots(before, after)))
    expect(text).toContain('Up: Delta ▲3 (now 1)')
    expect(text).toContain('New: Echo (3)')
    expect(text).not.toContain('Bravo')
    expect(text).toContain('As of 2026-10-24.')
    expect(draftPost('Snooker', '2026-10-24', risersAndFallers(diffSnapshots(before, after)), 'https://bestontheplanet.org/snooker')).toContain('Source: https://bestontheplanet.org/snooker')
  })
})
