/**
 * Trust levels decide how closely a moderator checks a submission. They never
 * publish anything: every submission is queued for a moderator at every level.
 * Thresholds are PLACEHOLDERS for Damon to set.
 */
export const TRUST_THRESHOLDS = { minAccepted: 10, maxRejectRate: 0.1 } as const

export type TrustLevel = 'new' | 'trusted'
export type ReviewDepth = 'full-check' | 'spot-check'

export function trustLevel(accepted: number, rejected: number): TrustLevel {
  const total = accepted + rejected
  if (accepted < TRUST_THRESHOLDS.minAccepted || total === 0) return 'new'
  return rejected / total <= TRUST_THRESHOLDS.maxRejectRate ? 'trusted' : 'new'
}

/** New contributors get a full source check; trusted ones a spot check. Both stay queued. */
export function reviewDepth(level: TrustLevel): ReviewDepth {
  return level === 'trusted' ? 'spot-check' : 'full-check'
}

/** Count change for a contributor when a submission moves between statuses. */
export function countDelta(before: string | undefined, after: string): { accepted: number; rejected: number } {
  const d = { accepted: 0, rejected: 0 }
  if (before === after) return d
  if (before === 'accepted') d.accepted -= 1
  if (before === 'rejected') d.rejected -= 1
  if (after === 'accepted') d.accepted += 1
  if (after === 'rejected') d.rejected += 1
  return d
}
