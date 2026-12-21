import { toStudyResults, studyPeople } from '../backtests/dataset'
import type { BacktestRecord } from '../backtests/types'
import { blendedSide, dayBefore, forecastFixture } from '../predictions/forecast'
import { openMethod030, type WalkMatchContext } from '../predictions/method030'
import { scoreCategory } from '../scoring/engine'
import type { EnginePerson, EngineResult, ScoreOutput, ScoringConfig } from '../scoring/types'
import type { FeatureRow } from './study'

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

function cricketFormat(record: BacktestRecord): FeatureRow['format'] | null {
  if (record.cricketFormat === 'test' || record.cricketFormat === 'odi' || record.cricketFormat === 't20') return record.cricketFormat
  return null
}

/**
 * Side A is the alphabetically first name, so the label does not depend on
 * who won. Cricket stores the winner in `personId`.
 */
export function orientCricket(record: BacktestRecord): { sideA: string; sideB: string; actual: 0 | 1 } | null {
  if (!record.scoreable || (record.outcome !== 'win' && record.outcome !== 'loss')) return null
  const format = cricketFormat(record)
  if (!format) return null
  const [sideA, sideB] = [record.personId, record.opponentId].sort((left, right) => left.localeCompare(right))
  const winner = record.outcome === 'win' ? record.personId : record.opponentId
  return { sideA, sideB, actual: winner === sideA ? 0 : 1 }
}

function homeSign(homeId: string | null, sideA: string, sideB: string): number {
  if (homeId === sideA) return 1
  if (homeId === sideB) return -1
  return 0
}

function align(probabilities: { id: string; probability: number }[], ids: string[]): number[] {
  return ids.map((id) => {
    const found = probabilities.find((outcome) => outcome.id === id)
    if (!found) throw new Error(`Forecast is missing an outcome for ${id}.`)
    return found.probability
  })
}

/**
 * One row per decisive cricket match. The champion probability and the rating
 * gap both use results from earlier dates only.
 */
export function walkCricket(input: {
  config: ScoringConfig
  records: BacktestRecord[]
  onProgress?: (done: number, total: number) => void
}): FeatureRow[] {
  const results = toStudyResults(input.records)
  const people = studyPeople(input.records)
  const cache = new Map<string, ScoreOutput>()
  const dated = input.records
    .map((record) => ({ record, oriented: orientCricket(record) }))
    .filter((row): row is { record: BacktestRecord; oriented: { sideA: string; sideB: string; actual: 0 | 1 } } => row.oriented != null)
    .sort((left, right) => left.record.eventDate.localeCompare(right.record.eventDate) || left.record.id.localeCompare(right.record.id))
  const byDate = new Map<string, typeof dated>()
  for (const row of dated) {
    const list = byDate.get(row.record.eventDate) ?? []
    list.push(row)
    byDate.set(row.record.eventDate, list)
  }
  const dates = [...byDate.keys()].sort()
  const rows: FeatureRow[] = []
  dates.forEach((date, index) => {
    input.onProgress?.(index + 1, dates.length)
    const asOf = dayBefore(date)
    const prepared = preparedFor(input.config, people, results, asOf, cache)
    for (const row of byDate.get(date) ?? []) {
      const { sideA, sideB, actual } = row.oriented
      const ratingA = blendedSide(input.config, results, prepared, sideA, asOf)
      const ratingB = blendedSide(input.config, results, prepared, sideB, asOf)
      const forecast = forecastFixture({
        config: input.config,
        people,
        results,
        startsOn: date,
        shape: 'head-to-head',
        entrants: [
          { personId: sideA, side: 'a' },
          { personId: sideB, side: 'b' },
        ],
        prepared,
        scoreOptions: { rankBands: false },
      })
      const format = cricketFormat(row.record)
      if (!format) continue
      const outcomeIds = [sideA, sideB]
      rows.push({
        id: row.record.id,
        date,
        sport: 'cricket',
        format,
        sideA,
        sideB,
        gap: (ratingA.blended - ratingB.blended) / input.config.elo.scale,
        home: homeSign(row.record.homeId, sideA, sideB),
        actual,
        champion: align(forecast.outcomes, outcomeIds),
        outcomeIds,
      })
    }
  })
  return rows
}

