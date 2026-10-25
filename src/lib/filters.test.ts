import { describe, expect, it } from 'vitest'

import { ageBand, ageOn } from './age'
import { applyRankingFilters } from './filters'

describe('age bands', () => {
  it('counts completed years as of the ranking date', () => {
    expect(ageOn('2001-12-01', '2026-10-24')).toBe(24)
    expect(ageOn('2001-02-14', '2026-10-24')).toBe(25)
    expect(ageBand(24)).toBe('u25')
    expect(ageBand(25)).toBe('25-34')
    expect(ageBand(35)).toBe('35-plus')
  })
})

describe('applyRankingFilters', () => {
  const rows = [
    { name: 'A', nationality: 'Wales', age: 23, movementLabel: 'up' },
    { name: 'B', nationality: 'England', age: 31, movementLabel: 'down' },
    { name: 'C', nationality: 'Wales', age: 40, movementLabel: 'unchanged' },
  ]

  it('filters by country, age band and form together', () => {
    expect(applyRankingFilters(rows, { country: 'Wales', ageBand: '', form: '' }).map((row) => row.name)).toEqual([
      'A',
      'C',
    ])
    expect(applyRankingFilters(rows, { country: '', ageBand: 'u25', form: 'rising' }).map((row) => row.name)).toEqual([
      'A',
    ])
    expect(applyRankingFilters(rows, { country: 'England', ageBand: '35-plus', form: '' })).toEqual([])
  })
})
