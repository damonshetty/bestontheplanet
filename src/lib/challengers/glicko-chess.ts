import type { BacktestRecord } from '../backtests/types'
import { davidsonProbabilities, shrinkPair } from '../predictions/forecast'
import { daysBetween } from '../scoring/dates'
import { inflateDeviation, updateGlickoPeriod, type GlickoPlayer } from '../scoring/glicko'
import { meanLogLoss } from './probs'
import type { FeatureRow } from './study'

export type GlickoChessPlayer = GlickoPlayer & { lastDate: string | null }

export type GlickoSnapshot = {
  id: string
  date: string
  white: GlickoPlayer
  black: GlickoPlayer
  actual: number
}

export type GlickoChessFit = {
  whiteElo: number
  nu0: number
  nuSlope: number
}

export type GlickoChessGame = {
  id: string
  date: string
  sideA: string
  sideB: string
  actual: number
}

export type GlickoChessParameters = {
  tau: number
  minRd: number
  maxRd: number
  periodDays: number
  scale: number
  initialRating: number
  initialRd: number
  initialSigma: number
}

export type GlickoChessPlayerState = {
  rating: number
  rd: number
  sigma: number
  lastDate: string | null
}

export type GlickoChessState = {
  schema: 'glicko-chess/1'
  asOfDate: string
  matchCount: number
  whiteElo: number
  nu0: number
  nuSlope: number
  parameters: GlickoChessParameters
  players: Record<string, GlickoChessPlayerState>
}

export const GLICKO_CHESS_PARAMETERS: GlickoChessParameters = {
  tau: 0.5,
  minRd: 40,
  maxRd: 350,
  periodDays: 7,
  scale: 400,
  initialRating: 1500,
  initialRd: 350,
  initialSigma: 0.06,
}

const INITIAL: GlickoChessPlayer = {
  rating: GLICKO_CHESS_PARAMETERS.initialRating,
  rd: GLICKO_CHESS_PARAMETERS.initialRd,
  sigma: GLICKO_CHESS_PARAMETERS.initialSigma,
  lastDate: null,
}

const WHITE_GRID = [0, 15, 30, 45, 60, 80, 100, 120]
const NU0_GRID = [0.4, 0.8, 1.2, 1.8, 2.4, 3.2]
const SLOPE_GRID = [0, 0.25, 0.5, 1, 1.5, 2]

function clonePlayer(player: GlickoChessPlayer): GlickoChessPlayer {
  return { rating: player.rating, rd: player.rd, sigma: player.sigma, lastDate: player.lastDate }
}

function readPlayer(state: Map<string, GlickoChessPlayer>, id: string, date: string): GlickoChessPlayer {
  const current = clonePlayer(state.get(id) ?? INITIAL)
  if (current.lastDate) {
    const idle = Math.floor(daysBetween(current.lastDate, date) / GLICKO_CHESS_PARAMETERS.periodDays)
    const inflated = inflateDeviation(current, idle, GLICKO_CHESS_PARAMETERS.maxRd)
    current.rd = Math.max(GLICKO_CHESS_PARAMETERS.minRd, inflated.rd)
  }
  return current
}

function scoreOf(actual: number, side: 'white' | 'black'): number {
  if (actual === 1) return 0.5
  if (side === 'white') return actual === 0 ? 1 : 0
  return actual === 2 ? 1 : 0
}

function asGame(row: FeatureRow | GlickoChessGame): GlickoChessGame {
  if ('sport' in row && row.sport !== 'chess') throw new Error('Glicko-2 chess walk expects chess rows.')
  return {
    id: row.id,
    date: row.date,
    sideA: row.sideA,
    sideB: row.sideB,
    actual: row.actual,
  }
}

function playersFromState(saved?: GlickoChessState): Map<string, GlickoChessPlayer> {
  const state = new Map<string, GlickoChessPlayer>()
  if (!saved) return state
  for (const [id, player] of Object.entries(saved.players)) {
    state.set(id, { rating: player.rating, rd: player.rd, sigma: player.sigma, lastDate: player.lastDate })
  }
  return state
}

function sortedPlayers(state: Map<string, GlickoChessPlayer>): Record<string, GlickoChessPlayerState> {
  const players: Record<string, GlickoChessPlayerState> = {}
  for (const id of [...state.keys()].sort((left, right) => left.localeCompare(right))) {
    const player = state.get(id)
    if (!player) continue
    players[id] = { rating: player.rating, rd: player.rd, sigma: player.sigma, lastDate: player.lastDate }
  }
  return players
}

type WalkResult = {
  snapshots: GlickoSnapshot[]
  players: Map<string, GlickoChessPlayer>
  asOfDate: string
  matchCount: number
}

/**
 * Walk classical games in date order. Ratings on a date use only earlier dates.
 * Same-day games share the ratings from the morning of that date.
 * `afterDate` skips games on or before that date, so a saved end-of-day state
 * can continue without replaying earlier results.
 */
