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

describe('spam drops trust', async () => {
  const { trustLevel, spamDelta, PUBLIC_CONTRIBUTOR_FIELDS } = await import('./trust')
  it('drops a trusted contributor to New after one spam rejection', () => {
    expect(trustLevel(50, 0)).toBe('trusted')
    expect(trustLevel(50, 1, 1)).toBe('new')
  })
  it('counts spam only while rejected and marked', () => {
    expect(spamDelta({ status: 'queued' }, { status: 'rejected', rejectedAsSpam: true })).toBe(1)
    expect(spamDelta({ status: 'queued' }, { status: 'rejected', rejectedAsSpam: false })).toBe(0)
    expect(spamDelta({ status: 'rejected', rejectedAsSpam: true }, { status: 'accepted', rejectedAsSpam: true })).toBe(-1)
    expect(spamDelta({ status: 'queued', rejectedAsSpam: true }, { status: 'queued', rejectedAsSpam: true })).toBe(0)
  })
  it('never exposes the trust level publicly', () => {
    expect(Object.keys(PUBLIC_CONTRIBUTOR_FIELDS)).not.toContain('trustLevel')
    expect(Object.keys(PUBLIC_CONTRIBUTOR_FIELDS)).not.toContain('spamCount')
  })
})
