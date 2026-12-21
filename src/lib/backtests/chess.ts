import { LICHESS_CREDIT } from '../../importers/policy'
import type { BacktestRecord } from './types'

export type ChessParse =
  | { ok: true; record: BacktestRecord }
  | { ok: false; reason: string }

/**
 * One Lichess broadcast game, from PGN headers only. Movetext is ignored.
 * White is `personId`. A missing or non-classical clock is rejected.
 */
export function parseBroadcastGame(input: {
  pgn: string
  sourceUrl: string
  checkedOn: string
  from: string
  to: string
  minElo: number
  defaultClassical?: boolean
}): ChessParse {
  const tags = pgnHeaders(input.pgn)
  const eventName = tags.Event || tags.BroadcastName || 'Lichess broadcast'
  if (isFastEvent(eventName) || isFastEvent(tags.Round ?? '')) return { ok: false, reason: 'not-classical-name' }
  const variant = tags.Variant
  if (variant && variant.toLowerCase() !== 'standard') return { ok: false, reason: 'variant' }
  const classical = tags.TimeControl ? isClassicalClock(tags.TimeControl) : input.defaultClassical === true
  if (!classical) return { ok: false, reason: 'not-classical' }
  const eventDate = pgnDate(tags.Date)
  if (!eventDate) return { ok: false, reason: 'missing-date' }
  if (eventDate < input.from || eventDate > input.to) return { ok: false, reason: 'outside-window' }
  const white = cleanName(tags.White)
  const black = cleanName(tags.Black)
  if (!white || !black || white === black) return { ok: false, reason: 'players' }
  const outcome = whiteOutcome(tags.Result)
  if (!outcome) return { ok: false, reason: 'unfinished' }
  const whiteElo = elo(tags.WhiteElo)
  const blackElo = elo(tags.BlackElo)
  if (whiteElo == null || blackElo == null) return { ok: false, reason: 'missing-elo' }
  if (whiteElo < input.minElo || blackElo < input.minElo) return { ok: false, reason: 'below-elo' }
  const gameUrl = tags.GameURL || input.sourceUrl
  const matchId = gameUrl.split('/').filter(Boolean).at(-1) || `${eventDate}-${white}-${black}`
  const record: BacktestRecord = {
    id: `lichess-${matchId}`,
    matchId,
    eventDate,
    eventName,
    eventTier: whiteElo >= 2700 && blackElo >= 2700 ? 5 : 4,
    personId: white,
    opponentId: black,
    outcome,
    scoreable: true,
    resultLabel: tags.Result ?? outcome,
    timeControl: 'classical',
    homeId: null,
    whiteElo,
    blackElo,
    sourceUrl: gameUrl,
    checkedOn: input.checkedOn,
    credit: LICHESS_CREDIT,
    secondSourceUrl: null,
    venue: tags.Site ?? null,
    city: null,
  }
  return { ok: true, record }
}

export function splitPgnGames(pgn: string): string[] {
  return pgn
    .split(/\r?\n(?=\[Event )/)
    .map((game) => game.trim())
    .filter((game) => game.startsWith('[Event '))
}

/**
 * Classical means a base of at least 60 minutes.
 * Broadcast headers use seconds (`5400+30`, `40/7200:1800+30`), minutes (`90+30`),
 * FIDE apostrophes (`120'/40m + 30'/end`, `90' + 30"`), `G/90;30`,
 * or a sentence (`120 minutes for the first 40 moves`).
 * A bare number of 180 or less is read as minutes. Larger bare numbers are seconds.
 */
export function isClassicalClock(timeControl: string): boolean {
  const text = timeControl.toLowerCase().trim()
  if (!text || text === '-' || text === '?') return false
  if (/blitz|rapid|armageddon|bullet/.test(text)) return false
  if (text.includes('classical')) return true

  const bases: number[] = []
  for (const match of text.matchAll(/(\d+)\s*(?:minutes?|mins?)\b/g)) bases.push(Number(match[1]) * 60)
  for (const match of text.matchAll(/(\d+)\s*'/g)) bases.push(Number(match[1]) * 60)
  for (const match of text.matchAll(/(\d+)\s*m(?:in)?\b/g)) bases.push(Number(match[1]) * 60)
  const gameIn = /(?:^|[\s,;])g\/\s*(\d+)/.exec(` ${text}`)
  if (gameIn) bases.push(Number(gameIn[1]) * 60)
  if (bases.some((seconds) => seconds >= 3600)) return true
  if (bases.length > 0) return false

  const baseToken = (timeControl.split('+')[0] ?? '').trim()
  if (baseToken.includes('/')) {
    const numbers = baseToken
      .split(/[:/]/)
      .map((part) => Number(part))
      .filter((value) => Number.isFinite(value) && value >= 40)
    if (numbers.length === 0) return false
    const longest = Math.max(...numbers)
    const seconds = longest <= 180 ? longest * 60 : longest
    return seconds >= 3600
  }
  const base = Number(baseToken)
  if (!Number.isFinite(base)) return false
  const seconds = base <= 180 ? base * 60 : base
  return seconds >= 3600
}

export function pgnHeaders(pgn: string): Record<string, string> {
  const tags: Record<string, string> = {}
  const pattern = /^\[([A-Za-z0-9_]+)\s+"([^"]*)"\]/gm
  for (const match of pgn.matchAll(pattern)) tags[match[1]] = match[2]
  return tags
}

function pgnDate(value: string | undefined): string | null {
  if (!value || value.includes('?')) return null
  const match = /^(\d{4})\.(\d{2})\.(\d{2})$/.exec(value.trim())
  if (!match) return null
  return `${match[1]}-${match[2]}-${match[3]}`
}

function whiteOutcome(result: string | undefined): BacktestRecord['outcome'] {
  if (result === '1-0') return 'win'
  if (result === '0-1') return 'loss'
  if (result === '1/2-1/2') return 'draw'
  return null
}

function elo(value: string | undefined): number | null {
  if (!value || !/^\d{3,4}$/.test(value)) return null
  const rating = Number(value)
  return rating >= 1000 && rating <= 3200 ? rating : null
}

function cleanName(value: string | undefined): string | null {
  if (!value) return null
  const name = value.replace(/\s+/g, ' ').trim()
  if (!name || /^bye$/i.test(name)) return null
  return name
}

function isFastEvent(name: string): boolean {
  return /blitz|rapid|armageddon|bullet|freestyle|chess960|\b960\b/i.test(name)
}