function chessActual(record: BacktestRecord): 0 | 1 | 2 | null {
  if (record.outcome === 'win') return 0
  if (record.outcome === 'draw') return 1
  if (record.outcome === 'loss') return 2
  return null
}

/**
 * One row per classical game. White is side A. Home is always 0: the file has
 * no home side. The champion probability includes the 0.3.0 White offset and
 * draw curve, fit on earlier games only. The gap is the blended rating before
 * that offset.
 */
export function walkChess(input: {
  config: ScoringConfig
  records: BacktestRecord[]
  onProgress?: (done: number, total: number) => void
}): FeatureRow[] {
  const results = toStudyResults(input.records)
  const people = studyPeople(input.records)
  const matchContext = new Map<string, WalkMatchContext>()
  for (const record of input.records) {
    matchContext.set(record.matchId, { homeId: null, whiteId: record.personId, venue: record.venue ?? null })
  }
  const session = openMethod030({ config: input.config, results, matchContext })
  if (!session) throw new Error('Chess challenger walk expects the champion chess context to be on.')
  const byId = new Map(results.map((result) => [result.id, result]))
  const dated = input.records
    .filter((record) => chessActual(record) != null)
    .sort((left, right) => left.eventDate.localeCompare(right.eventDate) || left.id.localeCompare(right.id))
  const byDate = new Map<string, BacktestRecord[]>()
  for (const record of dated) {
    const list = byDate.get(record.eventDate) ?? []
    list.push(record)
    byDate.set(record.eventDate, list)
  }
  const dates = [...byDate.keys()].sort()
  const cache = new Map<string, ScoreOutput>()
  const rows: FeatureRow[] = []
  dates.forEach((date, index) => {
    input.onProgress?.(index + 1, dates.length)
    const asOf = dayBefore(date)
    const prepared = preparedFor(input.config, people, results, asOf, cache)
    for (const record of byDate.get(date) ?? []) {
      const actual = chessActual(record)
      const engine = byId.get(record.id)
      if (actual == null || !engine) continue
      const white = record.personId
      const black = record.opponentId
      const context = session.forecastContext({
        date,
        eventId: record.matchId,
        results: [engine],
        sideA: white,
        sideB: black,
        asOf,
        prepared,
      })
      const ratingWhite = blendedSide(input.config, results, prepared, white, asOf)
      const ratingBlack = blendedSide(input.config, results, prepared, black, asOf)
      const forecast = forecastFixture({
        config: input.config,
        people,
        results,
        startsOn: date,
        shape: 'head-to-head',
        entrants: [
          { personId: white, side: 'a' },
          { personId: black, side: 'b' },
        ],
        timeControl: 'classical',
        prepared,
        scoreOptions: { rankBands: false },
        context,
      })
      const outcomeIds = [white, 'draw', black]
      const actualId = actual === 0 ? white : actual === 1 ? 'draw' : black
      session.note(actualId, white, black)
      rows.push({
        id: record.id,
        date,
        sport: 'chess',
        format: 'classical',
        sideA: white,
        sideB: black,
        gap: (ratingWhite.blended - ratingBlack.blended) / input.config.elo.scale,
        home: 0,
        actual,
        champion: align(forecast.outcomes, outcomeIds),
        outcomeIds,
      })
    }
  })
  return rows
}

/** Blended rating gap for two sides, using results strictly before `startsOn`. */
export function ratingGap(input: {
  config: ScoringConfig
  records: BacktestRecord[]
  startsOn: string
  sideA: string
  sideB: string
  cache?: Map<string, ScoreOutput>
}): number {
  const results = toStudyResults(input.records)
  const people = studyPeople(input.records)
  for (const id of [input.sideA, input.sideB]) {
    if (!people.some((person) => person.id === id)) people.push({ id, status: 'active' })
  }
  const asOf = dayBefore(input.startsOn)
  const cache = input.cache ?? new Map<string, ScoreOutput>()
  const prepared = preparedFor(input.config, people, results, asOf, cache)
  const ratingA = blendedSide(input.config, results, prepared, input.sideA, asOf)
  const ratingB = blendedSide(input.config, results, prepared, input.sideB, asOf)
  return (ratingA.blended - ratingB.blended) / input.config.elo.scale
}
