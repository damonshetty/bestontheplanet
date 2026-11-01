import { drawNu, plackettLuceWinProbabilities } from '../scoring/adapters'
import { daysBetween, monthsToDays, recencyWeight } from '../scoring/dates'
import { scoreCategory, type ScoreOptions } from '../scoring/engine'
import { uncertaintyShrink } from '../scoring/glicko'
import type { ChessTimeControl, EnginePerson, EngineResult, ScoreOutput, ScoringConfig } from '../scoring/types'

export type OutcomeProbability = {
  id: string
  probability: number
}

export type RatedSide = {
  personId: string
  rating: number
  deviation: number | null
  low: number | null
  high: number | null
}

export type Forecast = {
  outcomes: OutcomeProbability[]
  predictedScore: Record<string, unknown> | null
  ratings: RatedSide[]
}

export function davidsonProbabilities(
  ratingA: number,
  ratingB: number,
  nu: number,
  scale: number,
): { aWin: number; draw: number; bWin: number } {
  const piA = 10 ** (ratingA / scale)
  const piB = 10 ** (ratingB / scale)
  const drawWeight = Math.max(0, nu) * Math.sqrt(piA * piB)
  const total = piA + piB + drawWeight
  return { aWin: piA / total, draw: drawWeight / total, bWin: piB / total }
}

/** Pull two ratings together as their combined deviation grows. Equal deviation 0 leaves them unchanged. */
export function shrinkPair(ratingA: number, ratingB: number, rdA: number, rdB: number): { a: number; b: number } {
  const shrink = uncertaintyShrink(Math.sqrt(Math.max(0, rdA) ** 2 + Math.max(0, rdB) ** 2))
  const mid = (ratingA + ratingB) / 2
  return { a: mid + (ratingA - mid) * shrink, b: mid + (ratingB - mid) * shrink }
}

export function blendRating(elo: number, form: number | null, config: ScoringConfig): number {
  if (form == null) return elo
  const factor = config.forecast?.recentWeightFactor ?? 1
  const ratingWeight = weightFor(config, 'live_rating') || 20
  const recentWeight = weightFor(config, 'recent_results') * factor
  if (recentWeight <= 0) return elo
  const share = ratingWeight / (ratingWeight + recentWeight)
  return share * elo + (1 - share) * form
}

function weightFor(config: ScoringConfig, block: ScoringConfig['inputs'][number]['block']): number {
  return config.inputs.filter((input) => input.block === block).reduce((sum, input) => sum + input.weight, 0)
}

function counts(result: EngineResult, asOf: string, windowDays: number): boolean {
  if (result.status !== 'verified') return false
  if (!result.secondSourceUrl || result.secondSourceUrl.trim() === '') return false
  const age = daysBetween(result.eventDate, asOf)
  return age >= 0 && age <= windowDays
}

/** Recency-weighted result rate, expressed on the Elo scale. Null when the player has no counted result. */
export function formRating(
  personId: string,
  results: EngineResult[],
  asOf: string,
  config: ScoringConfig,
): number | null {
  const windowDays = monthsToDays(config.windowMonths)
  const halfLife = monthsToDays(config.decayHalfLifeMonths)
  const events = new Map<string, EngineResult[]>()
  for (const result of results) {
    if (!counts(result, asOf, windowDays)) continue
    if (result.personId !== personId && result.opponentId !== personId) continue
    const rows = events.get(result.eventId) ?? []
    rows.push(result)
    events.set(result.eventId, rows)
  }
  let weight = 0
  let total = 0
  for (const rows of events.values()) {
    const outcome = eventOutcome(personId, rows)
    if (outcome == null) continue
    const age = daysBetween(rows[0].eventDate, asOf)
    const sampleWeight = recencyWeight(age, halfLife)
    weight += sampleWeight
    total += sampleWeight * outcome
  }
  if (weight === 0) return null
  return config.elo.initial + (total / weight - 0.5) * config.elo.scale
}

