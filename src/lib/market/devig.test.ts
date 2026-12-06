import { describe, expect, it } from 'vitest'

import { proportionalDevig } from './devig'

describe('proportional normalisation', () => {
  it('leaves a fair two-way book unchanged', () => {
    const devig = proportionalDevig([2, 2])
    expect(devig.raw).toEqual([0.5, 0.5])
    expect(devig.probabilities).toEqual([0.5, 0.5])
    expect(devig.overround).toBe(0)
  })

  it('scales 1.8 and 2.1 to 7/13 and 6/13', () => {
    // 1/1.8 = 5/9, 1/2.1 = 10/21, sum = 65/63, overround = 2/63.
    // (5/9) / (65/63) = 7/13. (10/21) / (65/63) = 6/13.
    const devig = proportionalDevig([1.8, 2.1])
    expect(devig.overround).toBeCloseTo(2 / 63, 12)
    expect(devig.probabilities[0]).toBeCloseTo(7 / 13, 12)
    expect(devig.probabilities[1]).toBeCloseTo(6 / 13, 12)
    expect(devig.probabilities[0] + devig.probabilities[1]).toBeCloseTo(1, 12)
  })

  it('treats a draw price as a third outcome in the same sum', () => {
    // Order is side A, draw, side B. 1/2 + 1/3 + 1/4 = 13/12.
    const devig = proportionalDevig([2, 3, 4])
    expect(devig.overround).toBeCloseTo(1 / 12, 12)
    expect(devig.probabilities[0]).toBeCloseTo(6 / 13, 12)
    expect(devig.probabilities[1]).toBeCloseTo(4 / 13, 12)
    expect(devig.probabilities[2]).toBeCloseTo(3 / 13, 12)
  })

  it('rejects a one-outcome book and a price at or below evens', () => {
    expect(() => proportionalDevig([1.5])).toThrow(/at least two/)
    expect(() => proportionalDevig([1, 2])).toThrow(/greater than 1/)
    expect(() => proportionalDevig([Number.NaN, 2])).toThrow(/finite/)
  })
})
