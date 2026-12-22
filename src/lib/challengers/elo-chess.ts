import { studyPeople, toStudyResults } from '../backtests/dataset'
import type { BacktestRecord } from '../backtests/types'
import { blendedSide, dayBefore, forecastFixture, formRating } from '../predictions/forecast'
import {
  CHESS_CONTEXT_DEFAULT,
  CHESS_NU0_GRID,
  CHESS_NU_SLOPE_GRID,
  CHESS_WHITE_GRID,
  chessDrawNu,
  contextProbabilities,
} from '../predictions/method030'
import { scoreCategory } from '../scoring/engine'
import type { EnginePerson, EngineResult, ScoreOutput, ScoringConfig } from '../scoring/types'
import { ratingGap } from './walk'

export type EloChessPlayerState = {
  elo: number
  rd: number
  form: number | null
  blended: number
  lastDate: string | null
}

export type EloChessResult = {
  id: string
  personId: string
  opponentId: string
  eventId: string
  eventDate: string
  eventTier: number
  outcome: 'win' | 'loss' | 'draw'
  timeControl: 'classical' | 'rapid' | 'blitz' | 'bullet' | null
  venue: string | null
  sourceUrl: string
}

export type EloChessContextState = {
  whiteElo: number
  nu0: number
  nuSlope: number
  matchesUsed: number
  /** Cumulative log loss of each White / ν0 / slope cell, so later games can continue the fit. */
  cells: number[]
}

export type EloChessState = {
  schema: 'elo-chess-champion/1'
  championId: string
  championVersion: string
  asOfDate: string
  matchCount: number
  window: {
    windowMonths: number
    decayHalfLifeMonths: number
    recentWeightFactor: number
    kFactor: number
    scale: number
    initial: number
  }
  context: EloChessContextState
  /**
   * The champion rating is recomputed from the rolling window. The 0.3.0 White
   * offset and draw curve are fit on every earlier game, including games that
   * have already left that window, so the saved file keeps the full scoreable
   * history rather than the in-window slice alone.
   */
  results: EloChessResult[]
  players: Record<string, EloChessPlayerState>
  config: ScoringConfig
}

function engineResults(rows: EloChessResult[]): EngineResult[] {
  return rows.map((row) => ({
    id: row.id,
    personId: row.personId,
    opponentId: row.opponentId,
    eventId: row.eventId,
    eventDate: row.eventDate,
    eventTier: row.eventTier,
    outcome: row.outcome,
    cricketFormat: null,
    timeControl: row.timeControl,
    status: 'verified',
    secondSourceUrl: row.sourceUrl,
  }))
}

function compactResults(records: BacktestRecord[]): EloChessResult[] {
  const byId = new Map(records.map((record) => [record.id, record]))
  return toStudyResults(records)
    .filter((result) => result.opponentId && (result.outcome === 'win' || result.outcome === 'loss' || result.outcome === 'draw'))
    .map((result) => {
      const record = byId.get(result.id)
      const timeControl = result.timeControl
      return {
        id: result.id,
        personId: result.personId,
        opponentId: result.opponentId as string,
        eventId: result.eventId,
        eventDate: result.eventDate,
        eventTier: result.eventTier,
        outcome: result.outcome as 'win' | 'loss' | 'draw',
        timeControl:
          timeControl === 'classical' || timeControl === 'rapid' || timeControl === 'blitz' || timeControl === 'bullet'
            ? timeControl
            : 'classical',
        venue: record?.venue ?? null,
        sourceUrl: result.secondSourceUrl ?? '',
      }
    })
    .sort((left, right) => left.eventDate.localeCompare(right.eventDate) || left.id.localeCompare(right.id))
}

export function recordsFromEloChessState(saved: EloChessState): BacktestRecord[] {
  return saved.results.map((row) => ({
    id: row.id,
    matchId: row.eventId,
    eventDate: row.eventDate,
    eventName: 'Game',
    eventTier: row.eventTier,
    personId: row.personId,
    opponentId: row.opponentId,
    outcome: row.outcome,
    scoreable: true,
    resultLabel: row.outcome,
    timeControl: row.timeControl ?? 'classical',
    homeId: null,
    sourceUrl: row.sourceUrl,
    checkedOn: saved.asOfDate,
    credit: 'Lichess data, CC0. https://lichess.org/',
    secondSourceUrl: null,
    venue: row.venue,
  }))
}

