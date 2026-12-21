import { describe, expect, it } from 'vitest'

import { calibrationBuckets } from './metrics'
import {
  applyTemperature,
  earlierMatchIds,
  expectedCalibrationError,
  fitIsotonic,
  fitPlatt,
  fitTemperature,
  lcg,
  numericMarginMet,
  pairedBootstrapGain,
  percentileType7,
  predictIsotonic,
  predictPlatt,
  sigmoid,
  walkForwardCalibrate,
  type CalibrationMatch,
} from './calibration'

describe('Platt scaling', () => {
  it('recovers the two-group logistic on the logit', () => {
    // Ten matches at 0.3 with two outcomes of class 0, and ten at 0.7 with eight.
    // The saturated fit hits those rates: a = 0 and b = log(4) / log(7/3).
    const probabilities: number[] = []
    const labels: number[] = []
    for (let index = 0; index < 10; index += 1) {
      probabilities.push(0.3)
      labels.push(index < 2 ? 1 : 0)
    }
    for (let index = 0; index < 10; index += 1) {
      probabilities.push(0.7)
      labels.push(index < 8 ? 1 : 0)
    }
    const model = fitPlatt(probabilities, labels)
    const expectedSlope = Math.log(4) / Math.log(7 / 3)
    expect(model.a).toBeCloseTo(0, 8)
    expect(model.b).toBeCloseTo(expectedSlope, 8)
    expect(predictPlatt(model, 0.3)).toBeCloseTo(0.2, 8)
    expect(predictPlatt(model, 0.7)).toBeCloseTo(0.8, 8)
    expect(sigmoid(0)).toBeCloseTo(0.5, 12)
  })
})

describe('isotonic regression', () => {
  it('pools the adjacent violation and interpolates the knots', () => {
    // Sorted (0.2, 1), (0.4, 0), (0.6, 1). The first pair violates order,
    // so those two knots become 0.5. The third knot stays 1.
    const model = fitIsotonic([0.2, 0.4, 0.6], [1, 0, 1])
    expect(model.x).toEqual([0.2, 0.4, 0.6])
    expect(model.y).toEqual([0.5, 0.5, 1])
    expect(predictIsotonic(model, 0.2)).toBe(0.5)
    expect(predictIsotonic(model, 0.3)).toBe(0.5)
    expect(predictIsotonic(model, 0.5)).toBe(0.75)
    expect(predictIsotonic(model, 0.1)).toBe(0.5)
    expect(predictIsotonic(model, 0.9)).toBe(1)
  })

  it('averages duplicate probabilities before pooling', () => {
    const model = fitIsotonic([0.2, 0.8, 0.2], [0, 1, 1])
    expect(model.x).toEqual([0.2, 0.8])
    expect(model.y).toEqual([0.5, 1])
    expect(predictIsotonic(model, 0.2)).toBe(0.5)
    expect(predictIsotonic(model, 0.5)).toBe(0.75)
    expect(predictIsotonic(model, 0.8)).toBe(1)
  })
})

describe('temperature scaling', () => {
  it('sets one temperature so a repeated probability matches the outcome rate', () => {
    // Five identical forecasts of [0.8, 0.2], three of them class 0.
    // T = logit(0.8) / logit(0.6) = log(4) / log(1.5), and the calibrated
    // probability of class 0 is 3/5.
    const rows = [
      { probabilities: [0.8, 0.2], actualIndex: 0 },
      { probabilities: [0.8, 0.2], actualIndex: 0 },
      { probabilities: [0.8, 0.2], actualIndex: 0 },
      { probabilities: [0.8, 0.2], actualIndex: 1 },
      { probabilities: [0.8, 0.2], actualIndex: 1 },
    ]
    const temperature = fitTemperature(rows)
    expect(temperature).toBeCloseTo(Math.log(4) / Math.log(1.5), 6)
    const calibrated = applyTemperature([0.8, 0.2], temperature)
    expect(calibrated[0]).toBeCloseTo(0.6, 6)
    expect(calibrated[0] + calibrated[1]).toBeCloseTo(1, 12)
  })

  it('leaves an interior vector unchanged at temperature 1', () => {
    const probabilities = [0.2, 0.5, 0.3]
    const calibrated = applyTemperature(probabilities, 1)
    expect(calibrated[0]).toBeCloseTo(0.2, 12)
    expect(calibrated[1]).toBeCloseTo(0.5, 12)
    expect(calibrated[2]).toBeCloseTo(0.3, 12)
  })
})

