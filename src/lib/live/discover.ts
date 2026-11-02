import { assertCollectionAllowed } from '../../importers/policy'
import { parseBroadcastGame, splitPgnGames } from '../backtests/chess'
import type { BacktestRecord } from '../backtests/types'
import { fixturesFromRound, tourIsClassical, type LichessRoundInfo, type LichessTourInfo } from './lichess'
import type { LiveFixture } from './types'
import { ukToday } from '../format'

export type DiscoverResult = {
  fixtures: LiveFixture[]
  results: BacktestRecord[]
  tours: number
  awaitingPairings: number
  errors: string[]
}

type FetchText = (url: string) => Promise<string>

/**
 * Reads Lichess broadcast/top. Future rounds become fixtures only when the PGN
 * names both players. Finished rounds from the last 14 days become results.
 */
export async function discoverLichessBroadcasts(input: {
  now: string
  checkedOn: string
  getText: FetchText
  minElo?: number
  pauseMs?: number
}): Promise<DiscoverResult> {
  const nowMs = Date.parse(input.now)
  const recentMs = nowMs - 14 * 86_400_000
  const horizonMs = nowMs + 21 * 86_400_000
  const from = ukToday(recentMs)
  const topUrl = 'https://lichess.org/api/broadcast/top'
  assertCollectionAllowed(topUrl)
  const top = JSON.parse(await input.getText(topUrl)) as {
    active?: { tour?: LichessTourInfo }[]
    upcoming?: { tour?: LichessTourInfo }[]
  }
  const tours = [...(top.active ?? []), ...(top.upcoming ?? [])]
    .map((row) => row.tour)
    .filter((tour): tour is LichessTourInfo => Boolean(tour?.id && tour?.name && tourIsClassical(tour)))
  const fixtures: LiveFixture[] = []
  const results: BacktestRecord[] = []
  const errors: string[] = []
  let awaitingPairings = 0
  for (const tour of tours) {
    try {
      const detailUrl = `https://lichess.org/api/broadcast/${tour.id}`
      assertCollectionAllowed(detailUrl)
      await pause(input.pauseMs ?? 0)
      const detail = JSON.parse(await input.getText(detailUrl)) as { tour?: LichessTourInfo; rounds?: LichessRoundInfo[] }
      const fullTour = detail.tour ?? tour
      if (!tourIsClassical(fullTour)) continue
      for (const round of detail.rounds ?? []) {
        if (!round.id || round.startsAt == null) continue
        const future = round.startsAt > nowMs && round.startsAt <= horizonMs && !round.finished
        const recentFinish = round.finished === true && round.startsAt >= recentMs && round.startsAt <= nowMs
        if (!future && !recentFinish) continue
        const pgnUrl = `https://lichess.org/api/broadcast/round/${round.id}.pgn`
        assertCollectionAllowed(pgnUrl)
        await pause(input.pauseMs ?? 0)
        const pgn = await input.getText(pgnUrl)
        if (future) {
          const parsed = fixturesFromRound({
            tour: fullTour,
            round,
            pgn,
            now: input.now,
            checkedOn: input.checkedOn,
            minElo: input.minElo,
          })
          fixtures.push(...parsed.fixtures)
          if (parsed.awaitingPairings) awaitingPairings += 1
        }
        if (recentFinish) results.push(...finishedGames(pgn, pgnUrl, input.checkedOn, from, input.checkedOn, input.minElo ?? 2500, fullTour))
      }
    } catch (error) {
      errors.push(`${tour.name}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  return { fixtures, results, tours: tours.length, awaitingPairings, errors }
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
