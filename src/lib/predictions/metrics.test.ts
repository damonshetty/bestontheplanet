import { describe, expect, it } from 'vitest'

import { aggregateMetrics, logLoss, multiclassBrier, probabilityBucket, soleAccuracy } from './metrics'

describe('evaluation metrics', () => {
  it('scores a perfect forecast at zero and a coin flip as a tie', () => {
    expect(multiclassBrier([1, 0], 0)).toBe(0)
    expect(logLoss([1, 0], 0)).toBeCloseTo(0, 12)
    expect(soleAccuracy([1, 0], 0)).toBe(1)
    expect(multiclassBrier([0.5, 0.5], 0)).toBeCloseTo(0.5, 12)
    expect(logLoss([0.5, 0.5], 0)).toBeCloseTo(Math.log(2), 12)
    expect(soleAccuracy([0.5, 0.5], 0)).toBe(0)
    expect(multiclassBrier([0.25, 0.75], 1)).toBeCloseTo(0.125, 12)
    expect(soleAccuracy([0.25, 0.75], 1)).toBe(1)
    expect(soleAccuracy([0.25, 0.75], 0)).toBe(0)
  })

  it('builds calibration buckets whose counts add up', () => {
    const summary = aggregateMetrics([
      { probabilities: [0.8, 0.2], actualIndex: 0 },
      { probabilities: [0.8, 0.2], actualIndex: 1 },
      { probabilities: [0.55, 0.45], actualIndex: 0 },
    ])
    expect(summary.counted).toBe(3)
    expect(summary.accuracy).toBeCloseTo(2 / 3, 12)
    expect(summary.brier).toBeGreaterThan(0)
    expect(summary.logLoss).toBeGreaterThan(0)
    const counted = summary.calibration.reduce((sum, bucket) => sum + bucket.count, 0)
    expect(counted).toBe(3)
    expect(probabilityBucket(0.8).label).toBe('0.8–0.9')
    expect(probabilityBucket(1).label).toBe('0.9–1.0')
  })
})