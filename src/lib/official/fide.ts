import fideStandard from '../../../data/official-ranks/fide-standard.json'

/** A row from the official standard list, found by FIDE ID. */
export type FideListRow = {
  fideId: string
  fideName: string
  federation: string
  rating: number
  rank: number | null
  inactive: boolean
  /** 0–100 value written into the official-rating input. */
  input: number
}

export type FideNameOnly = {
  name: string
  fideId: string
  fideName: string
  reason: string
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
  /** FIDE ID -> list row. Includes inactive rows, whose names can be a variant spelling. */
  byId: Record<string, FideListRow>
  /** Broadcast name -> FIDE ID taken from the PGN. Never a name search. */
  pgnIds: Record<string, string>
  /** The only name matches: broadcast rows that had no FIDE ID. */
  nameOnly: FideNameOnly[]
}

export type FidePlayer = FideListRow & { match: 'pgn-fide-id' | 'unique-name' }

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

const DEMO_NAME = /\bdemo\b/i

export function fideStandardList(): FideStandardList {
  return fideStandard as FideStandardList
}

export type FideMatch =
  | { ok: true; player: FideListRow; match: 'pgn-fide-id' | 'unique-name' }
  | { ok: false; match: 'refused-demo' | 'id-missing' | 'no-unique-name' }

/**
 * An ID, when the broadcast has one, is the only key. The list row is used
 * even when it is inactive and the printed name is a different spelling.
 * Name search runs only when there is no ID, and only when exactly one row
 * has those name tokens.
 */
export function resolveFideMatch(input: {
  name: string
  fideId?: string | null
  byId: Readonly<Record<string, FideListRow>>
  idsByToken: Readonly<Record<string, readonly string[]>>
}): FideMatch {
  if (DEMO_NAME.test(input.name)) return { ok: false, match: 'refused-demo' }
  const fideId = input.fideId?.trim()
  if (fideId) {
    const player = input.byId[fideId]
    if (!player) return { ok: false, match: 'id-missing' }
    return { ok: true, player, match: 'pgn-fide-id' }
  }
  const hits = input.idsByToken[nameTokens(input.name)] ?? []
  if (hits.length !== 1) return { ok: false, match: 'no-unique-name' }
  const player = input.byId[hits[0]]
  if (!player) return { ok: false, match: 'no-unique-name' }
  return { ok: true, player, match: 'unique-name' }
}

export function nameTokens(name: string): string {
  return name
    .replace(/[,.`]/g, ' ')
    .split(/\s+/)
    .map((part) => part.replace(/\./g, '').toLowerCase())
    .filter(Boolean)
    .sort()
    .join(' ')
}

/** Lines for the eleven broadcast names that had no FIDE ID. */
export function nameOnlyFideLines(): string[] {
  return fideStandardList().nameOnly.map(
    (row) => `FIDE name-only match (no PGN id): ${row.name} -> ${row.fideId} ${row.fideName}. ${row.reason}`,
  )
}

export function logNameOnlyFideMatches(log: (line: string) => void = console.log): string[] {
  const lines = nameOnlyFideLines()
  for (const line of lines) log(line)
  return lines
}

/**
 * Rating for a broadcast name. A stored PGN ID is looked up in `byId`.
 * A name is used only for the logged name-only rows.
 */
export function fidePlayer(name: string): FidePlayer | null {
  if (DEMO_NAME.test(name)) return null
  const list = fideStandardList()
  const fideId = list.pgnIds[name]
  if (fideId) {
    const player = list.byId[fideId]
    return player ? { ...player, match: 'pgn-fide-id' } : null
  }
  const named = list.nameOnly.find((row) => row.name === name)
  if (!named) return null
  const player = list.byId[named.fideId]
  return player ? { ...player, match: 'unique-name' } : null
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

/** Separate sentences so a screen reader does not run the two ranks together. */
export function chessRankLabels(formRank: number | null, fideRank: number | null, listLabel: string): { form: string; official: string } {
  const form = `This site's draft form rank: ${formRank == null ? '—' : String(formRank)}`
  const official =
    fideRank == null
      ? `Official FIDE world rank: not on the fetched ${listLabel} standard list`
      : `Official FIDE world rank: ${fideRank} (${listLabel} standard list)`
  return { form, official }
}
