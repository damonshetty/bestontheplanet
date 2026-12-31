import { assertCollectionAllowed } from '../../importers/policy'
import { parseBroadcastGame, splitPgnGames } from '../backtests/chess'
import type { BacktestRecord } from '../backtests/types'
import {
  fixturesFromRound,
  lichessRoundIdFromUrl,
  tourIsClassical,
  type LichessRoundInfo,
  type LichessTourInfo,
} from './lichess'
import { approachingRounds, shouldVoidMissingRound, type AwaitingRound, type ScheduledRound } from './lock-check'
import type { LiveFixture } from './types'
import { ukToday } from '../format'

export type DiscoverResult = {
  fixtures: LiveFixture[]
  results: BacktestRecord[]
  tours: number
  awaitingPairings: number
  awaitingRounds: AwaitingRound[]
  missingRounds: string[]
  skipped: boolean
  errors: string[]
}

export type FetchText = (url: string) => Promise<string>
export type FetchStatus = (url: string) => Promise<{ status: number; text: string }>

type BroadcastTop = {
  active?: { tour?: LichessTourInfo }[]
  upcoming?: { tour?: LichessTourInfo }[]
  past?: { currentPageResults?: { tour?: LichessTourInfo }[] } | { tour?: LichessTourInfo }[]
}

/**
 * Reads Lichess broadcast/top. Future rounds become fixtures only when the PGN
 * names both players. Finished rounds from the last 14 days become results.
 * `past` is included so a finished event is still scored after it leaves the
 * active list. Pass `mode: "lock-check"` to fetch only rounds whose scheduled
 * `startsAt` is inside the lookahead, even while pairings are still empty.
 */