function walkGames(
  rows: Array<FeatureRow | GlickoChessGame>,
  initial?: { players: Map<string, GlickoChessPlayer>; asOfDate: string; matchCount: number },
): WalkResult {
  const afterDate = initial?.asOfDate ?? ''
  const ordered = rows
    .map(asGame)
    .filter((row) => !afterDate || row.date > afterDate)
    .sort((left, right) => left.date.localeCompare(right.date) || left.id.localeCompare(right.id))
  const state = initial ? new Map([...initial.players].map(([id, player]) => [id, clonePlayer(player)])) : new Map<string, GlickoChessPlayer>()
  const snapshots: GlickoSnapshot[] = []
  let open = ''
  let pending: GlickoChessGame[] = []
  let matchCount = initial?.matchCount ?? 0
  let asOfDate = initial?.asOfDate ?? ''

  const flush = (date: string) => {
    const morning = new Map<string, GlickoChessPlayer>()
    for (const row of pending) {
      if (!morning.has(row.sideA)) morning.set(row.sideA, readPlayer(state, row.sideA, date))
      if (!morning.has(row.sideB)) morning.set(row.sideB, readPlayer(state, row.sideB, date))
    }
    const games = new Map<string, { rating: number; rd: number; score: number }[]>()
    for (const row of pending) {
      const white = morning.get(row.sideA)
      const black = morning.get(row.sideB)
      if (!white || !black) continue
      snapshots.push({
        id: row.id,
        date: row.date,
        white: { rating: white.rating, rd: white.rd, sigma: white.sigma },
        black: { rating: black.rating, rd: black.rd, sigma: black.sigma },
        actual: row.actual,
      })
      const whiteGames = games.get(row.sideA) ?? []
      whiteGames.push({ rating: black.rating, rd: black.rd, score: scoreOf(row.actual, 'white') })
      games.set(row.sideA, whiteGames)
      const blackGames = games.get(row.sideB) ?? []
      blackGames.push({ rating: white.rating, rd: white.rd, score: scoreOf(row.actual, 'black') })
      games.set(row.sideB, blackGames)
      matchCount += 1
    }
    for (const [id, player] of morning) {
      const next = updateGlickoPeriod(player, games.get(id) ?? [], GLICKO_CHESS_PARAMETERS.tau, {
        minRd: GLICKO_CHESS_PARAMETERS.minRd,
        maxRd: GLICKO_CHESS_PARAMETERS.maxRd,
      })
      state.set(id, { ...next, lastDate: date })
    }
    asOfDate = date
    pending = []
  }

  for (const row of ordered) {
    if (open && row.date !== open) flush(open)
    open = row.date
    pending.push(row)
  }
  if (open) flush(open)
  return { snapshots, players: state, asOfDate, matchCount }
}

export function walkGlickoChess(rows: FeatureRow[]): GlickoSnapshot[] {
  return walkGames(rows).snapshots
}

export function walkGlickoChessGames(rows: GlickoChessGame[]): GlickoSnapshot[] {
  return walkGames(rows).snapshots
}

function chessActual(record: BacktestRecord): 0 | 1 | 2 | null {
  if (record.outcome === 'win') return 0
  if (record.outcome === 'draw') return 1
  if (record.outcome === 'loss') return 2
  return null
}

/** Scoreable classical games, White as side A, matching the held-out study. */
export function glickoGamesFromChessRecords(records: BacktestRecord[]): GlickoChessGame[] {
  const games: GlickoChessGame[] = []
  for (const record of records) {
    if (!record.scoreable) continue
    const actual = chessActual(record)
    if (actual == null) continue
    games.push({
      id: record.id,
      date: record.eventDate,
      sideA: record.personId,
      sideB: record.opponentId,
      actual,
    })
  }
  return games.sort((left, right) => left.date.localeCompare(right.date) || left.id.localeCompare(right.id))
}

export function glickoChessProbabilities(snapshot: GlickoSnapshot, fit: GlickoChessFit): number[] {
  const shrunk = shrinkPair(snapshot.white.rating, snapshot.black.rating, snapshot.white.rd, snapshot.black.rd)
  const white = shrunk.a + fit.whiteElo
  const black = shrunk.b
  const gap = Math.abs(white - black) / GLICKO_CHESS_PARAMETERS.scale
  const nu = Math.max(0.05, fit.nu0 + fit.nuSlope * gap)
  const probabilities = davidsonProbabilities(white, black, nu, GLICKO_CHESS_PARAMETERS.scale)
  return [probabilities.aWin, probabilities.draw, probabilities.bWin]
}

function snapshotLoss(snapshots: GlickoSnapshot[], fit: GlickoChessFit): number {
  return meanLogLoss(snapshots.map((snapshot) => ({ probabilities: glickoChessProbabilities(snapshot, fit), actual: snapshot.actual })))
}

