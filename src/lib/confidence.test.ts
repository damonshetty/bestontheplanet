import { describe, expect, it } from 'vitest'

import { confidenceFromDeviation } from './confidence'

describe('confidenceFromDeviation', () => {
  it('treats a missing or unusable deviation as unknown', () => {
    expect(confidenceFromDeviation(null)).toBeNull()
    expect(confidenceFromDeviation(Number.NaN)).toBeNull()
    expect(confidenceFromDeviation(-1)).toBeNull()
  })

  it('fills the meter from the published cap of 350', () => {
    expect(confidenceFromDeviation(0)).toMatchObject({ level: 'high', label: 'High', percent: 100 })
    expect(confidenceFromDeviation(105)).toMatchObject({ level: 'high', percent: 70 })
    expect(confidenceFromDeviation(107)).toMatchObject({ level: 'fair', percent: 69 })
    expect(confidenceFromDeviation(210)).toMatchObject({ level: 'fair', percent: 40 })
    expect(confidenceFromDeviation(212)).toMatchObject({ level: 'low', percent: 39 })
    expect(confidenceFromDeviation(350)).toMatchObject({ level: 'low', label: 'Low', percent: 0 })
    expect(confidenceFromDeviation(900)).toMatchObject({ level: 'low', percent: 0 })
  })

  it('uses a caller cap when the method publishes a different one', () => {
    expect(confidenceFromDeviation(50, 100)).toMatchObject({ level: 'fair', percent: 50 })
  })
})
