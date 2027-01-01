import { describe, expect, it } from 'vitest'

import { calibrationSlope, pairedMeanDifference, reliability, summarise } from './stats'

describe('research stats', () => {
  it('scores a two-way coin at log loss ln(2) and Brier 0.5', () => {
    const rows = [
      { probabilities: [0.5, 0.5], actualIndex: 0 },
      { probabilities: [0.5, 0.5], actualIndex: 1 },
    ]
    const metrics = summarise(rows)
    expect(metrics.n).toBe(2)
    expect(metrics.logLoss).toBeCloseTo(Math.log(2), 10)
    expect(metrics.brier).toBeCloseTo(0.5, 10)
    expect(metrics.accuracy).toBe(0)
  })

  it('recovers a calibration slope near 1 on perfectly calibrated draws', () => {
    const probabilities = [0.2, 0.2, 0.2, 0.2, 0.2, 0.8, 0.8, 0.8, 0.8, 0.8]
    const labels = [0, 0, 0, 0, 1, 1, 1, 1, 1, 0]
    const fit = calibrationSlope(probabilities, labels)
    expect(fit.slope).toBeGreaterThan(0.7)
    expect(fit.slope).toBeLessThan(1.3)
  })

  it('puts a paired bootstrap interval around a constant difference', () => {
    const left = [0.4, 0.5, 0.6, 0.7]
    const right = [0.3, 0.4, 0.5, 0.6]
    const interval = pairedMeanDifference(left, right, 200, 1)
    expect(interval.estimate).toBeCloseTo(0.1, 10)
    expect(interval.low).toBeCloseTo(0.1, 10)
    expect(interval.high).toBeCloseTo(0.1, 10)
  })

  it('builds reliability bins from favourite hits', () => {
    const bins = reliability([
      { predicted: 0.55, hit: 1 },
      { predicted: 0.56, hit: 0 },
      { predicted: 0.72, hit: 1 },
    ])
    expect(bins[5].count).toBe(2)
    expect(bins[5].observed).toBeCloseTo(0.5, 10)
    expect(bins[7].count).toBe(1)
  })
})