export async function discoverLichessBroadcasts(input: {
  now: string
  checkedOn: string
  getText: FetchText
  getStatus?: FetchStatus
  minElo?: number
  pauseMs?: number
  mode?: 'full' | 'lock-check'
  pendingFixtures?: LiveFixture[]
  /** Recheck only these round ids. Used by the pre-start retry. */
  onlyRoundIds?: string[]
  /** Known unpaired rounds for a cheap recheck. Skips the broadcast list. */
  onlyRounds?: AwaitingRound[]
}): Promise<DiscoverResult> {
  const mode = input.mode ?? 'full'
  if (mode === 'lock-check' && input.onlyRounds && input.onlyRounds.length > 0) {
    return discoverKnownRounds(input, input.onlyRounds)
  }
  const nowMs = Date.parse(input.now)
  const recentMs = nowMs - 14 * 86_400_000
  const horizonMs = nowMs + 21 * 86_400_000
  const from = ukToday(recentMs)
  const topUrl = 'https://lichess.org/api/broadcast/top'
  assertCollectionAllowed(topUrl)
  const top = JSON.parse(await input.getText(topUrl)) as BroadcastTop
  const tours = uniqueTours([...(top.active ?? []), ...(top.upcoming ?? []), ...pastRows(top)])
    .filter((tour): tour is LichessTourInfo => Boolean(tour?.id && tour?.name && tourIsClassical(tour)))
  const fixtures: LiveFixture[] = []
  const results: BacktestRecord[] = []
  const errors: string[] = []
  const missingRounds: string[] = []
  let awaitingPairings = 0
  const awaitingRounds: AwaitingRound[] = []
  const scheduled: ScheduledRound[] = []
  const details = new Map<string, { tour: LichessTourInfo; rounds: LichessRoundInfo[] }>()

  for (const tour of tours) {
    try {
      const detailUrl = `https://lichess.org/api/broadcast/${tour.id}`
      assertCollectionAllowed(detailUrl)
      await pause(input.pauseMs ?? 0)
      const detail = JSON.parse(await input.getText(detailUrl)) as { tour?: LichessTourInfo; rounds?: LichessRoundInfo[] }
      const fullTour = detail.tour ?? tour
      if (!tourIsClassical(fullTour)) continue
      const rounds = detail.rounds ?? []
      details.set(tour.id, { tour: fullTour, rounds })
      for (const round of rounds) {
        if (!round.id || round.startsAt == null) continue
        scheduled.push({ ...round, tourId: tour.id, tourName: fullTour.name })
      }
    } catch (error) {
      errors.push(`${tour.name}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  const approaching = approachingRounds(scheduled, input.now)
  const pending = input.pendingFixtures ?? []
  if (mode === 'lock-check' && approaching.length === 0 && pending.length === 0) {
    return { fixtures, results, tours: tours.length, awaitingPairings, awaitingRounds, missingRounds, skipped: true, errors }
  }

  const onlyRoundIds = input.onlyRoundIds ? new Set(input.onlyRoundIds) : null
  const pgnRounds = (
    mode === 'lock-check'
      ? approaching
      : scheduled.filter((round) => {
          const future = (round.startsAt ?? 0) > nowMs && (round.startsAt ?? 0) <= horizonMs && !round.finished
          const recentFinish = round.finished === true && (round.startsAt ?? 0) >= recentMs && (round.startsAt ?? 0) <= nowMs
          return future || recentFinish
        })
  ).filter((round) => !onlyRoundIds || (round.id != null && onlyRoundIds.has(round.id)))

  for (const round of pgnRounds) {
    const detail = details.get(round.tourId)
    if (!detail || !round.id || round.startsAt == null) continue
    try {
      const pgnUrl = `https://lichess.org/api/broadcast/round/${round.id}.pgn`
      assertCollectionAllowed(pgnUrl)
      await pause(input.pauseMs ?? 0)
      const pgn = await input.getText(pgnUrl)
      const future = round.startsAt > nowMs && !round.finished
      const recentFinish = round.finished === true && round.startsAt >= recentMs && round.startsAt <= nowMs
      if (future) {
        const parsed = fixturesFromRound({
          tour: detail.tour,
          round,
          pgn,
          now: input.now,
          checkedOn: input.checkedOn,
          minElo: input.minElo,
        })
        fixtures.push(...parsed.fixtures)
        if (parsed.awaitingPairings) {
          awaitingPairings += 1
          awaitingRounds.push({
            id: round.id,
            startsAt: round.startsAt,
            tourId: round.tourId,
            tourName: round.tourName,
            finished: round.finished,
          })
        }
      }
      if (recentFinish || (mode === 'lock-check' && round.finished)) {
        results.push(...finishedGames(pgn, pgnUrl, input.checkedOn, from, input.checkedOn, input.minElo ?? 2500, detail.tour))
      }
    } catch (error) {
      errors.push(`${detail.tour.name}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  const locked = onlyRoundIds
    ? { results: [] as BacktestRecord[], missingRounds: [] as string[], errors: [] as string[] }
    : await collectLockedChessResults({
        fixtures: pending,
        now: input.now,
        checkedOn: input.checkedOn,
        minElo: input.minElo ?? 2500,
        pauseMs: input.pauseMs ?? 0,
        getText: input.getText,
        getStatus: input.getStatus,
      })
  results.push(...locked.results)
  missingRounds.push(...locked.missingRounds)
  errors.push(...locked.errors)

  return { fixtures, results, tours: tours.length, awaitingPairings, awaitingRounds, missingRounds, skipped: false, errors }
}

/** Recheck known unpaired rounds without listing every Lichess broadcast again. */
async function discoverKnownRounds(
  input: {
    now: string
    checkedOn: string
    getText: FetchText
    minElo?: number
    pauseMs?: number
  },
  rounds: AwaitingRound[],
): Promise<DiscoverResult> {
  const fixtures: LiveFixture[] = []
  const results: BacktestRecord[] = []
  const errors: string[] = []
  const awaitingRounds: AwaitingRound[] = []
  let awaitingPairings = 0
  const tours = new Set<string>()

  for (const round of rounds) {
    if (!round.id || !Number.isFinite(round.startsAt)) continue
    const tour: LichessTourInfo = {
      id: round.tourId ?? round.id,
      name: round.tourName ?? 'Lichess broadcast',
    }
    tours.add(tour.id)
    try {
      const pgnUrl = `https://lichess.org/api/broadcast/round/${round.id}.pgn`
      assertCollectionAllowed(pgnUrl)
      await pause(input.pauseMs ?? 0)
      const pgn = await input.getText(pgnUrl)
      const parsed = fixturesFromRound({
        tour,
        round: { id: round.id, startsAt: round.startsAt, finished: round.finished },
        pgn,
        now: input.now,
        checkedOn: input.checkedOn,
        minElo: input.minElo,
      })
      fixtures.push(...parsed.fixtures)
      if (parsed.awaitingPairings) {
        awaitingPairings += 1
        awaitingRounds.push(round)
      }
    } catch (error) {
      errors.push(`${tour.name}: ${error instanceof Error ? error.message : String(error)}`)
      awaitingRounds.push(round)
    }
  }

  return {
    fixtures,
    results,
    tours: tours.size,
    awaitingPairings,
    awaitingRounds,
    missingRounds: [],
    skipped: false,
    errors,
  }
}

/** Keep the first scan and overlay a later recheck of the same rounds. */
export function mergeDiscoverResults(first: DiscoverResult, next: DiscoverResult): DiscoverResult {
  const fixtures = new Map(first.fixtures.map((fixture) => [fixture.id, fixture]))
  for (const fixture of next.fixtures) fixtures.set(fixture.id, fixture)
  const results = mergeResultRecords(first.results, next.results)
  return {
    fixtures: [...fixtures.values()],
    results: results.records,
    tours: Math.max(first.tours, next.tours),
    awaitingPairings: next.awaitingPairings,
    awaitingRounds: next.awaitingRounds,
    missingRounds: [...new Set([...first.missingRounds, ...next.missingRounds])],
    skipped: first.skipped && next.skipped,
    errors: [...first.errors, ...next.errors],
  }
}

export async function collectLockedChessResults(input: {
  fixtures: LiveFixture[]
  now: string
  checkedOn: string
  minElo: number
  pauseMs: number
  getText: FetchText
  getStatus?: FetchStatus
}): Promise<{ results: BacktestRecord[]; missingRounds: string[]; errors: string[] }> {
  const results: BacktestRecord[] = []
  const missingRounds: string[] = []
  const errors: string[] = []
  const seen = new Set<string>()
  for (const fixture of input.fixtures) {
    const roundId = lichessRoundIdFromUrl(fixture.sourceUrl)
    if (!roundId || seen.has(roundId)) continue
    seen.add(roundId)
    const pgnUrl = `https://lichess.org/api/broadcast/round/${roundId}.pgn`
    assertCollectionAllowed(pgnUrl)
    try {
      await pause(input.pauseMs)
      const fetched = input.getStatus ? await input.getStatus(pgnUrl) : { status: 200, text: await input.getText(pgnUrl) }
      if (fetched.status === 404) {
        if (shouldVoidMissingRound(fixture, input.now)) missingRounds.push(fixture.id)
        continue
      }
      if (fetched.status !== 200) {
        errors.push(`${fixture.id}: Lichess ${fetched.status} for ${pgnUrl}`)
        continue
      }
      const from = '2023-10-01'
      const to = input.checkedOn
      results.push(
        ...finishedGames(fetched.text, pgnUrl, input.checkedOn, from, to, input.minElo, {
          id: roundId,
          name: fixture.eventName,
        }),
      )
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (/\b404\b/.test(message) && shouldVoidMissingRound(fixture, input.now)) {
        missingRounds.push(fixture.id)
        continue
      }
      errors.push(`${fixture.id}: ${message}`)
    }
  }
  return { results, missingRounds, errors }
}

function finishedGames(
  pgn: string,
  sourceUrl: string,
  checkedOn: string,
  from: string,
  to: string,
  minElo: number,
  tour: LichessTourInfo,
): BacktestRecord[] {
  const records: BacktestRecord[] = []
  for (const game of splitPgnGames(pgn)) {
    const parsed = parseBroadcastGame({
      pgn: game,
      sourceUrl,
      checkedOn,
      from,
      to,
      minElo,
      defaultClassical: tourIsClassical(tour),
    })
    if (parsed.ok) records.push(parsed.record)
  }
  return records
}

function uniqueTours(rows: { tour?: LichessTourInfo }[]): LichessTourInfo[] {
  const seen = new Set<string>()
  const tours: LichessTourInfo[] = []
  for (const row of rows) {
    const tour = row.tour
    if (!tour?.id || seen.has(tour.id)) continue
    seen.add(tour.id)
    tours.push(tour)
  }
  return tours
}

function pastRows(top: BroadcastTop): { tour?: LichessTourInfo }[] {
  if (!top.past) return []
  if (Array.isArray(top.past)) return top.past
  return top.past.currentPageResults ?? []
}

function pause(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve()
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function mergeResultRecords(
  existing: BacktestRecord[],
  incoming: BacktestRecord[],
): { records: BacktestRecord[]; added: number; updated: number } {
  const byId = new Map(existing.map((record) => [record.id, record]))
  let added = 0
  let updated = 0
  for (const record of incoming) {
    const prior = byId.get(record.id)
    if (!prior) {
      byId.set(record.id, record)
      added += 1
      continue
    }
    if (prior.outcome !== record.outcome || prior.scoreable !== record.scoreable || prior.resultLabel !== record.resultLabel) {
      byId.set(record.id, record)
      updated += 1
    }
  }
  return {
    records: [...byId.values()].sort((a, b) => a.eventDate.localeCompare(b.eventDate) || a.id.localeCompare(b.id)),
    added,
    updated,
  }
}
