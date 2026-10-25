import type { MovementLabel } from './types'

export type Movement = {
  movement: number | null
  movementLabel: MovementLabel
}

/**
 * Rank delta against an earlier snapshot.
 * Positive movement means the person climbed (a worse previous rank number).
 * `hasPreviousSnapshot` is false when that snapshot has no ranked rows at all.
 */
export function calculateMovement(
  rank: number | null,
  previousRank: number | undefined,
  hasPreviousSnapshot: boolean,
): Movement {
  if (rank == null) return { movement: null, movementLabel: 'unranked' }
  if (!hasPreviousSnapshot || previousRank == null) return { movement: null, movementLabel: 'new' }
  const movement = previousRank - rank
  if (movement === 0) return { movement: 0, movementLabel: 'unchanged' }
  return { movement, movementLabel: movement > 0 ? 'up' : 'down' }
}

/** Inverse of `calculateMovement`, used to animate a row from its earlier place. */
export function previousRankFromMovement(
  rank: number | null,
  movement: number | null,
  label: string,
): number | null {
  if (rank == null || label === 'new' || label === 'unranked') return null
  if (movement == null) return rank
  return rank + movement
}