function eventOutcome(personId: string, rows: EngineResult[]): number | null {
  const own = rows.find((row) => row.personId === personId)
  const other = rows.find((row) => row.personId !== personId && row.opponentId === personId)
  const stated = own?.outcome ?? (other?.outcome === 'win' ? 'loss' : other?.outcome === 'loss' ? 'win' : other?.outcome)
  if (stated === 'win') return 1
  if (stated === 'loss') return 0
  if (stated === 'draw') return 0.5
  if (!own) return null
  const field = new Map<string, EngineResult>()
  for (const row of rows) field.set(row.personId, row)
  const size = field.size
  if (size <= 1 || own.position == null) return null
  return (size - Math.min(size, Math.max(1, own.position))) / (size - 1)
}

function previousDay(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  if (!match) throw new Error(`Expected a calendar date, received "${iso}".`)
  const utc = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) - 86_400_000
  return new Date(utc).toISOString().slice(0, 10)
}

export function dayBefore(iso: string): string {
  return previousDay(iso)
}

type Entrant = { personId: string; side?: 'a' | 'b' | null }

/** Pre-match adjustment for method 0.3.0. Omitted fields leave the 0.2.0 forecast unchanged. */
export type ForecastContext = {
  /** Replaces the blended rating before the bonus and the shrink. */
  ratingA?: number
  ratingB?: number
  bonusA?: number
  bonusB?: number
  /** Replaces the adapter draw parameter. Zero stays a two-outcome forecast. */
  nu?: number
}

/** Blended pre-match rating for one side, using a score already prepared for `asOf`. */
export function blendedSide(
  config: ScoringConfig,
  results: EngineResult[],
  prepared: ScoreOutput,
  personId: string,
  asOf: string,
): { rating: number; blended: number; rd: number } {
  const rows = [...prepared.ranked, ...prepared.provisional, ...prepared.inactive]
  const row = rows.find((candidate) => candidate.personId === personId)
  const rating = row?.elo ?? config.elo.initial
  const rd = row?.ratingDeviation ?? (config.uncertainty ? config.uncertainty.initialDeviation : 0)
  return {
    rating,
    blended: blendRating(rating, formRating(personId, results, asOf, config), config),
    rd,
  }
}

export function forecastFixture(input: {
  config: ScoringConfig
  people: EnginePerson[]
  results: EngineResult[]
  /** Fixture date. Ratings use only results from earlier calendar dates. */
  startsOn: string
  shape: 'head-to-head' | 'field'
  entrants: Entrant[]
  distance?: number | null
  unit?: string | null
  timeControl?: ChessTimeControl | null
  /** Ratings already computed for the day before `startsOn`. Skips a second pass over history. */
  prepared?: ScoreOutput
  scoreOptions?: ScoreOptions
  /** Method 0.3.0. Absent leaves the 0.2.0 head-to-head forecast unchanged. */
  context?: ForecastContext
}): Forecast {
  const asOf = previousDay(input.startsOn)
  const scored =
    input.prepared && input.prepared.asOf === asOf
      ? input.prepared
      : scoreCategory(
          {
            config: input.config,
            people: input.people,
            results: input.results,
            asOf,
          },
          input.scoreOptions ?? { rankBands: false },
        )
  const rows = [...scored.ranked, ...scored.provisional, ...scored.inactive]
  const rated = (personId: string): RatedSide & { blended: number; rd: number } => {
    const row = rows.find((candidate) => candidate.personId === personId)
    const rating = row?.elo ?? input.config.elo.initial
    const rd = row?.ratingDeviation ?? (input.config.uncertainty ? input.config.uncertainty.initialDeviation : 0)
    const blended = blendRating(
      rating,
      formRating(personId, input.results, asOf, input.config),
      input.config,
    )
    const low = row?.ratingLow ?? (input.config.uncertainty ? Math.round((rating - 1.96 * rd) * 100) / 100 : null)
    const high = row?.ratingHigh ?? (input.config.uncertainty ? Math.round((rating + 1.96 * rd) * 100) / 100 : null)
    return {
      personId,
      rating,
      deviation: input.config.uncertainty ? rd : null,
      low,
      high,
      blended,
      rd,
    }
  }

  if (input.shape === 'head-to-head') {
    const sideA = input.entrants.find((entrant) => entrant.side === 'a') ?? input.entrants[0]
    const sideB = input.entrants.find((entrant) => entrant.side === 'b') ?? input.entrants[1]
    if (!sideA || !sideB) throw new Error('A head-to-head fixture needs two entrants.')
    const a = rated(sideA.personId)
    const b = rated(sideB.personId)
    const ratingA = input.context?.ratingA ?? a.blended
    const ratingB = input.context?.ratingB ?? b.blended
    const shrunk = shrinkPair(
      ratingA + (input.context?.bonusA ?? 0),
      ratingB + (input.context?.bonusB ?? 0),
      a.rd,
      b.rd,
    )
    const nu = input.context?.nu ?? drawNu(input.config.adapter, input.timeControl)
    const probabilities = davidsonProbabilities(shrunk.a, shrunk.b, nu, input.config.elo.scale)
    const outcomes: OutcomeProbability[] =
      nu > 0
        ? [
            { id: sideA.personId, probability: probabilities.aWin },
            { id: 'draw', probability: probabilities.draw },
            { id: sideB.personId, probability: probabilities.bWin },
          ]
        : [
            { id: sideA.personId, probability: probabilities.aWin },
            { id: sideB.personId, probability: probabilities.bWin },
          ]
    return {
      outcomes: normalise(outcomes),
      predictedScore: predictedMargin(input.distance, input.unit, sideA.personId, sideB.personId, probabilities),
      ratings: [publicRated(a), publicRated(b)],
    }
  }

  const sides = input.entrants.map((entrant) => rated(entrant.personId))
  const mean = sides.reduce((sum, side) => sum + side.blended, 0) / Math.max(1, sides.length)
  const adjusted = sides.map((side) => mean + (side.blended - mean) * uncertaintyShrink(side.rd))
  const probabilities = plackettLuceWinProbabilities(
    adjusted,
    input.config.elo.scale,
  )
  const outcomes = normalise(sides.map((side, index) => ({ id: side.personId, probability: probabilities[index] })))
  const order = outcomes
    .map((outcome, index) => ({ id: outcome.id, probability: outcome.probability, rating: adjusted[index] }))
    .sort((a, b) => b.rating - a.rating || a.id.localeCompare(b.id))
  return {
    outcomes,
    predictedScore: {
      unit: input.unit ?? 'finishing-order',
      order: order.map((entry, index) => ({ place: index + 1, personId: entry.id, winProbability: entry.probability })),
      note: 'Order is the rating order. Win probabilities are Plackett-Luce and sum to 1. Demonstration only when the names are fictional.',
    },
    ratings: sides.map(publicRated),
  }
}

