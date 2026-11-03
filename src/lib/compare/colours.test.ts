import { describe, expect, it } from 'vitest'

import { COMPARE_BACKGROUND, COMPARE_COLOURS, contrastRatio } from './colours'

describe('compare colours', () => {
  it('keeps each player colour distinct and at least AA on the page background', () => {
    const strokes = COMPARE_COLOURS.map((colour) => colour.stroke)
    expect(new Set(strokes).size).toBe(strokes.length)
    expect(new Set(COMPARE_COLOURS.map((colour) => colour.dash)).size).toBe(COMPARE_COLOURS.length)
    for (const colour of COMPARE_COLOURS) {
      expect(contrastRatio(colour.stroke, COMPARE_BACKGROUND)).toBeGreaterThanOrEqual(4.5)
    }
  })
})
