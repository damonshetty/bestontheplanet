import { cache } from 'react'

import { ageBandLabel } from '../age'
import { db, getCatalogue, getPerson, type HistoryPoint, type ResultView } from '../data'
import { findMeetings, type Meeting, type MeetingSide } from '../meetings'
import { loadCategoryBundle } from '../predictions/persist'
import type { CatalogueEntry } from '../search/rank'
import { colourFor } from './colours'
import { compareForecast, type CompareForecast } from './forecast-view'
import { finiteNumber } from './history'
import { compareHref, compareOgPath, parseCompareSearch, type CompareSearchParams, type CompareSelection, type PlayerRef } from './refs'
import { recordsGrid, type RecordCell, type ResultCard } from './records'
import { compareStatRows, type StatRow } from './stats'

export type LoadedPlayer = {
  ref: PlayerRef
  name: string
  personCode: string
  categoryId: number
  categorySlug: string
  categoryName: string
  nationality: string | null
  ageLabel: string | null
  isDemo: boolean
  asOf: string | null
  rank: number | null
  score: number | null
  elo: number | null
  deviation: number | null
  ratingLow: number | null
  ratingHigh: number | null
  movement: number | null
  movementLabel: string | null
  resultsCounted: number | null
  history: HistoryPoint[]
  results: ResultView[]
  stroke: string
  dash: string
}

export type CompareMeeting = Meeting & {
  leftName: string
  rightName: string
}

export type Comparison = {
  selection: CompareSelection
  catalogue: CatalogueEntry[]
  players: LoadedPlayer[]
  missing: string[]
  stats: StatRow[]
  records: RecordCell[]
  meetings: CompareMeeting[]
  forecast: CompareForecast
  sharePath: string
  ogPath: string
}

function cacheKey(search: CompareSearchParams): string {
  const flat = (value: string | string[] | undefined) => (Array.isArray(value) ? value : value ? [value] : [])
  return JSON.stringify({
    p: flat(search.p),
    a: flat(search.a),
    b: flat(search.b),
    c: flat(search.c),
    d: flat(search.d),
  })
}

function resultCards(results: ResultView[]): ResultCard[] {
  return results.map((result) => ({
    eventName: result.eventName,
    eventDate: result.eventDate,
    outcome: result.outcome,
    position: result.position,
    opponent: result.opponent,
  }))
}

function meetingSides(results: ResultView[]): MeetingSide[] {
  return results.map((result) => ({
    eventName: result.eventName,
    eventDate: result.eventDate,
    outcome: result.outcome,
    position: result.position,
    score: result.score,
    opponent: result.opponent,
    sourceUrl: result.sourceUrl,
  }))
}

async function forecastFor(players: LoadedPlayer[]): Promise<CompareForecast> {
  if (players.length < 2) return { kind: 'unavailable', reason: 'Choose at least two players.' }
  const sports = new Set(players.map((player) => player.categorySlug))
  if (sports.size !== 1) return { kind: 'unavailable', reason: 'Forecasts stay inside one sport.' }
  const payload = await db()
  const bundle = await loadCategoryBundle(payload, players[0].categoryId)
  return compareForecast({
    sameSport: true,
    config: bundle?.config ?? null,
    people: bundle?.enginePeople ?? [],
    results: bundle?.results ?? [],
    entrants: players.map((player) => ({ personId: player.personCode, name: player.name })),
    asOf: players[0].asOf,
  })
}

async function load(key: string): Promise<Comparison> {
  const search = JSON.parse(key) as CompareSearchParams
  const selection = parseCompareSearch(search)
  const catalogue = (await getCatalogue()).filter((entry) => entry.kind === 'player')
  const found = await Promise.all(selection.refs.map((ref) => getPerson(ref.category, ref.person)))
  const players: LoadedPlayer[] = []
  const missing: string[] = []
  selection.refs.forEach((ref, index) => {
    const loaded = found[index]
    if (!loaded) {
      missing.push(ref.key)
      return
    }
    const colour = colourFor(players.length)
    players.push({
      ref,
      name: loaded.person.name,
      personCode: loaded.person.personCode,
      categoryId: loaded.category.id,
      categorySlug: loaded.category.slug,
      categoryName: loaded.category.name,
      nationality: loaded.person.nationality,
      ageLabel: ageBandLabel(loaded.person.age),
      isDemo: loaded.person.isDemo,
      asOf: loaded.snapshot?.asOf || null,
      rank: loaded.row?.rank ?? null,
      score: finiteNumber(loaded.row?.score),
      elo: finiteNumber(loaded.row?.elo),
      deviation: finiteNumber(loaded.row?.ratingDeviation),
      ratingLow: finiteNumber(loaded.row?.ratingLow),
      ratingHigh: finiteNumber(loaded.row?.ratingHigh),
      movement: finiteNumber(loaded.row?.movement),
      movementLabel: loaded.row?.movementLabel ?? null,
      resultsCounted: loaded.row ? loaded.row.resultCount : null,
      history: loaded.history,
      results: loaded.results,
      stroke: colour.stroke,
      dash: colour.dash,
    })
  })
  const meetings: CompareMeeting[] = []
  for (let leftIndex = 0; leftIndex < players.length; leftIndex += 1) {
    for (let rightIndex = leftIndex + 1; rightIndex < players.length; rightIndex += 1) {
      const left = players[leftIndex]
      const right = players[rightIndex]
      const rows = findMeetings(left.name, right.name, meetingSides(left.results), meetingSides(right.results))
      for (const meeting of rows) meetings.push({ ...meeting, leftName: left.name, rightName: right.name })
    }
  }
  const refs = players.map((player) => player.ref)
  return {
    selection,
    catalogue,
    players,
    missing,
    stats: compareStatRows(
      players.map((player) => ({
        key: player.ref.key,
        rank: player.rank,
        score: player.score,
        elo: player.elo,
        deviation: player.deviation,
        movement: player.movement,
        results: player.resultsCounted,
      })),
    ),
    records: recordsGrid(players.map((player) => ({ key: player.ref.key, name: player.name, results: resultCards(player.results) }))),
    meetings,
    forecast: await forecastFor(players),
    sharePath: compareHref(refs),
    ogPath: compareOgPath(refs),
  }
}

const loadCached = cache(load)

export function loadComparison(search: CompareSearchParams): Promise<Comparison> {
  return loadCached(cacheKey(search))
}