function publicRated(side: RatedSide): RatedSide {
  return {
    personId: side.personId,
    rating: Math.round(side.rating * 100) / 100,
    deviation: side.deviation,
    low: side.low,
    high: side.high,
  }
}

function normalise(outcomes: OutcomeProbability[]): OutcomeProbability[] {
  const total = outcomes.reduce((sum, outcome) => sum + outcome.probability, 0)
  if (total <= 0) return outcomes.map((outcome) => ({ ...outcome, probability: 1 / outcomes.length }))
  return outcomes.map((outcome) => ({ ...outcome, probability: outcome.probability / total }))
}

function predictedMargin(
  distance: number | null | undefined,
  unit: string | null | undefined,
  a: string,
  b: string,
  probabilities: { aWin: number; draw: number; bWin: number },
): Record<string, unknown> | null {
  if (probabilities.draw > probabilities.aWin && probabilities.draw > probabilities.bWin) {
    return { unit: unit ?? 'game', a: '1/2', b: '1/2', personA: a, personB: b, note: 'Mode is a draw.' }
  }
  if (!distance || distance < 2) {
    const winner = probabilities.aWin >= probabilities.bWin ? a : b
    return {
      unit: unit ?? 'result',
      winner,
      note: 'No distance was stored, so there is no predicted frame, leg or run margin.',
    }
  }
  const favourite = probabilities.aWin >= probabilities.bWin ? a : b
  const other = favourite === a ? b : a
  const pFavourite = Math.max(probabilities.aWin, probabilities.bWin)
  const decisive = probabilities.aWin + probabilities.bWin
  const share = decisive > 0 ? pFavourite / decisive : 0.5
  const otherScore = Math.max(0, Math.min(distance - 1, Math.round(distance * (1 - share) / Math.max(share, 0.05))))
  return {
    unit: unit ?? 'score',
    [favourite]: distance,
    [other]: otherScore,
    favourite,
    note: 'Race-to score from the win probability. It is not a frame-by-frame simulation.',
  }
}
