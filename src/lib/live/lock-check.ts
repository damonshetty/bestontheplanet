import type { LichessRoundInfo } from './lichess'
import type { LiveFixture, LiveTrack } from './types'

/** Fetch pairings for rounds that start within this window. */
export const LOCK_LOOKAHEAD_MS = 4 * 60 * 60 * 1000
/** Rounds inside this window are fetched first, when Swiss pairings often appear. */
export const LOCK_IMMINENT_MS = 30 * 60 * 1000
/** After this delay a missing Lichess round can be treated as cancelled. */
export const VOID_AFTER_MS = 12 * 60 * 60 * 1000

export type ScheduledRound = LichessRoundInfo & {
  tourId: string
  tourName: string
}

export function pendingChessScores(track: LiveTrack, now: string): LiveFixture[] {
  const scored = new Set(track.evaluations.map((evaluation) => evaluation.fixtureId))
  const nowMs = Date.parse(now)
  return track.fixtures.filter((fixture) => {
    if (fixture.sport !== 'chess' || fixture.status !== 'scheduled') return false
    if (scored.has(fixture.id)) return false
    if (!track.predictions.some((prediction) => prediction.fixtureId === fixture.id && prediction.locked)) return false
    const start = Date.parse(fixture.startsAt)
    return Number.isFinite(start) && start <= nowMs
  })
}

export function approachingRounds(rounds: ScheduledRound[], now: string, lookaheadMs = LOCK_LOOKAHEAD_MS): ScheduledRound[] {
  const nowMs = Date.parse(now)
  return rounds
    .filter((round) => {
      if (!round.id || round.startsAt == null || round.finished) return false
      return round.startsAt > nowMs && round.startsAt - nowMs <= lookaheadMs
    })
    .sort((left, right) => {
      const leftStart = left.startsAt ?? 0
      const rightStart = right.startsAt ?? 0
      const leftImminent = leftStart - nowMs <= LOCK_IMMINENT_MS ? 0 : 1
      const rightImminent = rightStart - nowMs <= LOCK_IMMINENT_MS ? 0 : 1
      return leftImminent - rightImminent || leftStart - rightStart
    })
}

export function lockCheckNeeded(input: { approaching: ScheduledRound[]; pendingScores: LiveFixture[] }): boolean {
  return input.approaching.length > 0 || input.pendingScores.length > 0
}

export function shouldVoidMissingRound(fixture: LiveFixture, now: string): boolean {
  const start = Date.parse(fixture.startsAt)
  const nowMs = Date.parse(now)
  return Number.isFinite(start) && Number.isFinite(nowMs) && nowMs - start >= VOID_AFTER_MS
}