/** White advantage and the draw curve are fit on the training snapshots only. */
export function fitGlickoChess(train: GlickoSnapshot[]): GlickoChessFit {
  if (train.length === 0) throw new Error('Glicko-2 chess fit has no training games.')
  let best: GlickoChessFit = { whiteElo: 0, nu0: 0.55, nuSlope: 0 }
  let bestLoss = snapshotLoss(train, best)
  for (const whiteElo of WHITE_GRID) {
    for (const nu0 of NU0_GRID) {
      for (const nuSlope of SLOPE_GRID) {
        const candidate = { whiteElo, nu0, nuSlope }
        const loss = snapshotLoss(train, candidate)
        if (loss + 1e-12 < bestLoss) {
          best = candidate
          bestLoss = loss
        }
      }
    }
  }
  return best
}

export function predictGlickoChess(snapshots: Map<string, GlickoSnapshot>, fit: GlickoChessFit, id: string): number[] {
  const snapshot = snapshots.get(id)
  if (!snapshot) throw new Error(`Glicko-2 snapshot missing for ${id}.`)
  return glickoChessProbabilities(snapshot, fit)
}

export function captureGlickoChessState(rows: Array<FeatureRow | GlickoChessGame>, fit: GlickoChessFit): GlickoChessState {
  const walked = walkGames(rows)
  return {
    schema: 'glicko-chess/1',
    asOfDate: walked.asOfDate,
    matchCount: walked.matchCount,
    whiteElo: fit.whiteElo,
    nu0: fit.nu0,
    nuSlope: fit.nuSlope,
    parameters: { ...GLICKO_CHESS_PARAMETERS },
    players: sortedPlayers(walked.players),
  }
}

export function parseGlickoChessState(value: unknown): GlickoChessState {
  if (!value || typeof value !== 'object') throw new Error('Glicko-2 chess state must be an object.')
  const saved = value as Partial<GlickoChessState>
  if (saved.schema !== 'glicko-chess/1') throw new Error('Unknown Glicko-2 chess state schema.')
  if (
    !saved.asOfDate ||
    typeof saved.matchCount !== 'number' ||
    typeof saved.whiteElo !== 'number' ||
    typeof saved.nu0 !== 'number' ||
    typeof saved.nuSlope !== 'number' ||
    !saved.players ||
    !saved.parameters
  ) {
    throw new Error('Glicko-2 chess state is missing required fields.')
  }
  return {
    schema: 'glicko-chess/1',
    asOfDate: saved.asOfDate,
    matchCount: saved.matchCount,
    whiteElo: saved.whiteElo,
    nu0: saved.nu0,
    nuSlope: saved.nuSlope,
    parameters: saved.parameters,
    players: saved.players,
  }
}

/**
 * Apply only games strictly after `saved.asOfDate`. Same-day games still
 * share the morning ratings of that later date.
 */
export function updateGlickoChessFromState(
  saved: GlickoChessState,
  rows: Array<FeatureRow | GlickoChessGame>,
): { state: GlickoChessState; snapshots: GlickoSnapshot[] } {
  const walked = walkGames(rows, {
    players: playersFromState(saved),
    asOfDate: saved.asOfDate,
    matchCount: saved.matchCount,
  })
  return {
    snapshots: walked.snapshots,
    state: {
      schema: 'glicko-chess/1',
      asOfDate: walked.asOfDate || saved.asOfDate,
      matchCount: walked.matchCount,
      whiteElo: saved.whiteElo,
      nu0: saved.nu0,
      nuSlope: saved.nuSlope,
      parameters: { ...saved.parameters },
      players: sortedPlayers(walked.players),
    },
  }
}

/**
 * Score an upcoming game from the saved end-of-day state. The game date
 * must be strictly after `asOfDate`, because that day's morning ratings are
 * already replaced by the end-of-day update. Order is White, draw, Black.
 */
export function predictFromGlickoChessState(
  saved: GlickoChessState,
  fixture: { white: string; black: string; date: string },
): number[] {
  if (fixture.date <= saved.asOfDate) {
    throw new Error(`Glicko-2 chess prediction needs a date after ${saved.asOfDate}.`)
  }
  const players = playersFromState(saved)
  const white = readPlayer(players, fixture.white, fixture.date)
  const black = readPlayer(players, fixture.black, fixture.date)
  return glickoChessProbabilities(
    {
      id: `${fixture.white}-${fixture.black}-${fixture.date}`,
      date: fixture.date,
      white: { rating: white.rating, rd: white.rd, sigma: white.sigma },
      black: { rating: black.rating, rd: black.rd, sigma: black.sigma },
      actual: 0,
    },
    { whiteElo: saved.whiteElo, nu0: saved.nu0, nuSlope: saved.nuSlope },
  )
}
