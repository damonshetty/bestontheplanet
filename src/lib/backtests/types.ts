import type { ChessTimeControl, CricketFormat, EnginePerson, MatchOutcome } from '../scoring/types'

/**
 * Offline study rows. `publication` is `backtest-only` so this file is never
 * a public ranking source. The public site keeps the fictional demonstration.
 */
export type BacktestRecord = {
  id: string
  matchId: string
  eventDate: string
  eventName: string
  eventTier: number
  /** Cricket: the side the outcome is from. Chess: White. */
  personId: string
  opponentId: string
  outcome: MatchOutcome | null
  /** False for draws the cricket model cannot name, abandonments, and unplayed games. */
  scoreable: boolean
  resultLabel: string
  cricketFormat?: CricketFormat
  timeControl?: ChessTimeControl
  /** Cricket only. Null is a neutral or unknown venue. */
  homeId: string | null
  /** Chess broadcast headers. Not copied into the rating as an official percentile. */
  whiteElo?: number
  blackElo?: number
  fullMember?: boolean
  sourceUrl: string
  /** The day this row was read from the open dataset. */
  checkedOn: string
  credit: string
  /** Always null. These rows are single-source. The study loader does not invent a second check. */
  secondSourceUrl: null
  venue?: string | null
  city?: string | null
}

export type BacktestLicence = {
  name: string
  uri: string
  /** ODC-By section 4.3 notice, or the CC0 credit. */
  credit: string
  sourceIndexUrl: string
}

export type BacktestDataset = {
  schema: 'backtest-dataset/1'
  publication: 'backtest-only'
  publicSite: false
  sport: 'cricket' | 'chess'
  checkedOn: string
  licence: BacktestLicence
  window: { from: string; to: string }
  notes: string[]
  records: BacktestRecord[]
}

export function peopleFromRecords(records: BacktestRecord[]): EnginePerson[] {
  const ids = new Set<string>()
  for (const record of records) {
    if (!record.scoreable || !record.outcome) continue
    ids.add(record.personId)
    ids.add(record.opponentId)
  }
  return [...ids].sort().map((id) => ({ id, status: 'active' as const }))
}
