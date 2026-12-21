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

const INITIAL: GlickoChessPlayer = { rating: 1500, rd: 350, sigma: 0.06, lastDate: null }
const TAU = 0.5
const MIN_RD = 40
const MAX_RD = 350
const PERIOD_DAYS = 7
const SCALE = 400

const WHITE_GRID = [0, 15, 30, 45, 60, 80, 100, 120]
const NU0_GRID = [0.4, 0.8, 1.2, 1.8, 2.4, 3.2]
const SLOPE_GRID = [0, 0.25, 0.5, 1, 1.5, 2]

function clonePlayer(player: GlickoChessPlayer): GlickoChessPlayer {
  return { rating: player.rating, rd: player.rd, sigma: player.sigma, lastDate: player.lastDate }
}

function readPlayer(state: Map<string, GlickoChessPlayer>, id: string, date: string): GlickoChessPlayer {
  const current = clonePlayer(state.get(id) ?? INITIAL)
  if (current.lastDate) {
    const idle = Math.floor(daysBetween(current.lastDate, date) / PERIOD_DAYS)
    const inflated = inflateDeviation(current, idle, MAX_RD)
    current.rd = Math.max(MIN_RD, inflated.rd)
  }
  return current
}

function scoreOf(actual: number, side: 'white' | 'black'): number {
  if (actual === 1) return 0.5
  if (side === 'white') return actual === 0 ? 1 : 0
  return actual === 2 ? 1 : 0
}

/**
 * Walk classical games in date order. Ratings on a date use only earlier dates.
 * Same-day games share the ratings from the morning of that date.
 */
export function walkGlickoChess(rows: FeatureRow[]): GlickoSnapshot[] {
  const ordered = [...rows].sort((left, right) => left.date.localeCompare(right.date) || left.id.localeCompare(right.id))
  const state = new Map<string, GlickoChessPlayer>()
  const snapshots: GlickoSnapshot[] = []
  let open = ''
  let pending: FeatureRow[] = []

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
    }
    for (const [id, player] of morning) {
      const next = updateGlickoPeriod(player, games.get(id) ?? [], TAU, { minRd: MIN_RD, maxRd: MAX_RD })
      state.set(id, { ...next, lastDate: date })
    }
    pending = []
  }

  for (const row of ordered) {
    if (row.sport !== 'chess') throw new Error('Glicko-2 chess walk expects chess rows.')
    if (open && row.date !== open) flush(open)
    open = row.date
    pending.push(row)
  }
  if (open) flush(open)
  return snapshots
}

export function glickoChessProbabilities(snapshot: GlickoSnapshot, fit: GlickoChessFit): number[] {
  const shrunk = shrinkPair(snapshot.white.rating, snapshot.black.rating, snapshot.white.rd, snapshot.black.rd)
  const white = shrunk.a + fit.whiteElo
  const black = shrunk.b
  const gap = Math.abs(white - black) / SCALE
  const nu = Math.max(0.05, fit.nu0 + fit.nuSlope * gap)
  const probabilities = davidsonProbabilities(white, black, nu, SCALE)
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
