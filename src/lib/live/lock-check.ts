import type { LichessRoundInfo } from './lichess'
import type { LiveFixture, LiveTrack } from './types'

/** Fetch pairings for rounds that start within this window. */
export const LOCK_LOOKAHEAD_MS = 4 * 60 * 60 * 1000
/** Rounds inside this window are fetched first, when Swiss pairings often appear. */
export const LOCK_IMMINENT_MS = 30 * 60 * 1000
/** After this delay a missing Lichess round can be treated as cancelled. */
export const VOID_AFTER_MS = 12 * 60 * 60 * 1000
/** Stay in-run for unpaired rounds that start within this window. */
export const RETRY_WINDOW_MS = 35 * 60 * 1000
/** Recheck this long before `startsAt`, while a lock is still allowed. */
export const RETRY_LEAD_MS = 5 * 60 * 1000
/** Do not start a wait unless the round is still at least this far ahead. */
export const RETRY_MIN_AHEAD_MS = 6 * 60 * 1000
/** A single run never sleeps longer than this, so it cannot overlap the next 30-minute tick. */
export const RETRY_MAX_WAIT_MS = 25 * 60 * 1000

export type AwaitingRound = {
  id: string
  startsAt: number
  tourId?: string
  tourName?: string
  finished?: boolean
}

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

export function imminentUnpairedRounds(rounds: AwaitingRound[], nowMs: number): AwaitingRound[] {
  return rounds
    .filter((round) => {
      const ahead = round.startsAt - nowMs
      return Boolean(round.id) && ahead >= RETRY_MIN_AHEAD_MS && ahead <= RETRY_WINDOW_MS
    })
    .sort((left, right) => left.startsAt - right.startsAt)
}

/** Milliseconds to sleep before the next pre-start recheck, or null when no wait is due. */
export function nextRetryWaitMs(rounds: AwaitingRound[], nowMs: number, budgetMs = RETRY_MAX_WAIT_MS): number | null {
  if (budgetMs <= 0) return null
  const imminent = imminentUnpairedRounds(rounds, nowMs)
  const earliest = imminent[0]
  if (!earliest) return null
  const wait = earliest.startsAt - RETRY_LEAD_MS - nowMs
  if (wait <= 0) return 0
  return Math.min(wait, budgetMs)
}

export type PrestartRetryClock = {
  now: () => number
  sleep: (ms: number) => Promise<void>
}

/**
 * Recheck only imminent unpaired rounds shortly before `startsAt`.
 * Stops when pairings appear, the start has passed, or the wait budget is gone.
 */
export async function runPrestartRetry(input: {
  awaiting: AwaitingRound[]
  clock: PrestartRetryClock
  recheck: (rounds: AwaitingRound[], nowIso: string) => Promise<{ awaiting: AwaitingRound[]; locked: string[] }>
}): Promise<{ waitedMs: number; rechecks: number; locked: string[] }> {
  let remaining = input.awaiting.filter((round) => round.id && Number.isFinite(round.startsAt))
  let budget = RETRY_MAX_WAIT_MS
  let waitedMs = 0
  let rechecks = 0
  const locked: string[] = []

  while (remaining.length > 0) {
    const nowMs = input.clock.now()
    remaining = remaining.filter((round) => round.startsAt > nowMs)
    const wait = nextRetryWaitMs(remaining, nowMs, budget)
    if (wait == null) break
    if (wait > 0) {
      await input.clock.sleep(wait)
      waitedMs += wait
      budget -= wait
    }
    const afterMs = input.clock.now()
    remaining = remaining.filter((round) => round.startsAt > afterMs)
    if (remaining.length === 0) break
    const result = await input.recheck(remaining, new Date(afterMs).toISOString())
    rechecks += 1
    locked.push(...result.locked)
    remaining = result.awaiting
    if (wait === 0 || budget <= 0) break
  }

  return { waitedMs, rechecks, locked }
}
