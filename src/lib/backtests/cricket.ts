import { CRICSHEET_CREDIT } from '../../importers/policy'
import { cricketTier, homeTeam, isFullMember } from './cricket-home'
import type { BacktestRecord } from './types'
import type { CricketFormat } from '../scoring/types'

const FORMAT_MATCH_TYPE: Record<CricketFormat, string> = {
  test: 'Test',
  odi: 'ODI',
  t20: 'T20',
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null
}

export type CricketParse =
  | { ok: true; record: BacktestRecord }
  | { ok: false; reason: string }

/**
 * One Cricsheet match file. Ball-by-ball deliveries are ignored.
 * A super-over `eliminator` is the match winner. A Test draw is kept and marked
 * not scoreable, because the cricket forecast has no draw outcome.
 */
export function parseCricsheetBacktest(input: {
  document: unknown
  matchId: string
  format: CricketFormat
  sourceUrl: string
  checkedOn: string
  from: string
  to: string
}): CricketParse {
  if (!isRecord(input.document) || !isRecord(input.document.info)) return { ok: false, reason: 'missing-info' }
  const info = input.document.info
  if (text(info.gender) !== 'male') return { ok: false, reason: 'not-mens' }
  if (text(info.match_type) !== FORMAT_MATCH_TYPE[input.format]) return { ok: false, reason: 'wrong-format' }
  const teamType = text(info.team_type)
  if (teamType && teamType !== 'international') return { ok: false, reason: 'not-international' }
  const dates = Array.isArray(info.dates) ? info.dates.filter((date): date is string => typeof date === 'string') : []
  const eventDate = dates[0] ?? ''
  if (!/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) return { ok: false, reason: 'missing-date' }
  if (eventDate < input.from || eventDate > input.to) return { ok: false, reason: 'outside-window' }
  const teams = Array.isArray(info.teams) ? info.teams.filter((team): team is string => typeof team === 'string') : []
  if (teams.length !== 2 || teams[0] === teams[1]) return { ok: false, reason: 'teams' }
  const eventName = isRecord(info.event) ? text(info.event.name) ?? 'International' : 'International'
  const city = text(info.city)
  const venue = text(info.venue)
  const decided = decide(info.outcome)
  const homeId = homeTeam({ eventName, teams, city, venue })
  const [personId, opponentId, outcome] = perspective(teams, decided)
  const scoreable = outcome === 'win' || outcome === 'loss'
  const record: BacktestRecord = {
    id: `cricsheet-${input.matchId}`,
    matchId: input.matchId,
    eventDate,
    eventName,
    eventTier: cricketTier(eventName, teams),
    personId,
    opponentId,
    outcome,
    scoreable,
    resultLabel: decided.label,
    cricketFormat: input.format,
    homeId,
    fullMember: teams.every((team) => isFullMember(team)),
    sourceUrl: `${input.sourceUrl}#${input.matchId}`,
    checkedOn: input.checkedOn,
    credit: CRICSHEET_CREDIT,
    secondSourceUrl: null,
    venue,
    city,
  }
  return { ok: true, record }
}

type Decision = { winner: string | null; label: string }

function decide(value: unknown): Decision {
  if (!isRecord(value)) return { winner: null, label: 'unknown' }
  const winner = text(value.winner)
  if (winner) return { winner, label: 'winner' }
  const eliminator = text(value.eliminator)
  if (eliminator) return { winner: eliminator, label: 'eliminator' }
  const result = text(value.result)
  if (result) return { winner: null, label: result }
  return { winner: null, label: 'unknown' }
}

function perspective(teams: string[], decided: Decision): [string, string, BacktestRecord['outcome']] {
  const [first, second] = [...teams].sort((a, b) => a.localeCompare(b))
  if (!decided.winner) {
    if (decided.label === 'draw' || decided.label === 'tie') return [first, second, 'draw']
    return [first, second, null]
  }
  const winner = decided.winner
  const loser = teams.find((team) => team !== winner) ?? second
  if (!teams.includes(winner)) return [first, second, null]
  return [winner, loser, 'win']
}
