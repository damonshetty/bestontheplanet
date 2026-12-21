import type { OddsRow } from './parse'

export type MatchCandidate = {
  matchId: string
  eventDate: string
  format: 'test' | 'odi' | 't20'
  personId: string
  opponentId: string
  outcome: 'win' | 'loss' | 'draw' | null
  scoreable: boolean
  homeId: string | null
  resultLabel: string
}

export type MatchedMarket = {
  matchId: string
  format: 'odi' | 't20'
  date: string
  listedTeam: string
  otherTeam: string
  listedProbability: number
  books: number
  winner: string
  homeId: string | null
  resultLabel: string
}

export type MatchTallies = {
  internationalMen: number
  insideWindow: number
  matched: number
  noCandidate: number
  noCandidateBeforeWindow: number
  noCandidateAfterWindow: number
  ambiguousBacktest: number
  ambiguousOdds: number
  resultDisagree: number
  backtestScoreable: number
  backtestScoreableByFormat: Record<string, number>
  matchedByFormat: Record<string, number>
  matchedResultLabels: Record<string, number>
  matchedHomeIdentified: number
}

export type MarketJoin = {
  matched: MatchedMarket[]
  tallies: MatchTallies
}

export const MATCHING_RULES = [
  'Keep a row only when gender is Men and the format label is “One-day internationals (ODI)” or “T20 internationals”. Those map to odi and t20. League rows and women’s rows stay in the file counts and do not join.',
  'A backtest candidate is a scoreable cricket.json row with a winner. The winner is personId when outcome is win, and opponentId when outcome is loss.',
  'The key is the calendar date, the format, and the two team names after trimming. Names are compared exactly, with no alias table and no one-day shift. The file’s home_team column is the side the books list first, not the venue home side in cricket.json.',
  'Exactly one scoreable backtest row may carry that key. Zero rows, or more than one, leaves the odds row unused. Two odds rows that claim the same match are both unused.',
  'The file’s home_won flag has to agree with whether the listed side is the backtest winner. A disagreement is unused.',
  'n_books below 3 is rejected at parse time. The study’s rule is three or more books.',
  'Closing prices are the last pre-match prices in the study, and the study says they are usually set after the toss. The 0.2.0 forecast does not read a toss.',
]

/**
 * Join closing rows to backtest matches.
 *
 * A row is eligible when gender is Men and the format label is men's ODI or men's T20I.
 * The key is the calendar date, that format, and the two team names after trimming,
 * compared exactly and without an alias list. The date is not shifted.
 * `home_team` in the file is the side the books list first. It is not the venue home side.
 * Zero backtest rows, or more than one, leaves the odds row unused.
 * Two odds rows that claim one match are both unused.
 * The file's listed-side result has to agree with the backtest winner.
 * Tests, draws, ties and no-results are not scoreable two-way rows here, so they cannot join.
 * League and women's rows are counted upstream and are not passed in as eligible.
 */
export function joinMarkets(input: {
  rows: OddsRow[]
  records: MatchCandidate[]
  window: { from: string; to: string }
}): MarketJoin {
  const scoreableByFormat: Record<string, number> = {}
  const index = new Map<string, MatchCandidate[]>()
  let backtestScoreable = 0
  for (const record of input.records) {
    if (!record.scoreable) continue
    const winner = winnerOf(record)
    if (!winner) continue
    backtestScoreable += 1
    const format = record.format
    scoreableByFormat[format] = (scoreableByFormat[format] ?? 0) + 1
    const key = matchKey(record.eventDate, format, record.personId, record.opponentId)
    const bucket = index.get(key)
    if (bucket) bucket.push(record)
    else index.set(key, [record])
  }

  const claims = new Map<string, OddsRow[]>()
  let internationalMen = 0
  let insideWindow = 0
  let noCandidate = 0
  let noCandidateBeforeWindow = 0
  let noCandidateAfterWindow = 0
  let ambiguousBacktest = 0
  for (const row of input.rows) {
    if (row.gender !== 'Men' || row.format == null) continue
    internationalMen += 1
    const inside = row.date >= input.window.from && row.date <= input.window.to
    if (inside) insideWindow += 1
    const key = matchKey(row.date, row.format, row.listedTeam, row.otherTeam)
    const candidates = index.get(key) ?? []
    if (candidates.length === 0) {
      noCandidate += 1
      if (row.date < input.window.from) noCandidateBeforeWindow += 1
      else if (row.date > input.window.to) noCandidateAfterWindow += 1
      continue
    }
    if (candidates.length > 1) {
      ambiguousBacktest += 1
      continue
    }
    const existing = claims.get(key)
    if (existing) existing.push(row)
    else claims.set(key, [row])
  }

  const matched: MatchedMarket[] = []
  const matchedByFormat: Record<string, number> = {}
  const matchedResultLabels: Record<string, number> = {}
  let ambiguousOdds = 0
  let resultDisagree = 0
  let matchedHomeIdentified = 0
  for (const [key, rows] of claims) {
    if (rows.length !== 1) {
      ambiguousOdds += rows.length
      continue
    }
    const row = rows[0]
    const record = index.get(key)?.[0]
    if (!record || record.format === 'test') {
      throw new Error(`Joined key ${key} is not a limited-overs backtest match.`)
    }
    const winner = winnerOf(record)
    if (!winner) throw new Error(`Joined match ${record.matchId} has no winner.`)
    const listedWon = winner === row.listedTeam
    if (listedWon !== row.listedWon) {
      resultDisagree += 1
      continue
    }
    matched.push({
      matchId: record.matchId,
      format: record.format,
      date: record.eventDate,
      listedTeam: row.listedTeam,
      otherTeam: row.otherTeam,
      listedProbability: row.listedProbability,
      books: row.books,
      winner,
      homeId: record.homeId,
      resultLabel: record.resultLabel,
    })
    matchedByFormat[record.format] = (matchedByFormat[record.format] ?? 0) + 1
    matchedResultLabels[record.resultLabel] = (matchedResultLabels[record.resultLabel] ?? 0) + 1
    if (record.homeId) matchedHomeIdentified += 1
  }
  matched.sort((a, b) => a.date.localeCompare(b.date) || a.matchId.localeCompare(b.matchId))
  return {
    matched,
    tallies: {
      internationalMen,
      insideWindow,
      matched: matched.length,
      noCandidate,
      noCandidateBeforeWindow,
      noCandidateAfterWindow,
      ambiguousBacktest,
      ambiguousOdds,
      resultDisagree,
      backtestScoreable,
      backtestScoreableByFormat: scoreableByFormat,
      matchedByFormat,
      matchedResultLabels,
      matchedHomeIdentified,
    },
  }
}

export function winnerOf(record: Pick<MatchCandidate, 'scoreable' | 'outcome' | 'personId' | 'opponentId'>): string | null {
  if (!record.scoreable) return null
  if (record.outcome === 'win') return record.personId
  if (record.outcome === 'loss') return record.opponentId
  return null
}

function matchKey(date: string, format: string, teamA: string, teamB: string): string {
  const teams = [teamA.trim(), teamB.trim()].sort((a, b) => a.localeCompare(b))
  return `${date}|${format}|${teams[0]}|${teams[1]}`
}
