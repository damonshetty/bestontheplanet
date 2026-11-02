/**
 * Trust levels decide how closely a moderator checks a submission. They never
 * publish anything: every submission is queued for a moderator at every level.
 * Thresholds are PLACEHOLDERS for Damon to set.
 */
export const TRUST_THRESHOLDS = { minAccepted: 10, maxRejectRate: 0.1 } as const

export type TrustLevel = 'new' | 'trusted'
export type ReviewDepth = 'full-check' | 'spot-check'

/**
 * Any rejected submission marked as spam drops a contributor to New at once,
 * whatever their counts, until an admin sets their spam count back to 0.
 */
export function trustLevel(accepted: number, rejected: number, spam = 0): TrustLevel {
  if (spam > 0) return 'new'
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

type SpamState = { status?: string | null; rejectedAsSpam?: boolean | null } | undefined

/** Spam count change: a submission counts as spam only while it is rejected and marked as spam. */
export function spamDelta(before: SpamState, after: SpamState): number {
  const isSpam = (s: SpamState) => (s?.status === 'rejected' && s.rejectedAsSpam === true ? 1 : 0)
  return isSpam(after) - isSpam(before)
}

/** The only contributor fields any public page may read. No trust level, so there is never a public "trusted" badge. */
export const PUBLIC_CONTRIBUTOR_FIELDS = { displayName: true, acceptedCount: true } as const
