import { describe, expect, it } from 'vitest'

import { calibrationPoints, cumulativeAccuracy } from './accuracy'

describe('prediction charts', () => {
  it('builds a running hit rate in date order', () => {
    const series = cumulativeAccuracy([
      { date: '2026-06-01', label: 'Later', correct: false },
      { date: '2026-03-01', label: 'Earlier', correct: true },
      { date: '2026-06-01', label: 'Also', correct: true },
    ])
    expect(series.map((point) => point.label)).toEqual(['Earlier', 'Also', 'Later'])
    expect(series.map((point) => point.cumulative)).toEqual([1, 1, 2 / 3])
    expect(series[2].n).toBe(3)
  })

  it('drops empty calibration bins', () => {
    const points = calibrationPoints([
      { label: '0.5–0.6', lower: 0.5, upper: 0.6, count: 4, meanPredicted: 0.55, observed: 0.5 },
      { label: '0.6–0.7', lower: 0.6, upper: 0.7, count: 0, meanPredicted: null, observed: null },
    ])
    expect(points).toEqual([{ label: '0.5–0.6', predicted: 0.55, observed: 0.5, count: 4 }])
  })
})
