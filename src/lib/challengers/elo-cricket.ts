import { toStudyResults } from '../backtests/dataset'
import type { BacktestRecord } from '../backtests/types'
import { blendedSide, dayBefore, forecastFixture, formRating } from '../predictions/forecast'
import { scoreCategory } from '../scoring/engine'
import { daysBetween, monthsToDays } from '../scoring/dates'
import type { EnginePerson, EngineResult, ScoringConfig } from '../scoring/types'

export type EloCricketTeamState = {
  elo: number
  rd: number
  form: number | null
  blended: number
  lastDate: string | null
}

export type EloCricketResult = {
  id: string
  personId: string
  opponentId: string
  eventId: string
  eventDate: string
  eventTier: number
  outcome: 'win' | 'loss' | 'draw'
  cricketFormat: 'test' | 'odi' | 't20' | null
  sourceUrl: string
}

export type EloCricketState = {
  schema: 'elo-cricket-champion/1'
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
  /**
   * The champion rating is recomputed from the rolling window, not carried as a
   * career Elo. These in-window results are the metadata required for exact parity
   * after `asOfDate`, including same-day morning ratings.
   */
  results: EloCricketResult[]
  teams: Record<string, EloCricketTeamState>
  config: ScoringConfig
}

function engineResults(rows: EloCricketResult[]): EngineResult[] {
  return rows.map((row) => ({
    id: row.id,
    personId: row.personId,
    opponentId: row.opponentId,
    eventId: row.eventId,
    eventDate: row.eventDate,
    eventTier: row.eventTier,
    outcome: row.outcome,
    cricketFormat: row.cricketFormat,
    timeControl: null,
    status: 'verified',
    secondSourceUrl: row.sourceUrl,
  }))
}

function compactResults(records: BacktestRecord[]): EloCricketResult[] {
  return toStudyResults(records)
    .filter((result) => result.opponentId && (result.outcome === 'win' || result.outcome === 'loss' || result.outcome === 'draw'))
    .map((result) => ({
      id: result.id,
      personId: result.personId,
      opponentId: result.opponentId as string,
      eventId: result.eventId,
      eventDate: result.eventDate,
      eventTier: result.eventTier,
      outcome: result.outcome as 'win' | 'loss' | 'draw',
      cricketFormat: result.cricketFormat === 'test' || result.cricketFormat === 'odi' || result.cricketFormat === 't20' ? result.cricketFormat : null,
      sourceUrl: result.secondSourceUrl ?? '',
    }))
    .sort((left, right) => left.eventDate.localeCompare(right.eventDate) || left.id.localeCompare(right.id))
}

function inWindow(results: EloCricketResult[], asOf: string, windowMonths: number): EloCricketResult[] {
  const windowDays = monthsToDays(windowMonths)
  return results.filter((result) => {
    const age = daysBetween(result.eventDate, asOf)
    return age >= 0 && age <= windowDays
  })
}

function peopleFor(results: EloCricketResult[], extra: string[] = []): EnginePerson[] {
  const ids = new Set(extra)
  for (const result of results) {
    ids.add(result.personId)
    ids.add(result.opponentId)
  }
  return [...ids].sort().map((id) => ({ id, status: 'active' as const }))
}

function rateTeams(config: ScoringConfig, results: EloCricketResult[], asOf: string): Record<string, EloCricketTeamState> {
  const engine = engineResults(results)
  const people = peopleFor(results)
  const prepared = scoreCategory({ config, people, results: engine, asOf }, { rankBands: false })
  const teams: Record<string, EloCricketTeamState> = {}
  for (const person of people) {
    const side = blendedSide(config, engine, prepared, person.id, asOf)
    const dates = results
      .filter((result) => result.personId === person.id || result.opponentId === person.id)
      .map((result) => result.eventDate)
      .sort()
    teams[person.id] = {
      elo: side.rating,
      rd: side.rd,
      form: formRating(person.id, engine, asOf, config),
      blended: side.blended,
      lastDate: dates[dates.length - 1] ?? null,
    }
  }
  return teams
}

function windowMeta(config: ScoringConfig): EloCricketState['window'] {
  return {
    windowMonths: config.windowMonths,
    decayHalfLifeMonths: config.decayHalfLifeMonths,
    recentWeightFactor: config.forecast?.recentWeightFactor ?? 1,
    kFactor: config.elo.kFactor,
    scale: config.elo.scale,
    initial: config.elo.initial,
  }
}

/** Scoreable cricket rows the champion state counts, including draws. */
export function eloCricketMatchCount(records: BacktestRecord[]): number {
  return compactResults(records).length
}

