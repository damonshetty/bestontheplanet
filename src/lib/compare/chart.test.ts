import { describe, expect, it } from 'vitest'

import { buildOverlay } from './chart'

describe('compare chart', () => {
  it('draws a band only where both ends exist and keeps the scale outside that band', () => {
    const overlay = buildOverlay([
      {
        key: 'a',
        points: [
          { asOf: '2026-09-01', elo: 1520, ratingLow: 1400, ratingHigh: 1640 },
          { asOf: '2026-10-24', elo: 1560, ratingLow: 1480, ratingHigh: 1640 },
        ],
      },
      {
        key: 'b',
        points: [
          { asOf: '2026-09-01', elo: 1490, ratingLow: null, ratingHigh: null },
          { asOf: '2026-10-24', elo: 1470, ratingLow: null, ratingHigh: 1600 },
        ],
      },
    ])
    expect(overlay).not.toBeNull()
    if (!overlay) return
    expect(overlay.dates).toEqual(['2026-09-01', '2026-10-24'])
    expect(overlay.bands.map((band) => band.key)).toEqual(['a#0'])
    expect(overlay.bands[0].d.endsWith('Z')).toBe(true)
    expect(overlay.lines.find((line) => line.key === 'b')?.d.startsWith('M')).toBe(true)
    expect(overlay.low).toBeLessThan(1400)
    expect(overlay.high).toBeGreaterThan(1640)
  })

  it('returns nothing when no rating is stored', () => {
    expect(buildOverlay([{ key: 'a', points: [{ asOf: '2026-10-24', elo: null, ratingLow: null, ratingHigh: null }] }])).toBeNull()
  })
})
