import { shrinkPair } from '../predictions/forecast'
import { daysBetween } from '../scoring/dates'
import { inflateDeviation, updateGlickoPeriod, type GlickoPlayer } from '../scoring/glicko'
import { clipProbability, meanLogLoss } from './probs'
import type { FeatureRow } from './study'

export type GlickoCricketPlayer = GlickoPlayer & { lastDate: string | null }

export type GlickoCricketSnapshot = {
  id: string
  date: string
  a: GlickoPlayer
  b: GlickoPlayer
  home: number
  actual: number
}

export type GlickoCricketFit = {
  homeElo: number
}

const INITIAL: GlickoCricketPlayer = { rating: 1500, rd: 350, sigma: 0.06, lastDate: null }
const TAU = 0.5
const MIN_RD = 40
const MAX_RD = 350
const PERIOD_DAYS = 7
const SCALE = 400
const HOME_GRID = [0, 15, 30, 45, 60, 80, 100, 120]

function clonePlayer(player: GlickoCricketPlayer): GlickoCricketPlayer {
  return { rating: player.rating, rd: player.rd, sigma: player.sigma, lastDate: player.lastDate }
}

function readPlayer(state: Map<string, GlickoCricketPlayer>, id: string, date: string): GlickoCricketPlayer {
  const current = clonePlayer(state.get(id) ?? INITIAL)
  if (current.lastDate) {
    const idle = Math.floor(daysBetween(current.lastDate, date) / PERIOD_DAYS)
    const inflated = inflateDeviation(current, idle, MAX_RD)
    current.rd = Math.max(MIN_RD, inflated.rd)
  }
  return current
}

function scoreOf(actual: number, side: 'a' | 'b'): number {
  if (side === 'a') return actual === 0 ? 1 : 0
  return actual === 1 ? 1 : 0
}

/**
 * Walk decisive cricket matches in date order. Ratings on a date use only
 * earlier dates. Same-day matches share the ratings from the morning of that
 * date. Draws are already absent: the cricket study keeps wins and losses only.
 */
export function walkGlickoCricket(rows: FeatureRow[]): GlickoCricketSnapshot[] {
  const ordered = [...rows].sort((left, right) => left.date.localeCompare(right.date) || left.id.localeCompare(right.id))
  const state = new Map<string, GlickoCricketPlayer>()
  const snapshots: GlickoCricketSnapshot[] = []
  let open = ''
  let pending: FeatureRow[] = []

  const flush = (date: string) => {
    const morning = new Map<string, GlickoCricketPlayer>()
    for (const row of pending) {
      if (!morning.has(row.sideA)) morning.set(row.sideA, readPlayer(state, row.sideA, date))
      if (!morning.has(row.sideB)) morning.set(row.sideB, readPlayer(state, row.sideB, date))
    }
    const games = new Map<string, { rating: number; rd: number; score: number }[]>()
    for (const row of pending) {
      const a = morning.get(row.sideA)
      const b = morning.get(row.sideB)
      if (!a || !b) continue
      snapshots.push({
        id: row.id,
        date: row.date,
        a: { rating: a.rating, rd: a.rd, sigma: a.sigma },
        b: { rating: b.rating, rd: b.rd, sigma: b.sigma },
        home: row.home,
        actual: row.actual,
      })
      const aGames = games.get(row.sideA) ?? []
      aGames.push({ rating: b.rating, rd: b.rd, score: scoreOf(row.actual, 'a') })
      games.set(row.sideA, aGames)
      const bGames = games.get(row.sideB) ?? []
      bGames.push({ rating: a.rating, rd: a.rd, score: scoreOf(row.actual, 'b') })
      games.set(row.sideB, bGames)
    }
    for (const [id, player] of morning) {
      const next = updateGlickoPeriod(player, games.get(id) ?? [], TAU, { minRd: MIN_RD, maxRd: MAX_RD })
      state.set(id, { ...next, lastDate: date })
    }
    pending = []
  }

  for (const row of ordered) {
    if (row.sport !== 'cricket') throw new Error('Glicko-2 cricket walk expects cricket rows.')
    if (open && row.date !== open) flush(open)
    open = row.date
    pending.push(row)
  }
  if (open) flush(open)
  return snapshots
}

export function glickoCricketProbabilities(snapshot: GlickoCricketSnapshot, fit: GlickoCricketFit): number[] {
  const shrunk = shrinkPair(snapshot.a.rating, snapshot.b.rating, snapshot.a.rd, snapshot.b.rd)
  const ratingA = shrunk.a + (snapshot.home === 1 ? fit.homeElo : 0)
  const ratingB = shrunk.b + (snapshot.home === -1 ? fit.homeElo : 0)
  const sideA = clipProbability(1 / (1 + 10 ** ((ratingB - ratingA) / SCALE)))
  return [sideA, 1 - sideA]
}

function snapshotLoss(snapshots: GlickoCricketSnapshot[], fit: GlickoCricketFit): number {
  return meanLogLoss(snapshots.map((snapshot) => ({ probabilities: glickoCricketProbabilities(snapshot, fit), actual: snapshot.actual })))
}

/** Home advantage is fit on the training snapshots only. Cricket has no draw curve. */
export function fitGlickoCricket(train: GlickoCricketSnapshot[]): GlickoCricketFit {
  if (train.length === 0) throw new Error('Glicko-2 cricket fit has no training matches.')
  let best: GlickoCricketFit = { homeElo: 0 }
  let bestLoss = snapshotLoss(train, best)
  for (const homeElo of HOME_GRID) {
    const candidate = { homeElo }
    const loss = snapshotLoss(train, candidate)
    if (loss + 1e-12 < bestLoss) {
      best = candidate
      bestLoss = loss
    }
  }
  return best
}

export function predictGlickoCricket(snapshots: Map<string, GlickoCricketSnapshot>, fit: GlickoCricketFit, id: string): number[] {
  const snapshot = snapshots.get(id)
  if (!snapshot) throw new Error(`Glicko-2 snapshot missing for ${id}.`)
  return glickoCricketProbabilities(snapshot, fit)
}
