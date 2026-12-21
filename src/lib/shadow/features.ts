
import type { BacktestRecord } from '../backtests/types'
import type { FeatureRow } from '../challengers/study'
import { orientCricket, ratingGap, walkChess, walkCricket } from '../challengers/walk'
import type { ScoreOutput, ScoringConfig } from '../scoring/types'

/**
 * Pre-match feature rows for the logistic challenger, cached so the nightly
 * shadow run does not repeat the full walk over every historical date.
 * Each row uses results from earlier dates only, the same cut the champion uses.
 *
 * Compact row: [id, date, format, sideA, sideB, gap, home, actual, champion probabilities...]
 */

export const FEATURES_PATH = 'data/live/challenger-features.json'

export type CompactRow = [
  string,
  string,
  FeatureRow['format'],
  string,
  string,
  number,
  number,
  number,
  ...number[],
]

export type FeatureCache = {
  schema: 'challenger-features/1'
  note: string
  champions: {
    cricket: { id: string; parameters: ScoringConfig }
    chess: { id: string; parameters: ScoringConfig }
  }
  builtAt: string
  /** Latest result date covered by each sport's rows. Later results are added by the nightly run. */
  coveredThrough: { cricket: string; chess: string }
  columns: string[]
  cricket: CompactRow[]
  chess: CompactRow[]
}

const COLUMNS = ['id', 'date', 'format', 'sideA', 'sideB', 'gap', 'home', 'actual', 'champion...']

function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000
}

export function compactRow(row: FeatureRow): CompactRow {
  return [
    row.id,
    row.date,
    row.format,
    row.sideA,
    row.sideB,
    round6(row.gap),
    row.home,
    row.actual,
    ...row.champion.map(round6),
  ]
}

export function expandRow(sport: 'cricket' | 'chess', row: CompactRow): FeatureRow {
  const [id, date, format, sideA, sideB, gap, home, actual, ...champion] = row
  return {
    id,
    date,
    sport,
    format,
    sideA,
    sideB,
    gap,
    home,
    actual,
    champion,
    outcomeIds: sport === 'chess' ? [sideA, 'draw', sideB] : [sideA, sideB],
  }
}

export function mergeCricketRecords(longRecords: BacktestRecord[], shortRecords: BacktestRecord[]): BacktestRecord[] {
  const byId = new Map<string, BacktestRecord>()
  for (const record of longRecords) byId.set(record.id, record)
  for (const record of shortRecords) byId.set(record.id, record)
  return [...byId.values()].sort((left, right) => left.eventDate.localeCompare(right.eventDate) || left.id.localeCompare(right.id))
}

function maxDate(rows: CompactRow[]): string {
  return rows.reduce((best, row) => (row[1] > best ? row[1] : best), '')
}

/** Full walk. Slow (tens of minutes for cricket). Run once to build the cache. */
export function buildFeatureCache(input: {
  cricketConfig: { id: string; parameters: ScoringConfig }
  chessConfig: { id: string; parameters: ScoringConfig }
  cricketRecords: BacktestRecord[]
  chessRecords: BacktestRecord[]
  builtAt: string
  onProgress?: (message: string) => void
}): FeatureCache {
  const cricket = walkCricket({ config: input.cricketConfig.parameters, records: input.cricketRecords }).map(compactRow)
  input.onProgress?.('cricket rows ' + cricket.length)
  const chess = walkChess({ config: input.chessConfig.parameters, records: input.chessRecords }).map(compactRow)
  input.onProgress?.('chess rows ' + chess.length)
  return {
    schema: 'challenger-features/1',
    note:
      'Pre-match challenger features. Each row uses results from earlier dates only. Built by npm run shadow:features; the nightly refresh adds rows for results dated after coveredThrough.',
    champions: {
      cricket: { id: input.cricketConfig.id, parameters: input.cricketConfig.parameters },
      chess: { id: input.chessConfig.id, parameters: input.chessConfig.parameters },
    },
    builtAt: input.builtAt,
    coveredThrough: { cricket: maxDate(cricket), chess: maxDate(chess) },
    columns: COLUMNS,
    cricket,
    chess,
  }
}

function cricketFormat(record: BacktestRecord): FeatureRow['format'] | null {
  if (record.cricketFormat === 'test' || record.cricketFormat === 'odi' || record.cricketFormat === 't20') return record.cricketFormat
  return null
}

function homeSign(homeId: string | null | undefined, sideA: string, sideB: string): number {
  if (homeId === sideA) return 1
  if (homeId === sideB) return -1
  return 0
}

/**
 * Add rows for results dated after coveredThrough. Existing rows are never
 * rewritten, so a later correction to an old result does not move history.
 * Cricket rows added here leave the champion probability empty; the shadow
 * leaderboard trains on the gap and the outcome only.
 */
export function extendFeatureCache(
  cache: FeatureCache,
  input: { cricketRecords: BacktestRecord[]; chessRecords: BacktestRecord[] },
): { cache: FeatureCache; added: { cricket: number; chess: number } } {
  const next = structuredClone(cache)
  const added = { cricket: 0, chess: 0 }

  const cricketKnown = new Set(next.cricket.map((row) => row[0]))
  const cricketNew = input.cricketRecords.filter(
    (record) => !cricketKnown.has(record.id) && record.eventDate > next.coveredThrough.cricket && orientCricket(record) != null,
  )
  const cricketScores = new Map<string, ScoreOutput>()
  for (const record of cricketNew) {
    const oriented = orientCricket(record)
    const format = cricketFormat(record)
    if (!oriented || !format) continue
    const gap = ratingGap({
      config: next.champions.cricket.parameters,
      records: input.cricketRecords,
      startsOn: record.eventDate,
      sideA: oriented.sideA,
      sideB: oriented.sideB,
      cache: cricketScores,
    })
    next.cricket.push([
      record.id,
      record.eventDate,
      format,
      oriented.sideA,
      oriented.sideB,
      round6(gap),
      homeSign(record.homeId, oriented.sideA, oriented.sideB),
      oriented.actual,
    ])
    added.cricket += 1
  }

  const chessKnown = new Set(next.chess.map((row) => row[0]))
  const chessNew = input.chessRecords.filter(
    (record) =>
      !chessKnown.has(record.id) &&
      record.eventDate > next.coveredThrough.chess &&
      record.scoreable &&
      (record.outcome === 'win' || record.outcome === 'draw' || record.outcome === 'loss'),
  )
  const chessScores = new Map<string, ScoreOutput>()
  for (const record of chessNew) {
    const white = record.personId
    const black = record.opponentId
    const gap = ratingGap({
      config: next.champions.chess.parameters,
      records: input.chessRecords,
      startsOn: record.eventDate,
      sideA: white,
      sideB: black,
      cache: chessScores,
    })
    const actual = record.outcome === 'win' ? 0 : record.outcome === 'draw' ? 1 : 2
    next.chess.push([record.id, record.eventDate, 'classical', white, black, round6(gap), 0, actual])
    added.chess += 1
  }

  for (const sport of ['cricket', 'chess'] as const) {
    next[sport].sort((left, right) => left[1].localeCompare(right[1]) || left[0].localeCompare(right[0]))
    const latest = (sport === 'cricket' ? input.cricketRecords : input.chessRecords).reduce(
      (best, record) => (record.eventDate > best ? record.eventDate : best),
      next.coveredThrough[sport],
    )
    next.coveredThrough[sport] = latest
  }
  return { cache: next, added }
}