/** End-of-day champion state after every scoreable match on or before the latest date. */
export function captureEloCricketState(input: {
  records: BacktestRecord[]
  config: ScoringConfig
  championId: string
  championVersion: string
}): EloCricketState {
  const all = compactResults(input.records)
  if (all.length === 0) throw new Error('Cricket Elo champion state has no scoreable matches.')
  const asOfDate = all[all.length - 1].eventDate
  const results = inWindow(all, asOfDate, input.config.windowMonths)
  return {
    schema: 'elo-cricket-champion/1',
    championId: input.championId,
    championVersion: input.championVersion,
    asOfDate,
    matchCount: all.length,
    window: windowMeta(input.config),
    results,
    teams: rateTeams(input.config, results, asOfDate),
    config: input.config,
  }
}

export function parseEloCricketState(value: unknown): EloCricketState {
  if (!value || typeof value !== 'object') throw new Error('Cricket Elo state must be an object.')
  const saved = value as Partial<EloCricketState>
  if (saved.schema !== 'elo-cricket-champion/1') throw new Error('Unknown cricket Elo state schema.')
  if (!saved.asOfDate || typeof saved.matchCount !== 'number' || !saved.results || !saved.teams || !saved.config || !saved.window) {
    throw new Error('Cricket Elo state is missing required fields.')
  }
  return saved as EloCricketState
}

/**
 * Apply only scoreable matches strictly after `asOfDate`. The champion window
 * is then rebuilt for the new end-of-day `asOfDate`. Same-day matches stay out
 * of the morning ratings used for that date.
 */
export function updateEloCricketFromState(saved: EloCricketState, records: BacktestRecord[]): EloCricketState {
  const incoming = compactResults(records).filter((result) => result.eventDate > saved.asOfDate)
  if (incoming.length === 0) return saved
  const asOfDate = incoming[incoming.length - 1].eventDate
  const merged = [...saved.results, ...incoming].sort(
    (left, right) => left.eventDate.localeCompare(right.eventDate) || left.id.localeCompare(right.id),
  )
  const results = inWindow(merged, asOfDate, saved.config.windowMonths)
  return {
    ...saved,
    asOfDate,
    matchCount: saved.matchCount + incoming.length,
    results,
    teams: rateTeams(saved.config, results, asOfDate),
  }
}

/**
 * Champion probabilities for an upcoming fixture. Ratings use the day before
 * the fixture, so a match on `asOfDate` itself cannot be scored from end-of-day state.
 */
export function predictEloCricketFromState(
  saved: EloCricketState,
  fixture: { sideA: string; sideB: string; date: string },
): number[] {
  if (fixture.date <= saved.asOfDate) {
    throw new Error(`Cricket Elo prediction needs a date after ${saved.asOfDate}.`)
  }
  const asOf = dayBefore(fixture.date)
  const windowed = inWindow(saved.results, asOf, saved.config.windowMonths)
  const engine = engineResults(windowed)
  const people = peopleFor(windowed, [fixture.sideA, fixture.sideB])
  const prepared = scoreCategory({ config: saved.config, people, results: engine, asOf }, { rankBands: false })
  const forecast = forecastFixture({
    config: saved.config,
    people,
    results: engine,
    startsOn: fixture.date,
    shape: 'head-to-head',
    entrants: [
      { personId: fixture.sideA, side: 'a' },
      { personId: fixture.sideB, side: 'b' },
    ],
    prepared,
    scoreOptions: { rankBands: false },
  })
  const byId = new Map(forecast.outcomes.map((outcome) => [outcome.id, outcome.probability]))
  const sideA = byId.get(fixture.sideA)
  const sideB = byId.get(fixture.sideB)
  if (sideA == null || sideB == null) throw new Error('Champion forecast is missing a side.')
  return [sideA, sideB]
}

/** Pre-match blended rating gap, divided by the Elo scale, from saved champion state. */
export function eloCricketGapFromState(
  saved: EloCricketState,
  fixture: { sideA: string; sideB: string; date: string },
): number {
  if (fixture.date <= saved.asOfDate) {
    throw new Error(`Cricket Elo gap needs a date after ${saved.asOfDate}.`)
  }
  const asOf = dayBefore(fixture.date)
  const windowed = inWindow(saved.results, asOf, saved.config.windowMonths)
  const engine = engineResults(windowed)
  const people = peopleFor(windowed, [fixture.sideA, fixture.sideB])
  const prepared = scoreCategory({ config: saved.config, people, results: engine, asOf }, { rankBands: false })
  const ratingA = blendedSide(saved.config, engine, prepared, fixture.sideA, asOf)
  const ratingB = blendedSide(saved.config, engine, prepared, fixture.sideB, asOf)
  return (ratingA.blended - ratingB.blended) / saved.config.elo.scale
}
