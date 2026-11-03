import { describe, expect, it } from 'vitest'

import testData from '../../../data/official-ranks/test-data.json'

import { biggestGap, gapRows, isValidOfficialList } from './gap'
import { OFFICIAL_SPORTS, officialList } from './load'

const rows = [
  { personCode: 'A', name: 'A', slug: 'a', rank: 1 },
  { personCode: 'B', name: 'B', slug: 'b', rank: 2 },
  { personCode: 'C', name: 'C', slug: 'c', rank: null },
  { personCode: 'D', name: 'D', slug: 'd', rank: 3 },
]
const list = { body: 'X', sourceUrl: 'https://x.test', asOf: '2026-10-01', isTest: true, ranks: { A: 4, B: 2 } }

describe('form vs official', () => {
  it('pairs ranks and works out the gap', () => {
    const out = gapRows(rows, list)
    expect(out.map((row) => [row.personCode, row.officialRank, row.gap])).toEqual([
      ['A', 4, 3],
      ['B', 2, 0],
      ['D', null, null],
    ])
    expect(biggestGap(out)?.personCode).toBe('A')
  })
  it('has no biggest gap when everyone agrees', () => {
    expect(biggestGap(gapRows(rows, { ...list, ranks: { A: 1, B: 2, D: 3 } }))).toBeNull()
  })
  it('every official list carries a source URL, an as-of date and the test label', () => {
    for (const sport of OFFICIAL_SPORTS) {
      const loaded = officialList(sport)
      expect(loaded, sport).not.toBeNull()
      expect(loaded?.sourceUrl).toMatch(/^https:\/\//)
      expect(loaded?.asOf).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(loaded?.isTest).toBe(true)
    }
    expect(isValidOfficialList({ ...list, sourceUrl: 'http://x' })).toBe(false)
    expect(Object.keys(testData)).toContain('_note')
  })
})
