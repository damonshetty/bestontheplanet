import { describe, expect, it } from 'vitest'

import {
  BRIER_ALERT_MARGIN,
  PSI_SHARE_FLOOR,
  assignBin,
  brierWorseThanBaseline,
  categoricalBinCounts,
  inclusiveStart,
  numericBinCounts,
  populationStability,
  psiBand,
  PSI_RECENT_MINIMUM,
  psiShouldAlert,
  quantileEdges,
  rollingMean,
} from './metrics'

describe('population stability index', () => {
  it('is zero when the two windows have the same shares', () => {
    expect(populationStability([40, 60], [40, 60])).toBe(0)
    expect(populationStability([40, 60], [80, 120])).toBe(0)
  })

  it('matches the hand expansion for a swap of 90/10 and 10/90', () => {
    // (0.1 - 0.9) * ln(0.1 / 0.9) + (0.9 - 0.1) * ln(0.9 / 0.1) = 1.6 * ln(9)
    expect(populationStability([90, 10], [10, 90])).toBeCloseTo(1.6 * Math.log(9), 12)
    expect(psiBand(1.6 * Math.log(9))).toBe('shift')
  })

  it('floors an empty bin at 0.0001 before the logarithm', () => {
    const floor = PSI_SHARE_FLOOR
    const expected = (floor - 1) * Math.log(floor) + (1 - floor) * Math.log(1 / floor)
    expect(populationStability([100, 0], [0, 100])).toBeCloseTo(expected, 12)
  })

  it('cuts decile edges on a sorted sample and drops a repeated cut', () => {
    expect(quantileEdges([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 5)).toEqual([3, 5, 7, 9])
    expect(assignBin(1, [3, 5, 7, 9])).toBe(0)
    expect(assignBin(3, [3, 5, 7, 9])).toBe(1)
    expect(assignBin(8.9, [3, 5, 7, 9])).toBe(3)
    expect(assignBin(9, [3, 5, 7, 9])).toBe(4)
    expect(assignBin(10, [3, 5, 7, 9])).toBe(4)
    expect(quantileEdges([5, 5, 5, 5], 4)).toEqual([5])
    const tied = numericBinCounts([5, 5, 5], [5, 5])
    expect(tied.reference).toEqual([0, 3])
    expect(tied.recent).toEqual([0, 2])
    expect(populationStability(tied.reference, tied.recent)).toBe(0)
  })

  it('counts categories by sorted key', () => {
    const bins = categoricalBinCounts(['t20', 'odi', 't20'], ['test'])
    expect(bins.keys).toEqual(['odi', 't20', 'test'])
    expect(bins.reference).toEqual([1, 2, 0])
    expect(bins.recent).toEqual([0, 0, 1])
  })

  it('uses the usual 0.10 and 0.25 bands, and withholds an alert below 30 rows', () => {
    expect(psiBand(0.099)).toBe('stable')
    expect(psiBand(0.1)).toBe('moderate')
    expect(psiBand(0.249)).toBe('moderate')
    expect(psiBand(0.25)).toBe('shift')
    expect(PSI_RECENT_MINIMUM.cricket).toBe(30)
    expect(PSI_RECENT_MINIMUM.chess).toBe(200)
    expect(psiShouldAlert({ psi: 0.25, referenceCount: 30, recentCount: 30 })).toBe(true)
    expect(psiShouldAlert({ psi: 0.249, referenceCount: 100, recentCount: 100 })).toBe(false)
    expect(psiShouldAlert({ psi: 4, referenceCount: 1000, recentCount: 29 })).toBe(false)
    expect(psiShouldAlert({ psi: null, referenceCount: 100, recentCount: 100 })).toBe(false)
    expect(psiShouldAlert({ psi: 4, referenceCount: 1643, recentCount: 199, minimumRecent: 200 })).toBe(false)
    expect(psiShouldAlert({ psi: 4, referenceCount: 1643, recentCount: 50, minimumRecent: PSI_RECENT_MINIMUM.chess })).toBe(false)
    expect(psiShouldAlert({ psi: 0.25, referenceCount: 1643, recentCount: 200, minimumRecent: 200 })).toBe(true)
    expect(psiShouldAlert({ psi: 0.249, referenceCount: 1643, recentCount: 200, minimumRecent: 200 })).toBe(false)
  })

  it('cuts deciles from the reference sample and leaves those cuts unchanged for the recent sample', () => {
    const reference = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
    const recent = [100, 100, 100]
    const bins = numericBinCounts(reference, recent, 5)
    expect(bins.edges).toEqual(quantileEdges([...reference].sort((left, right) => left - right), 5))
    expect(bins.edges).toEqual([3, 5, 7, 9])
    expect(bins.recent).toEqual([0, 0, 0, 0, 3])
    expect(bins.recent.reduce((sum, count) => sum + count, 0)).toBe(recent.length)
  })
})

describe('rolling Brier', () => {
  it('averages the tail and marks a short window incomplete', () => {
    expect(rollingMean([0.2, 0.4, 0.6], 2)).toEqual({ counted: 2, complete: true, mean: 0.5 })
    const shortWindow = rollingMean([0.2, 0.4, 0.6], 30)
    expect(shortWindow.counted).toBe(3)
    expect(shortWindow.complete).toBe(false)
    expect(shortWindow.mean).toBeCloseTo(0.4, 12)
    expect(rollingMean([], 90)).toEqual({ counted: 0, complete: false, mean: null })
  })

  it('alerts only when a complete window is strictly worse than the baseline by 0.05', () => {
    expect(BRIER_ALERT_MARGIN).toBe(0.05)
    expect(brierWorseThanBaseline({ mean: 0.52, complete: true, baseline: 0.46 })).toBe(true)
    expect(brierWorseThanBaseline({ mean: 0.51, complete: true, baseline: 0.46 })).toBe(false)
    expect(brierWorseThanBaseline({ mean: 0.9, complete: false, baseline: 0.46 })).toBe(false)
    expect(brierWorseThanBaseline({ mean: 0.9, complete: true, baseline: null })).toBe(false)
  })

  it('counts a 90-day window back from the file end, including both ends', () => {
    expect(inclusiveStart('2026-12-01', 90)).toBe('2026-09-03')
    expect(inclusiveStart('2026-10-25', 90)).toBe('2026-07-28')
  })
})
