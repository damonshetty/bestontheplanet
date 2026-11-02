import { describe, expect, it } from 'vitest'

import { shownReviews } from './reviews'

describe('config reviewed by', () => {
  const reviews = [
    { reviewerName: 'A. Coach', role: 'County coach', reviewedOn: '2026-09-01T00:00:00Z', reviewedVersion: '0.1.0', creditPublicly: true },
    { reviewerName: 'B. Hidden', reviewedVersion: '0.2.0', creditPublicly: false },
    { reviewerName: ' C. Ref ', reviewedOn: '2026-10-10', reviewedVersion: '0.2.0', creditPublicly: true, note: ' Checked tiers. ' },
  ]
  it('shows only reviewers who agreed to be named, newest first', () => {
    expect(shownReviews(reviews, '0.2.0').map((r) => r.name)).toEqual(['C. Ref', 'A. Coach'])
  })
  it('marks reviews of an older config version', () => {
    const out = shownReviews(reviews, '0.2.0')
    expect(out[0]).toMatchObject({ current: true, note: 'Checked tiers.', date: '2026-10-10' })
    expect(out[1]).toMatchObject({ current: false, version: '0.1.0', role: 'County coach' })
  })
  it('handles none', () => {
    expect(shownReviews(undefined, '1')).toEqual([])
  })
})
