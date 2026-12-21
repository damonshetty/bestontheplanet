import type { BacktestRecord } from '../backtests/types'
import { shrinkPair } from '../predictions/forecast'
import { daysBetween } from '../scoring/dates'
import { inflateDeviation, updateGlickoPeriod, type GlickoPlayer } from '../scoring/glicko'
import { clipProbability, meanLogLoss } from './probs'
import type { FeatureRow } from './study'
import { orientCricket } from './walk'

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

export type GlickoCricketMatch = {
  id: string
  date: string
  sideA: string
  sideB: string
  home: number
  actual: number
}

export type GlickoCricketParameters = {
  tau: number
  minRd: number
  maxRd: number
  periodDays: number
  scale: number
  initialRating: number
  initialRd: number
  initialSigma: number
}

export type GlickoCricketTeamState = {
  rating: number
  rd: number
  sigma: number
  lastDate: string | null
}

export type GlickoCricketState = {
  schema: 'glicko-cricket/1'
  asOfDate: string
  matchCount: number
  homeElo: number
  parameters: GlickoCricketParameters
  teams: Record<string, GlickoCricketTeamState>
}

export const GLICKO_CRICKET_PARAMETERS: GlickoCricketParameters = {
  tau: 0.5,
  minRd: 40,
  maxRd: 350,
  periodDays: 7,
  scale: 400,
  initialRating: 1500,
  initialRd: 350,
  initialSigma: 0.06,
}

const INITIAL: GlickoCricketPlayer = {
  rating: GLICKO_CRICKET_PARAMETERS.initialRating,
  rd: GLICKO_CRICKET_PARAMETERS.initialRd,
  sigma: GLICKO_CRICKET_PARAMETERS.initialSigma,
  lastDate: null,
}
const HOME_GRID = [0, 15, 30, 45, 60, 80, 100, 120]

function clonePlayer(player: GlickoCricketPlayer): GlickoCricketPlayer {
  return { rating: player.rating, rd: player.rd, sigma: player.sigma, lastDate: player.lastDate }
}

function readPlayer(state: Map<string, GlickoCricketPlayer>, id: string, date: string): GlickoCricketPlayer {
  const current = clonePlayer(state.get(id) ?? INITIAL)
  if (current.lastDate) {
    const idle = Math.floor(daysBetween(current.lastDate, date) / GLICKO_CRICKET_PARAMETERS.periodDays)
    const inflated = inflateDeviation(current, idle, GLICKO_CRICKET_PARAMETERS.maxRd)
    current.rd = Math.max(GLICKO_CRICKET_PARAMETERS.minRd, inflated.rd)
  }
  return current
}

function scoreOf(actual: number, side: 'a' | 'b'): number {
  if (side === 'a') return actual === 0 ? 1 : 0
  return actual === 1 ? 1 : 0
}

function asMatch(row: FeatureRow | GlickoCricketMatch): GlickoCricketMatch {
  if ('sport' in row && row.sport !== 'cricket') throw new Error('Glicko-2 cricket walk expects cricket rows.')
  return {
    id: row.id,
    date: row.date,
    sideA: row.sideA,
    sideB: row.sideB,
    home: row.home,
    actual: row.actual,
  }
}

function teamsFromState(saved?: GlickoCricketState): Map<string, GlickoCricketPlayer> {
  const state = new Map<string, GlickoCricketPlayer>()
  if (!saved) return state
  for (const [id, team] of Object.entries(saved.teams)) {
    state.set(id, { rating: team.rating, rd: team.rd, sigma: team.sigma, lastDate: team.lastDate })
  }
  return state
}

function sortedTeams(state: Map<string, GlickoCricketPlayer>): Record<string, GlickoCricketTeamState> {
  const teams: Record<string, GlickoCricketTeamState> = {}
  for (const id of [...state.keys()].sort((left, right) => left.localeCompare(right))) {
    const team = state.get(id)
    if (!team) continue
    teams[id] = { rating: team.rating, rd: team.rd, sigma: team.sigma, lastDate: team.lastDate }
  }
  return teams
}

type WalkResult = {
  snapshots: GlickoCricketSnapshot[]
  teams: Map<string, GlickoCricketPlayer>
  asOfDate: string
  matchCount: number
}

/**
 * Walk decisive cricket matches in date order. Ratings on a date use only
 * earlier dates. Same-day matches share the ratings from the morning of that
 * date. Draws are already absent: the cricket study keeps wins and losses only.
 * `afterDate` skips matches on or before that date, so a saved end-of-day state
 * can continue without replaying earlier results.
 */