function peopleFor(results: EloChessResult[], extra: string[] = []): EnginePerson[] {
  const ids = new Set(extra)
  for (const result of results) {
    ids.add(result.personId)
    ids.add(result.opponentId)
  }
  return [...ids].sort().map((id) => ({ id, status: 'active' as const }))
}

function ratePlayers(config: ScoringConfig, results: EloChessResult[], asOf: string): Record<string, EloChessPlayerState> {
  const engine = engineResults(results)
  const people = peopleFor(results)
  const prepared = scoreCategory({ config, people, results: engine, asOf }, { rankBands: false })
  const players: Record<string, EloChessPlayerState> = {}
  for (const person of people) {
    const side = blendedSide(config, engine, prepared, person.id, asOf)
    const dates = results
      .filter((result) => result.personId === person.id || result.opponentId === person.id)
      .map((result) => result.eventDate)
      .sort()
    players[person.id] = {
      elo: side.rating,
      rd: side.rd,
      form: formRating(person.id, engine, asOf, config),
      blended: side.blended,
      lastDate: dates[dates.length - 1] ?? null,
    }
  }
  return players
}

function windowMeta(config: ScoringConfig): EloChessState['window'] {
  return {
    windowMonths: config.windowMonths,
    decayHalfLifeMonths: config.decayHalfLifeMonths,
    recentWeightFactor: config.forecast?.recentWeightFactor ?? 1,
    kFactor: config.elo.kFactor,
    scale: config.elo.scale,
    initial: config.elo.initial,
  }
}

function sortedPlayers(players: Record<string, EloChessPlayerState>): Record<string, EloChessPlayerState> {
  const out: Record<string, EloChessPlayerState> = {}
  for (const id of Object.keys(players).sort((left, right) => left.localeCompare(right))) {
    const player = players[id]
    if (player) out[id] = player
  }
  return out
}

const CONTEXT_FLOOR = 1e-15
const CONTEXT_TIE = 1e-6
const CONTEXT_CELLS = CHESS_WHITE_GRID.length * CHESS_NU0_GRID.length * CHESS_NU_SLOPE_GRID.length

function chessParamsAt(index: number): { whiteElo: number; nu0: number; nuSlope: number } {
  const slopeCount = CHESS_NU_SLOPE_GRID.length
  const block = CHESS_NU0_GRID.length * slopeCount
  const whiteIndex = Math.floor(index / block)
  const rest = index % block
  return {
    whiteElo: CHESS_WHITE_GRID[whiteIndex] ?? 0,
    nu0: CHESS_NU0_GRID[Math.floor(rest / slopeCount)] ?? CHESS_CONTEXT_DEFAULT.nu0,
    nuSlope: CHESS_NU_SLOPE_GRID[rest % slopeCount] ?? 0,
  }
}

function chessTie(
  candidate: { whiteElo: number; nu0: number; nuSlope: number },
  best: { whiteElo: number; nu0: number; nuSlope: number },
): boolean {
  const whiteGap = Math.abs(candidate.whiteElo) - Math.abs(best.whiteElo)
  if (whiteGap !== 0) return whiteGap < 0
  const slopeGap = candidate.nuSlope - best.nuSlope
  if (slopeGap !== 0) return slopeGap < 0
  const nuGap = Math.abs(candidate.nu0 - 0.55) - Math.abs(best.nu0 - 0.55)
  if (nuGap !== 0) return nuGap < 0
  return candidate.nu0 < best.nu0
}

function chessContextParams(cells: number[], count: number): { whiteElo: number; nu0: number; nuSlope: number } {
  if (count === 0) return { ...CHESS_CONTEXT_DEFAULT }
  let best = 0
  for (let index = 1; index < cells.length; index += 1) {
    const betterLoss = (cells[index] ?? 0) < (cells[best] ?? 0) - CONTEXT_TIE
    const tied = Math.abs((cells[index] ?? 0) - (cells[best] ?? 0)) <= CONTEXT_TIE && chessTie(chessParamsAt(index), chessParamsAt(best))
    if (betterLoss || tied) best = index
  }
  return chessParamsAt(best)
}

