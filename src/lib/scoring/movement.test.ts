import { describe, expect, it } from 'vitest'

import { calculateMovement, previousRankFromMovement } from './movement'

describe('calculateMovement', () => {
  it('climbs when the previous weekly rank was worse', () => {
    expect(calculateMovement(1, 4, true)).toEqual({ movement: 3, movementLabel: 'up' })
  })

  it('falls when the previous weekly rank was better', () => {
    expect(calculateMovement(5, 2, true)).toEqual({ movement: -3, movementLabel: 'down' })
  })

  it('holds when the rank is unchanged', () => {
    expect(calculateMovement(2, 2, true)).toEqual({ movement: 0, movementLabel: 'unchanged' })
  })

  it('is new when the person was absent from the previous snapshot', () => {
    expect(calculateMovement(3, undefined, true)).toEqual({ movement: null, movementLabel: 'new' })
  })

  it('is new when there is no previous snapshot', () => {
    expect(calculateMovement(1, 8, false)).toEqual({ movement: null, movementLabel: 'new' })
  })

  it('is unranked when the current list gives no place', () => {
    expect(calculateMovement(null, 2, true)).toEqual({ movement: null, movementLabel: 'unranked' })
  })
})

describe('previousRankFromMovement', () => {
  it('rebuilds the earlier place from the stored delta', () => {
    expect(previousRankFromMovement(1, 3, 'up')).toBe(4)
    expect(previousRankFromMovement(5, -2, 'down')).toBe(3)
    expect(previousRankFromMovement(2, 0, 'unchanged')).toBe(2)
  })

  it('has no earlier place for a new or unranked row', () => {
    expect(previousRankFromMovement(1, null, 'new')).toBeNull()
    expect(previousRankFromMovement(null, null, 'unranked')).toBeNull()
  })
})
