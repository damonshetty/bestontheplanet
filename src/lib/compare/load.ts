import { cache } from 'react'

import { ageBandLabel } from '../age'
import { db, getCatalogue, getPerson } from '../data'
import { loadCategoryBundle } from '../predictions/persist'
import type { CatalogueEntry } from '../search/rank'
import { compareForecast, type CompareForecast } from './forecast-view'
import { finiteNumber } from './history'
import { parseCompareSearch, type CompareSearchParams } from './refs'
import { assembleComparison, type ComparePlayerData, type CompareSheetData, type LoadedPlayer } from './sheet'

export type { CompareMeeting, ComparePlayerData, LoadedPlayer } from './sheet'

export type Comparison = CompareSheetData & {
  catalogue: CatalogueEntry[]
  forecast: CompareForecast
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

/** One player's compare inputs, or null when the person is not on a public ranking. */
export async function loadComparePlayer(category: string, person: string): Promise<ComparePlayerData | null> {
  const loaded = await getPerson(category, person)
  if (!loaded) return null
  return {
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
  }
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
  const found = await Promise.all(selection.refs.map((ref) => loadComparePlayer(ref.category, ref.person)))
  const sheet = assembleComparison(selection, found)
  return { ...sheet, catalogue, forecast: await forecastFor(sheet.players) }
}

const loadCached = cache(load)

export function loadComparison(search: CompareSearchParams): Promise<Comparison> {
  return loadCached(cacheKey(search))
}
