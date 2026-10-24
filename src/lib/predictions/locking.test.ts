import { describe, expect, it } from 'vitest'

import { assertUnlockedUpdate, shouldCreatePrediction } from './locking'

describe('prediction locking', () => {
  const locked = {
    locked: true,
    probabilities: { outcomes: [{ id: 'a', probability: 0.6 }] },
    predictedScore: { unit: 'frames' },
    ratingsUsed: [{ personId: 'a', rating: 1500 }],
    model: 1,
    fixture: 4,
    lockedAt: '2026-11-01T12:00:00.000Z',
    notes: 'Fictional.',
  }

  it('refuses to change probabilities, unlock, or retarget a locked prediction', () => {
    expect(() => assertUnlockedUpdate(locked, { ...locked, notes: 'Editor note.' })).not.toThrow()
    expect(() => assertUnlockedUpdate(locked, { ...locked, probabilities: { outcomes: [] } })).toThrow(/locked prediction/)
    expect(() => assertUnlockedUpdate(locked, { ...locked, locked: false })).toThrow(/locked prediction/)
    expect(() => assertUnlockedUpdate(locked, { ...locked, model: 2 })).toThrow(/locked prediction/)
  })

  it('allows a full write when the row was not locked, and will not overwrite any existing row', () => {
    expect(() => assertUnlockedUpdate({ ...locked, locked: false }, { ...locked, locked: false, probabilities: { outcomes: [] } })).not.toThrow()
    expect(shouldCreatePrediction(null)).toBe(true)
    expect(shouldCreatePrediction({ locked: true })).toBe(false)
    expect(shouldCreatePrediction({ locked: false })).toBe(false)
  })
})
