import { forecastFixture } from '../predictions/forecast'
import type { EnginePerson, EngineResult, ScoringConfig } from '../scoring/types'

export type ForecastEntrant = {
  personId: string
  name: string
}

export type CompareForecast =
  | {
      kind: 'match'
      outcomes: { personId: string; name: string; probability: number }[]
      draw: number | null
    }
  | {
      kind: 'order'
      places: { place: number; personId: string; name: string; winProbability: number }[]
    }
  | { kind: 'unavailable'; reason: string }

function nextDay(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  if (!match) throw new Error(`Expected a calendar date, received "${iso}".`)
  const utc = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) + 86_400_000
  return new Date(utc).toISOString().slice(0, 10)
}

function nameOf(entrants: ForecastEntrant[], personId: string): string {
  return entrants.find((entrant) => entrant.personId === personId)?.name ?? personId
}

/**
 * Two players in one sport get a match probability. Three or four get a predicted
 * finishing order. Ratings include results through `asOf` by forecasting the next day.
 */
export function compareForecast(input: {
  sameSport: boolean
  config: ScoringConfig | null
  people: EnginePerson[]
  results: EngineResult[]
  entrants: ForecastEntrant[]
  asOf: string | null
}): CompareForecast {
  if (!input.sameSport) return { kind: 'unavailable', reason: 'Forecasts stay inside one sport.' }
  if (input.entrants.length < 2) return { kind: 'unavailable', reason: 'Choose at least two players.' }
  if (!input.config) return { kind: 'unavailable', reason: 'This sport has no published scoring method.' }
  if (!input.asOf) return { kind: 'unavailable', reason: 'There is no ranking date to forecast from.' }
  try {
    const shape = input.entrants.length === 2 ? 'head-to-head' : 'field'
    const forecast = forecastFixture({
      config: input.config,
      people: input.people,
      results: input.results,
      startsOn: nextDay(input.asOf),
      shape,
      entrants: input.entrants.map((entrant, index) => ({
        personId: entrant.personId,
        side: index === 0 ? 'a' : index === 1 ? 'b' : null,
      })),
    })
    if (shape === 'head-to-head') {
      const draw = forecast.outcomes.find((outcome) => outcome.id === 'draw')?.probability ?? null
      return {
        kind: 'match',
        draw,
        outcomes: forecast.outcomes
          .filter((outcome) => outcome.id !== 'draw')
          .map((outcome) => ({
            personId: outcome.id,
            name: nameOf(input.entrants, outcome.id),
            probability: outcome.probability,
          })),
      }
    }
    const order = forecast.predictedScore?.order
    const places = Array.isArray(order)
      ? order.flatMap((entry) => {
          if (!entry || typeof entry !== 'object') return []
          const row = entry as { place?: unknown; personId?: unknown; winProbability?: unknown }
          if (typeof row.personId !== 'string' || typeof row.place !== 'number' || typeof row.winProbability !== 'number') return []
          return [{ place: row.place, personId: row.personId, name: nameOf(input.entrants, row.personId), winProbability: row.winProbability }]
        })
      : []
    if (places.length === 0) return { kind: 'unavailable', reason: 'The forecast did not return a finishing order.' }
    return { kind: 'order', places }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'The forecast could not be built.'
    return { kind: 'unavailable', reason: message }
  }
}