function addChessContextRow(
  cells: number[],
  row: { ratingA: number; ratingB: number; rdA: number; rdB: number; actual: 'a' | 'b' | 'draw'; scale: number },
): void {
  const average = (row.ratingA + row.ratingB) / 2
  let index = 0
  for (const whiteElo of CHESS_WHITE_GRID) {
    for (const nu0 of CHESS_NU0_GRID) {
      for (const nuSlope of CHESS_NU_SLOPE_GRID) {
        const nu = chessDrawNu(nu0, nuSlope, average)
        const probabilities = contextProbabilities({
          ...row,
          bonusA: whiteElo,
          bonusB: 0,
          nu,
        })
        const probability = row.actual === 'draw' ? probabilities.draw : row.actual === 'a' ? probabilities.aWin : probabilities.bWin
        cells[index] = (cells[index] ?? 0) + -Math.log(Math.min(1, Math.max(probability, CONTEXT_FLOOR)))
        index += 1
      }
    }
  }
}

function preparedFor(
  config: ScoringConfig,
  people: EnginePerson[],
  results: EngineResult[],
  asOf: string,
  cache: Map<string, ScoreOutput>,
): ScoreOutput {
  const cached = cache.get(asOf)
  if (cached) return cached
  const prepared = scoreCategory({ config, people, results, asOf }, { rankBands: false })
  cache.set(asOf, prepared)
  return prepared
}

function chessActual(outcome: EloChessResult['outcome']): 'a' | 'b' | 'draw' {
  if (outcome === 'win') return 'a'
  if (outcome === 'draw') return 'draw'
  return 'b'
}

/**
 * Expanding White-offset and draw-curve fit. Same-day games share the morning
 * ratings of that date. `afterDate` continues from a saved cell tally.
 */
function fitChessContext(
  config: ScoringConfig,
  results: EloChessResult[],
  records: BacktestRecord[],
  afterDate = '',
  initial?: EloChessContextState,
): EloChessContextState {
  const engine = toStudyResults(records)
  const people = studyPeople(records)
  const cache = new Map<string, ScoreOutput>()
  const cells = initial ? [...initial.cells] : new Array<number>(CONTEXT_CELLS).fill(0)
  let count = initial?.matchesUsed ?? 0
  const dated = results
    .filter((result) => !afterDate || result.eventDate > afterDate)
    .sort((left, right) => left.eventDate.localeCompare(right.eventDate) || left.id.localeCompare(right.id))
  const byDate = new Map<string, EloChessResult[]>()
  for (const result of dated) {
    const list = byDate.get(result.eventDate) ?? []
    list.push(result)
    byDate.set(result.eventDate, list)
  }
  for (const date of [...byDate.keys()].sort()) {
    const asOf = dayBefore(date)
    const prepared = preparedFor(config, people, engine, asOf, cache)
    for (const result of byDate.get(date) ?? []) {
      const white = blendedSide(config, engine, prepared, result.personId, asOf)
      const black = blendedSide(config, engine, prepared, result.opponentId, asOf)
      addChessContextRow(cells, {
        ratingA: white.blended,
        ratingB: black.blended,
        rdA: white.rd,
        rdB: black.rd,
        actual: chessActual(result.outcome),
        scale: config.elo.scale,
      })
      count += 1
    }
  }
  const params = chessContextParams(cells, count)
  return { ...params, matchesUsed: count, cells }
}

/** End-of-day champion state after every scoreable game on or before the latest date. */
export function captureEloChessState(input: {
  records: BacktestRecord[]
  config: ScoringConfig
  championId: string
  championVersion: string
}): EloChessState {
  const results = compactResults(input.records)
  if (results.length === 0) throw new Error('Chess Elo champion state has no scoreable games.')
  const asOfDate = results[results.length - 1].eventDate
  return {
    schema: 'elo-chess-champion/1',
    championId: input.championId,
    championVersion: input.championVersion,
    asOfDate,
    matchCount: results.length,
    window: windowMeta(input.config),
    context: fitChessContext(input.config, results, input.records),
    results,
    players: sortedPlayers(ratePlayers(input.config, results, asOfDate)),
    config: input.config,
  }
}

export function parseEloChessState(value: unknown): EloChessState {
  if (!value || typeof value !== 'object') throw new Error('Chess Elo state must be an object.')
  const saved = value as Partial<EloChessState>
  if (saved.schema !== 'elo-chess-champion/1') throw new Error('Unknown chess Elo state schema.')
  if (
    !saved.asOfDate ||
    typeof saved.matchCount !== 'number' ||
    !saved.results ||
    !saved.players ||
    !saved.config ||
    !saved.window ||
    !saved.context ||
    !Array.isArray(saved.context.cells)
  ) {
    throw new Error('Chess Elo state is missing required fields.')
  }
  return saved as EloChessState
}

