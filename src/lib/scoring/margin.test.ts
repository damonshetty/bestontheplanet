import { describe, expect, it } from 'vitest'

import { marginMultiplier } from './margin'

const config = { enabled: true, alpha: 0.12, cap: 1.5 }

describe('margin of victory', () => {
  it('leaves a missing margin at 1 and grows with a larger margin', () => {
    expect(marginMultiplier(null, config)).toBe(1)
    expect(marginMultiplier(undefined, config)).toBe(1)
    expect(marginMultiplier(0, config)).toBe(1)
    const narrow = marginMultiplier(1, config)
    const wide = marginMultiplier(12, config)
    expect(narrow).toBeGreaterThan(1)
    expect(wide).toBeGreaterThan(narrow)
    expect(marginMultiplier(10_000, config)).toBe(1.5)
  })

  it('stays at 1 when the method has margin switched off', () => {
    expect(marginMultiplier(9, { enabled: false, alpha: 0.5, cap: 3 })).toBe(1)
    expect(marginMultiplier(9, undefined)).toBe(1)
  })
})
