import { scoreCategory } from '../scoring/engine'
import type { EnginePerson, EngineResult, ScoreOutput, ScoringConfig } from '../scoring/types'
import { aggregateMetrics, type AggregateMetrics } from './metrics'
import { dayBefore, forecastFixture, type Forecast } from './forecast'
import { openMethod030, type ContextFit, type WalkMatchContext } from './method030'
import type { ForecastContext } from './forecast'

export type ScoredEvent = {
  eventId: string
  date: string
  shape: 'head-to-head' | 'field'
  probabilities: number[]
  actualIndex: number
  actualId: string
  /** Engine result event id, before the head-to-head pair suffix. */
  sourceEventId: string
  forecast: Forecast
}

export type BacktestReport = AggregateMetrics & {
  events: ScoredEvent[]
  skipped: number
  /** Present for method 0.3.0. Expanding fits include every earlier match; frozen fits stop at the training prefix. */
  contextFit?: ContextFit
}

type EventGroup = {
  id: string
  date: string
  shape: 'head-to-head' | 'field'
  results: EngineResult[]
}

function verified(result: EngineResult): boolean {
  return result.status === 'verified' && Boolean(result.secondSourceUrl && result.secondSourceUrl.trim())
}

export function groupEvents(results: EngineResult[]): EventGroup[] {
  const groups = new Map<string, EventGroup>()
  for (const result of results) {
    if (!verified(result)) continue
    const headToHead = Boolean(result.opponentId && result.opponentId !== result.personId)
    const key = headToHead
      ? `${result.eventId}|${[result.personId, result.opponentId as string].sort().join('|')}`
      : `field|${result.eventId}`
    const existing = groups.get(key)
    if (existing) existing.results.push(result)
    else groups.set(key, { id: key, date: result.eventDate, shape: headToHead ? 'head-to-head' : 'field', results: [result] })
  }
  return [...groups.values()].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
}

export function resolveEventActual(results: EngineResult[]): string | null {
  const groups = groupEvents(results)
  if (groups.length !== 1) return null
  return actualId(groups[0])
}

function actualId(group: EventGroup): string | null {
  if (group.shape === 'head-to-head') {
    const [first, second] = uniquePeople(group.results)
    if (!first || !second) return null
    const own = group.results.find((result) => result.personId === first)
    const other = group.results.find((result) => result.personId === second)
    const stated = own?.outcome ?? (other?.outcome === 'win' ? 'loss' : other?.outcome === 'loss' ? 'win' : other?.outcome)
    if (stated === 'draw') return 'draw'
    if (stated === 'win') return first
    if (stated === 'loss') return second
    if (own?.position === 1) return first
    if (other?.position === 1) return second
    return null
  }
  const winners = group.results.filter((result) => result.position === 1)
  if (winners.length === 1) return winners[0].personId
  const scored = group.results.filter((result) => result.score != null)
  if (scored.length === 0) return null
  scored.sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || a.personId.localeCompare(b.personId))
  return scored[0].personId
}

function uniquePeople(results: EngineResult[]): string[] {
  const ids = new Set<string>()
  for (const result of results) {
    ids.add(result.personId)
    if (result.opponentId) ids.add(result.opponentId)
  }
  return [...ids].sort()
}

function entrants(group: EventGroup): { personId: string; side?: 'a' | 'b' }[] {
  const people = uniquePeople(group.results)
  if (group.shape === 'head-to-head') {
    return [
      { personId: people[0], side: 'a' as const },
      { personId: people[1], side: 'b' as const },
    ]
  }
  return people.map((personId) => ({ personId }))
}

/**
 * Walk-forward replay. Each event is forecast from results on earlier dates only,
 * then scored. `scoreDates` limits which events enter the metrics; earlier events
 * still update the ratings inside `scoreCategory`.
 */