function walkMatches(
  rows: Array<FeatureRow | GlickoCricketMatch>,
  initial?: { teams: Map<string, GlickoCricketPlayer>; asOfDate: string; matchCount: number },
): WalkResult {
  const afterDate = initial?.asOfDate ?? ''
  const ordered = rows
    .map(asMatch)
    .filter((row) => !afterDate || row.date > afterDate)
    .sort((left, right) => left.date.localeCompare(right.date) || left.id.localeCompare(right.id))
  const state = initial ? new Map([...initial.teams].map(([id, player]) => [id, clonePlayer(player)])) : new Map<string, GlickoCricketPlayer>()
  const snapshots: GlickoCricketSnapshot[] = []
  let open = ''
  let pending: GlickoCricketMatch[] = []
  let matchCount = initial?.matchCount ?? 0
  let asOfDate = initial?.asOfDate ?? ''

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
      matchCount += 1
    }
    for (const [id, player] of morning) {
      const next = updateGlickoPeriod(player, games.get(id) ?? [], GLICKO_CRICKET_PARAMETERS.tau, {
        minRd: GLICKO_CRICKET_PARAMETERS.minRd,
        maxRd: GLICKO_CRICKET_PARAMETERS.maxRd,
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
  return { snapshots, teams: state, asOfDate, matchCount }
}

export function walkGlickoCricket(rows: FeatureRow[]): GlickoCricketSnapshot[] {
  return walkMatches(rows).snapshots
}

export function walkGlickoCricketMatches(rows: GlickoCricketMatch[]): GlickoCricketSnapshot[] {
  return walkMatches(rows).snapshots
}

function homeSign(homeId: string | null, sideA: string, sideB: string): number {
  if (homeId === sideA) return 1
  if (homeId === sideB) return -1
  return 0
}

/** Decisive cricket matches only, oriented the same way as the held-out study. */
export function glickoMatchesFromCricketRecords(records: BacktestRecord[]): GlickoCricketMatch[] {
  const matches: GlickoCricketMatch[] = []
  for (const record of records) {
    const oriented = orientCricket(record)
    if (!oriented) continue
    matches.push({
      id: record.id,
      date: record.eventDate,
      sideA: oriented.sideA,
      sideB: oriented.sideB,
      home: homeSign(record.homeId, oriented.sideA, oriented.sideB),
      actual: oriented.actual,
    })
  }
  return matches.sort((left, right) => left.date.localeCompare(right.date) || left.id.localeCompare(right.id))
}

export function glickoCricketProbabilities(snapshot: GlickoCricketSnapshot, fit: GlickoCricketFit): number[] {
  const shrunk = shrinkPair(snapshot.a.rating, snapshot.b.rating, snapshot.a.rd, snapshot.b.rd)
  const ratingA = shrunk.a + (snapshot.home === 1 ? fit.homeElo : 0)
  const ratingB = shrunk.b + (snapshot.home === -1 ? fit.homeElo : 0)
  const sideA = clipProbability(1 / (1 + 10 ** ((ratingB - ratingA) / GLICKO_CRICKET_PARAMETERS.scale)))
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

export function captureGlickoCricketState(
  rows: Array<FeatureRow | GlickoCricketMatch>,
  homeElo: number,
): GlickoCricketState {
  const walked = walkMatches(rows)
  return {
    schema: 'glicko-cricket/1',
    asOfDate: walked.asOfDate,
    matchCount: walked.matchCount,
    homeElo,
    parameters: { ...GLICKO_CRICKET_PARAMETERS },
    teams: sortedTeams(walked.teams),
  }
}

export function parseGlickoCricketState(value: unknown): GlickoCricketState {
  if (!value || typeof value !== 'object') throw new Error('Glicko-2 cricket state must be an object.')
  const saved = value as Partial<GlickoCricketState>
  if (saved.schema !== 'glicko-cricket/1') throw new Error('Unknown Glicko-2 cricket state schema.')
  if (!saved.asOfDate || typeof saved.matchCount !== 'number' || typeof saved.homeElo !== 'number' || !saved.teams || !saved.parameters) {
    throw new Error('Glicko-2 cricket state is missing required fields.')
  }
  return {
    schema: 'glicko-cricket/1',
    asOfDate: saved.asOfDate,
    matchCount: saved.matchCount,
    homeElo: saved.homeElo,
    parameters: saved.parameters,
    teams: saved.teams,
  }
}

/**
 * Apply only matches strictly after `saved.asOfDate`. Same-day matches still
 * share the morning ratings of that later date.
 */
export function updateGlickoCricketFromState(
  saved: GlickoCricketState,
  rows: Array<FeatureRow | GlickoCricketMatch>,
): { state: GlickoCricketState; snapshots: GlickoCricketSnapshot[] } {
  const walked = walkMatches(rows, {
    teams: teamsFromState(saved),
    asOfDate: saved.asOfDate,
    matchCount: saved.matchCount,
  })
  return {
    snapshots: walked.snapshots,
    state: {
      schema: 'glicko-cricket/1',
      asOfDate: walked.asOfDate || saved.asOfDate,
      matchCount: walked.matchCount,
      homeElo: saved.homeElo,
      parameters: { ...saved.parameters },
      teams: sortedTeams(walked.teams),
    },
  }
}

/**
 * Score an upcoming fixture from the saved end-of-day state. The fixture date
 * must be strictly after `asOfDate`, because that day's morning ratings are
 * already replaced by the end-of-day update.
 */
export function predictFromGlickoCricketState(
  saved: GlickoCricketState,
  fixture: { sideA: string; sideB: string; date: string; home: number },
): number[] {
  if (fixture.date <= saved.asOfDate) {
    throw new Error(`Glicko-2 cricket prediction needs a date after ${saved.asOfDate}.`)
  }
  const teams = teamsFromState(saved)
  const a = readPlayer(teams, fixture.sideA, fixture.date)
  const b = readPlayer(teams, fixture.sideB, fixture.date)
  return glickoCricketProbabilities(
    {
      id: `${fixture.sideA}-${fixture.sideB}-${fixture.date}`,
      date: fixture.date,
      a: { rating: a.rating, rd: a.rd, sigma: a.sigma },
      b: { rating: b.rating, rd: b.rd, sigma: b.sigma },
      home: fixture.home,
      actual: 0,
    },
    { homeElo: saved.homeElo },
  )
}
