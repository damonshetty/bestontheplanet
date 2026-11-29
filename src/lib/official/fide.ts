import fideStandard from '../../../data/official-ranks/fide-standard.json'

export type FidePlayer = {
  fideId: string
  fideName: string
  federation: string
  rating: number
  rank: number | null
  inactive: boolean
  /** 0–100 value written into the official-rating input. */
  input: number
  match: 'pgn-fide-id' | 'unique-name'
}

export type FideStandardList = {
  listMonth: string
  publishedOn: string
  ratingColumn: string
  body: string
  sourceUrl: string
  sourcePage: string
  activePlayers: number
  scale: string
  players: Record<string, FidePlayer>
  unmatched: { name: string; reason: string }[]
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

export function fideStandardList(): FideStandardList {
  return fideStandard as FideStandardList
}

export function fidePlayer(name: string): FidePlayer | null {
  return fideStandardList().players[name] ?? null
}

/** November 2026 from a list month of 2026-11. */
export function fideListLabel(listMonth: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(listMonth)
  if (!match) return listMonth
  const month = MONTHS[Number(match[2]) - 1]
  return month ? `${month} ${match[1]}` : listMonth
}

/**
 * Maps a FIDE standard rating into the 0–100 official-rating input.
 * A 10-point gap is 1 input point. 2000 is 0 and 3000 is 100.
 */
export function fideRatingInput(rating: number): number {
  if (!Number.isFinite(rating)) throw new Error('FIDE rating must be a number.')
  const value = (rating - 2000) / 10
  return Math.round(Math.min(100, Math.max(0, value)) * 100) / 100
}

export type ChessLeaderOfficial = {
  rank: number
  rating: number
  listMonth: string
  listLabel: string
  publishedOn: string
  body: string
  sourceUrl: string
  sourcePage: string
}

export function chessLeaderOfficial(name: string): ChessLeaderOfficial | null {
  const player = fidePlayer(name)
  if (!player || player.rank == null) return null
  const list = fideStandardList()
  return {
    rank: player.rank,
    rating: player.rating,
    listMonth: list.listMonth,
    listLabel: fideListLabel(list.listMonth),
    publishedOn: list.publishedOn,
    body: list.body,
    sourceUrl: list.sourceUrl,
    sourcePage: list.sourcePage,
  }
}

/** Form rank and FIDE rank on the chess number-one card. */
export function chessLeaderKicker(formRank: number | null, fideRank: number | null): string {
  const form = formRank == null ? '—' : String(formRank)
  const fide = fideRank == null ? 'FIDE rank not on the fetched list' : `FIDE No. ${fideRank}`
  return `Draft form No. ${form} · ${fide} · Chess`
}
