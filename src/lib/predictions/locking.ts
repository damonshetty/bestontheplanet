import { fingerprint } from '../scoring/fingerprint'

const LOCKED_FIELDS = ['probabilities', 'predictedScore', 'ratingsUsed', 'model', 'fixture', 'lockedAt'] as const

function sameValue(left: unknown, right: unknown): boolean {
  return fingerprint(left ?? null) === fingerprint(right ?? null)
}

/** True when a locked row's forecast payload would change, or when a caller tries to unlock it. */
export function lockedPayloadChanged(original: Record<string, unknown>, next: Record<string, unknown>): boolean {
  if (next.locked === false) return true
  return LOCKED_FIELDS.some((key) => !sameValue(original[key], next[key]))
}

export function assertUnlockedUpdate(
  original: Record<string, unknown> | null | undefined,
  next: Record<string, unknown>,
): void {
  if (!original || original.locked !== true) return
  if (lockedPayloadChanged(original, next)) {
    throw new Error('A locked prediction cannot be changed.')
  }
}

/** The generator inserts a missing row and leaves an existing one alone, locked or not. */
export function shouldCreatePrediction(existing: { locked?: boolean | null } | null | undefined): boolean {
  return existing == null
}