describe('expected calibration error', () => {
  it('weights the absolute gap of each equal-width bin by its count', () => {
    // Favourite 0.85 twice (one hit) and 0.55 once (a hit).
    // ECE = (2/3) * |0.5 - 0.85| + (1/3) * |1 - 0.55| = 1.15 / 3.
    const buckets = calibrationBuckets([
      { predicted: 0.85, hit: 1 },
      { predicted: 0.85, hit: 0 },
      { predicted: 0.55, hit: 1 },
    ])
    expect(buckets).toHaveLength(10)
    expect(buckets[5].count).toBe(1)
    expect(buckets[8].count).toBe(2)
    expect(expectedCalibrationError(buckets)).toBeCloseTo(1.15 / 3, 12)
    expect(expectedCalibrationError(calibrationBuckets([]))).toBeNull()
  })
})

describe('margin and bootstrap', () => {
  it('uses the 0.01 rule on at least two matches', () => {
    expect(numericMarginMet(0.01, 2)).toBe(true)
    expect(numericMarginMet(0.01 - 1e-12, 2)).toBe(false)
    expect(numericMarginMet(0.02, 1)).toBe(false)
    expect(numericMarginMet(-0.02, 10)).toBe(false)
  })

  it('keeps a constant paired difference inside the percentile interval', () => {
    const gain = pairedBootstrapGain([0.5], [0.2], { replicates: 20, seed: 20261206 })
    expect(gain.gain).toBeCloseTo(0.3, 12)
    expect(gain.low).toBeCloseTo(0.3, 12)
    expect(gain.high).toBeCloseTo(0.3, 12)
    expect(percentileType7([1, 2, 3, 4], 0.5)).toBe(2.5)
    const once = lcg(20261206)
    const again = lcg(20261206)
    expect(once()).toBe(again())
  })
})

describe('walk-forward leakage', () => {
  // a is class 1 at 0.25. b is class 0 at 0.75. The isotonic map is the line
  // between those knots, so 0.5 maps to 0.5. d is the same day as c and would
  // move that point to 0.75 if its outcome were allowed into c's fit.
  const matches: CalibrationMatch[] = [
    { id: 'a', date: '2024-01-01', probabilities: [0.25, 0.75], actualIndex: 1 },
    { id: 'b', date: '2024-01-02', probabilities: [0.75, 0.25], actualIndex: 0 },
    { id: 'd', date: '2024-01-03', probabilities: [0.25, 0.75], actualIndex: 0 },
    { id: 'c', date: '2024-01-03', probabilities: [0.5, 0.5], actualIndex: 0 },
    { id: 'e', date: '2024-01-04', probabilities: [0.5, 0.5], actualIndex: 0 },
  ]

  it('never trains a match on itself, on the same date, or on a later date', () => {
    const result = walkForwardCalibrate(matches, { minMatches: 2, minPerClass: 1, audit: true })
    expect(result.refitCount).toBe(2)
    expect(result.trainingMatchesAtFirstScore).toBe(2)
    const scored = new Map(result.scored.map((row) => [row.id, row]))
    expect([...scored.keys()].sort()).toEqual(['c', 'd', 'e'])
    expect(scored.get('c')?.trainedOn).toEqual(['a', 'b'])
    expect(scored.get('d')?.trainedOn).toEqual(['a', 'b'])
    expect(scored.get('c')?.isotonic).toEqual([0.5, 0.5])
    expect(scored.get('d')?.isotonic[0]).toBe(1e-15)
    expect(scored.get('e')?.trainedOn).toEqual(['a', 'b', 'c', 'd'])

    const changed = matches.map((match) =>
      match.id === 'e' ? { ...match, probabilities: [0.375, 0.625], actualIndex: 1 } : match,
    )
    const again = walkForwardCalibrate(changed, { minMatches: 2, minPerClass: 1, audit: true })
    const againById = new Map(again.scored.map((row) => [row.id, row]))
    for (const id of ['c', 'd']) {
      expect(againById.get(id)?.platt).toEqual(scored.get(id)?.platt)
      expect(againById.get(id)?.isotonic).toEqual(scored.get(id)?.isotonic)
      expect(againById.get(id)?.temperature).toEqual(scored.get(id)?.temperature)
      expect(againById.get(id)?.champion).toEqual(scored.get(id)?.champion)
    }
    expect(againById.get('e')?.isotonic).not.toEqual(scored.get('e')?.isotonic)
  })

  it('selects earlier dates even when the array is not in date order', () => {
    const rows = [
      { id: 'later', date: '2024-02-02' },
      { id: 'same', date: '2024-02-01' },
      { id: 'target', date: '2024-02-01' },
      { id: 'earlier', date: '2024-01-15' },
    ]
    expect(earlierMatchIds(rows, 2)).toEqual(['earlier'])
    const shuffled = [matches[4], matches[3], matches[1], matches[0], matches[2]]
    const result = walkForwardCalibrate(shuffled, { minMatches: 2, minPerClass: 1, audit: true })
    expect(result.scored.find((row) => row.id === 'c')?.trainedOn).toEqual(['a', 'b'])
    expect(result.scored.find((row) => row.id === 'c')?.isotonic).toEqual([0.5, 0.5])
  })
})
