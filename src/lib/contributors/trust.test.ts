import { describe, expect, it } from 'vitest'

import { AUTO_PUBLISH_SUBMISSIONS } from '../settings'
import { countDelta, reviewDepth, trustLevel } from './trust'

describe('contributor trust', () => {
  it('starts everyone as new with a full check', () => {
    expect(trustLevel(0, 0)).toBe('new')
    expect(reviewDepth(trustLevel(9, 0))).toBe('full-check')
  })
  it('trusts after 10 accepted with at most 10% rejected', () => {
    expect(trustLevel(10, 0)).toBe('trusted')
    expect(trustLevel(18, 2)).toBe('trusted')
    expect(trustLevel(18, 3)).toBe('new')
    expect(reviewDepth('trusted')).toBe('spot-check')
  })
  it('never auto-publishes, whatever the trust level', () => {
    expect(AUTO_PUBLISH_SUBMISSIONS).toBe(false)
  })
  it('moves counts when a status changes, and undoes them on reversal', () => {
    expect(countDelta('queued', 'accepted')).toEqual({ accepted: 1, rejected: 0 })
    expect(countDelta('accepted', 'rejected')).toEqual({ accepted: -1, rejected: 1 })
    expect(countDelta('rejected', 'queued')).toEqual({ accepted: 0, rejected: -1 })
    expect(countDelta('accepted', 'accepted')).toEqual({ accepted: 0, rejected: 0 })
  })
})
