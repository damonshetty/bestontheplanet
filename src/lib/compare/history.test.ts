import { describe, expect, it } from 'vitest'

import { pickFreshest } from '../snapshots'
import { collapseHistory } from './history'

describe('rating history', () => {
  it('keeps the latest snapshot on a repeated date and carries the band', () => {
    const points = collapseHistory([
      {
        id: 1,
        asOf: '2026-10-24',
        computedAt: '2026-10-24T09:00:00.000Z',
        row: { rank: 1, score: 10, elo: 1500, ratingLow: null, ratingHigh: null, ratingDeviation: null },
      },
      {
        id: 4,
        asOf: '2026-10-24',
        computedAt: '2026-10-25T09:00:00.000Z',
        row: { rank: 1, score: 12, elo: 1540, ratingLow: 1460, ratingHigh: 1620, ratingDeviation: 40 },
      },
      {
        id: 2,
        asOf: '2026-09-01',
        computedAt: '2026-09-01T09:00:00.000Z',
        row: { rank: 2, score: 9, elo: 1480, ratingLow: 1300, ratingHigh: 1660, ratingDeviation: 90 },
      },
    ])
    expect(points.map((point) => point.asOf)).toEqual(['2026-09-01', '2026-10-24'])
    expect(points[1]).toMatchObject({ elo: 1540, ratingLow: 1460, ratingHigh: 1620, ratingDeviation: 40 })
    expect(
      pickFreshest([
        { asOf: '2026-10-24', computedAt: '2026-10-24T09:00:00.000Z', id: 1 },
        { asOf: '2026-10-24', computedAt: '2026-10-25T09:00:00.000Z', id: 4 },
        { asOf: '2026-09-01', computedAt: '2026-09-01T09:00:00.000Z', id: 2 },
      ])?.id,
    ).toBe(4)
  })
})