export function backtestHistory(input: {
  config: ScoringConfig
  people: EnginePerson[]
  results: EngineResult[]
  scoreDates?: Set<string>
  /** When set, only these `EngineResult.eventId` values are scored. Earlier events still train the ratings. */
  eventIds?: Set<string>
  /** Home and White identities for method 0.3.0. Keyed by `EngineResult.eventId`. */
  matchContext?: ReadonlyMap<string, WalkMatchContext>
  /**
   * Method 0.3.0 held-out pass. Structural parameters are fit on these dates only.
   * Dates outside the set are scored with that frozen fit.
   */
  structuralTrainDates?: ReadonlySet<string>
}): BacktestReport {
  const events = groupEvents(input.results)
  const scored: ScoredEvent[] = []
  const preparedByAsOf = new Map<string, ScoreOutput>()
  const session = openMethod030({
    config: input.config,
    results: input.results,
    matchContext: input.matchContext,
    structuralTrainDates: input.structuralTrainDates,
  })
  let skipped = 0
  for (const event of events) {
    const sourceEventId = event.results[0]?.eventId ?? event.id
    const selected =
      (!input.scoreDates || input.scoreDates.has(event.date)) &&
      (!input.eventIds || input.eventIds.has(sourceEventId))
    if (!selected && !session?.observes(event.date)) continue
    const people = entrants(event)
    if (people.length < 2 || people.some((person) => !person.personId)) {
      if (selected) skipped += 1
      continue
    }
    const timeControl = event.results.find((result) => result.timeControl)?.timeControl ?? null
    const asOf = dayBefore(event.date)
    let prepared = preparedByAsOf.get(asOf)
    if (!prepared) {
      prepared = scoreCategory(
        { config: input.config, people: input.people, results: input.results, asOf },
        { rankBands: false },
      )
      preparedByAsOf.set(asOf, prepared)
    }
    const sideA = people[0]?.personId
    const sideB = people[1]?.personId
    const context =
      session && event.shape === 'head-to-head' && sideA && sideB
        ? session.forecastContext({
            date: event.date,
            eventId: sourceEventId,
            results: event.results,
            sideA,
            sideB,
            asOf,
            prepared,
          })
        : undefined
    const actual = actualId(event)
    if (!selected) {
      if (sideA && sideB) session?.note(actual, sideA, sideB)
      continue
    }
    const forecast = forecastFixture({
      config: input.config,
      people: input.people,
      results: input.results,
      startsOn: event.date,
      shape: event.shape,
      entrants: people,
      timeControl,
      prepared,
      scoreOptions: { rankBands: false },
      context,
    })
    const actualIndex = actual == null ? -1 : forecast.outcomes.findIndex((outcome) => outcome.id === actual)
    if (sideA && sideB) session?.note(actual, sideA, sideB)
    if (actualIndex < 0) {
      skipped += 1
      continue
    }
    scored.push({
      eventId: event.id,
      date: event.date,
      shape: event.shape,
      probabilities: forecast.outcomes.map((outcome) => outcome.probability),
      actualIndex,
      actualId: actual as string,
      sourceEventId,
      forecast,
    })
  }
  const contextFit = session?.finish()
  return { ...aggregateMetrics(scored), events: scored, skipped, ...(contextFit ? { contextFit } : {}) }
}

/**
 * Method 0.3.0 context for one fixture. Earlier games train the fit.
 * Games on the fixture date do not. A 0.2.0 config returns undefined.
 */
export function method030ForecastContext(input: {
  config: ScoringConfig
  people: EnginePerson[]
  results: EngineResult[]
  startsOn: string
  eventId: string
  sideA: string
  sideB: string
  matchContext?: ReadonlyMap<string, WalkMatchContext>
}): ForecastContext | undefined {
  const session = openMethod030({
    config: input.config,
    results: input.results,
    matchContext: input.matchContext,
  })
  if (!session) return undefined
  const preparedByAsOf = new Map<string, ScoreOutput>()
  const prepare = (asOf: string) => {
    const cached = preparedByAsOf.get(asOf)
    if (cached) return cached
    const prepared = scoreCategory(
      { config: input.config, people: input.people, results: input.results, asOf },
      { rankBands: false },
    )
    preparedByAsOf.set(asOf, prepared)
    return prepared
  }
  for (const event of groupEvents(input.results)) {
    if (event.date >= input.startsOn) break
    if (event.shape !== 'head-to-head') continue
    const sides = entrants(event)
    const sideA = sides[0]?.personId
    const sideB = sides[1]?.personId
    if (!sideA || !sideB) continue
    const asOf = dayBefore(event.date)
    session.forecastContext({
      date: event.date,
      eventId: event.results[0]?.eventId ?? event.id,
      results: event.results,
      sideA,
      sideB,
      asOf,
      prepared: prepare(asOf),
    })
    session.note(resolveEventActual(event.results), sideA, sideB)
  }
  const asOf = dayBefore(input.startsOn)
  return session.forecastContext({
    date: input.startsOn,
    eventId: input.eventId,
    results: [],
    sideA: input.sideA,
    sideB: input.sideB,
    asOf,
    prepared: prepare(asOf),
  })
}