/**
 * Apply only scoreable games strictly after `asOfDate`. The champion window
 * is then rebuilt for the new end-of-day `asOfDate`. Same-day games stay out
 * of the morning ratings used for that date.
 */
export function updateEloChessFromState(saved: EloChessState, records: BacktestRecord[]): EloChessState {
  const incoming = compactResults(records).filter((result) => result.eventDate > saved.asOfDate)
  if (incoming.length === 0) return saved
  const asOfDate = incoming[incoming.length - 1].eventDate
  const results = [...saved.results, ...incoming].sort(
    (left, right) => left.eventDate.localeCompare(right.eventDate) || left.id.localeCompare(right.id),
  )
  const rebuilt = recordsFromEloChessState({ ...saved, results, asOfDate })
  return {
    ...saved,
    asOfDate,
    matchCount: saved.matchCount + incoming.length,
    context: fitChessContext(saved.config, results, rebuilt, saved.asOfDate, saved.context),
    results,
    players: sortedPlayers(ratePlayers(saved.config, results, asOfDate)),
  }
}

/**
 * Champion probabilities for an upcoming game. Ratings and the White offset
 * use earlier dates only, so a game on `asOfDate` itself cannot be scored
 * from end-of-day state. Order is White, draw, Black.
 */
export function predictEloChessFromState(
  saved: EloChessState,
  fixture: { white: string; black: string; date: string },
): number[] {
  if (fixture.date <= saved.asOfDate) {
    throw new Error(`Chess Elo prediction needs a date after ${saved.asOfDate}.`)
  }
  const records = recordsFromEloChessState(saved)
  const results = toStudyResults(records)
  const people = studyPeople(records)
  for (const id of [fixture.white, fixture.black]) {
    if (!people.some((person) => person.id === id)) people.push({ id, status: 'active' })
  }
  const asOf = dayBefore(fixture.date)
  const prepared = scoreCategory({ config: saved.config, people, results, asOf }, { rankBands: false })
  const white = blendedSide(saved.config, results, prepared, fixture.white, asOf)
  const black = blendedSide(saved.config, results, prepared, fixture.black, asOf)
  const forecast = forecastFixture({
    config: saved.config,
    people,
    results,
    startsOn: fixture.date,
    shape: 'head-to-head',
    entrants: [
      { personId: fixture.white, side: 'a' },
      { personId: fixture.black, side: 'b' },
    ],
    timeControl: 'classical',
    prepared,
    scoreOptions: { rankBands: false },
    context: {
      ratingA: white.blended,
      ratingB: black.blended,
      bonusA: saved.context.whiteElo,
      bonusB: 0,
      nu: chessDrawNu(saved.context.nu0, saved.context.nuSlope, (white.blended + black.blended) / 2),
    },
  })
  const byId = new Map(forecast.outcomes.map((outcome) => [outcome.id, outcome.probability]))
  const whiteWin = byId.get(fixture.white)
  const draw = byId.get('draw')
  const blackWin = byId.get(fixture.black)
  if (whiteWin == null || draw == null || blackWin == null) throw new Error('Champion forecast is missing an outcome.')
  return [whiteWin, draw, blackWin]
}

/** Pre-match blended rating gap, White minus Black, divided by the Elo scale. */
export function eloChessGapFromState(
  saved: EloChessState,
  fixture: { white: string; black: string; date: string },
): number {
  if (fixture.date <= saved.asOfDate) {
    throw new Error(`Chess Elo gap needs a date after ${saved.asOfDate}.`)
  }
  return ratingGap({
    config: saved.config,
    records: recordsFromEloChessState(saved),
    startsOn: fixture.date,
    sideA: fixture.white,
    sideB: fixture.black,
  })
}

/** Morning ratings for a later date, used by tests that check same-day isolation. */
export function eloChessMorningRatings(
  saved: EloChessState,
  date: string,
): { asOf: string; players: Record<string, EloChessPlayerState> } {
  if (date <= saved.asOfDate) {
    throw new Error(`Chess Elo morning ratings need a date after ${saved.asOfDate}.`)
  }
  const asOf = dayBefore(date)
  return { asOf, players: sortedPlayers(ratePlayers(saved.config, saved.results, asOf)) }
}
