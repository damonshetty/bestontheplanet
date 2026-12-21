import { LICHESS_CREDIT } from '../../importers/policy'
import { isClassicalClock, pgnHeaders, splitPgnGames } from '../backtests/chess'
import type { LiveFixture } from './types'

const MIN_ELO = 2500

export type LichessTourInfo = {
  id: string
  name: string
  url?: string
  info?: { tc?: string; fideTC?: string }
}

export type LichessRoundInfo = {
  id: string
  name?: string
  startsAt?: number
  finished?: boolean
}

/** Classical broadcasts only. Youth, rapid, blitz and Chess960 names are left out. */
export function tourIsClassical(tour: LichessTourInfo): boolean {
  if (/blitz|rapid|armageddon|bullet|freestyle|960|youth|junior|girl|child|amateur|under[-\s]?\d|\bu-?\d\b/i.test(tour.name)) {
    return false
  }
  const clock = `${tour.info?.fideTC ?? ''} ${tour.info?.tc ?? ''}`.toLowerCase()
  if (/blitz|rapid|armageddon|bullet/.test(clock) && !/classical/.test(clock)) return false
  if (tour.info?.tc && !isClassicalClock(tour.info.tc) && !/classical|standard/.test(clock)) return false
  return true
}

export type PairingParse = {
  fixtures: LiveFixture[]
  awaitingPairings: boolean
}

/**
 * Future round PGN. A chapter with no White and Black is not a fixture.
 * The start time is the round's `startsAt`, not the placeholder PGN date.
 */
export function fixturesFromRound(input: {
  tour: LichessTourInfo
  round: LichessRoundInfo
  pgn: string
  now: string
  checkedOn: string
  minElo?: number
}): PairingParse {
  const minElo = input.minElo ?? MIN_ELO
  const startsAtMs = input.round.startsAt
  if (startsAtMs == null || input.round.finished) return { fixtures: [], awaitingPairings: false }
  const startsAt = new Date(startsAtMs).toISOString()
  if (Date.parse(startsAt) <= Date.parse(input.now)) return { fixtures: [], awaitingPairings: false }
  if (!tourIsClassical(input.tour)) return { fixtures: [], awaitingPairings: false }
  const games = splitPgnGames(input.pgn)
  const fixtures: LiveFixture[] = []
  let chapters = 0
  for (const game of games) {
    chapters += 1
    const tags = pgnHeaders(game)
    if (tags.Result && tags.Result !== '*') continue
    const white = clean(tags.White)
    const black = clean(tags.Black)
    const whiteElo = rating(tags.WhiteElo)
    const blackElo = rating(tags.BlackElo)
    if (!white || !black || white === black || whiteElo == null || blackElo == null) continue
    if (whiteElo < minElo || blackElo < minElo) continue
    if (tags.TimeControl && !isClassicalClock(tags.TimeControl)) continue
    if (tags.Variant && tags.Variant.toLowerCase() !== 'standard') continue
    const gameUrl = tags.GameURL || input.tour.url || `https://lichess.org/api/broadcast/round/${input.round.id}.pgn`
    const externalId = gameUrl.split('/').filter(Boolean).at(-1) ?? input.round.id
    fixtures.push({
      id: `lichess-${externalId}`,
      sport: 'chess',
      name: `${white} vs ${black}`,
      eventName: tags.BroadcastName || input.tour.name,
      startsAt,
      status: 'scheduled',
      entrants: [
        { personId: white, side: 'a' },
        { personId: black, side: 'b' },
      ],
      timeControl: 'classical',
      eventTier: whiteElo >= 2700 && blackElo >= 2700 ? 5 : 4,
      homeId: null,
      sourceUrl: gameUrl,
      checkedOn: input.checkedOn,
      credit: LICHESS_CREDIT,
      enteredBy: 'lichess',
      venue: tags.Site ?? null,
      city: null,
      externalId,
      resultId: null,
      lockMissed: false,
    })
  }
  return { fixtures, awaitingPairings: fixtures.length === 0 && chapters > 0 }
}

/** Round id from a Lichess broadcast page or PGN URL. */
export function lichessRoundIdFromUrl(url: string): string | null {
  try {
    const parts = new URL(url).pathname.split('/').filter(Boolean)
    if (parts[0] === 'api' && parts[1] === 'broadcast' && parts[2] === 'round' && parts[3]) {
      return parts[3].replace(/\.pgn$/i, '')
    }
    if (parts[0] === 'broadcast' && parts.length >= 4) return parts[3] ?? null
    return null
  } catch {
    return null
  }
}

export function sameChessPlayer(left: string, right: string): boolean {
  return chessPlayerKey(left) === chessPlayerKey(right)
}

export function chessPlayerKey(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/,/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

function clean(value: string | undefined): string | null {
  if (!value) return null
  const name = value.replace(/\s+/g, ' ').trim()
  if (!name || name === '?' || /^bye$/i.test(name)) return null
  return name
}

function rating(value: string | undefined): number | null {
  if (!value || !/^\d{3,4}$/.test(value)) return null
  const elo = Number(value)
  return elo >= 1000 && elo <= 3200 ? elo : null
}
