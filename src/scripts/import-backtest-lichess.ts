import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { assertCollectionAllowed, LICHESS_CREDIT } from '../importers/policy'
import { parseBroadcastGame, splitPgnGames } from '../lib/backtests/chess'
import { writeBacktestDataset } from '../lib/backtests/dataset'
import type { BacktestDataset, BacktestRecord } from '../lib/backtests/types'

import { flag } from './import-shared'

const UA = 'bestontheplanet-backtest/0.2 (offline accuracy study; Lichess CC0 broadcasts)'
const CACHE = path.resolve('data/backtests/cache/lichess')
const OUT = path.resolve('data/backtests/chess.json')

const QUERIES = [
  'FIDE Candidates',
  "Women's Candidates",
  'World Chess Championship',
  'FIDE World Championship',
  'Tata Steel Masters',
  'Norway Chess',
  'Sinquefield Cup',
  'Superbet Chess Classic',
  'Superbet Classic',
  'Prague Masters',
  'Gashimov Memorial',
  'Shamkir Chess',
  'London Chess Classic',
  'Grand Swiss',
  'Chess Olympiad 2024',
  'FIDE World Cup',
  'Qatar Masters',
  'Sigeman',
  'Dortmund',
  'Grenke Chess Classic',
  'US Championship',
  'U.S. Championship',
  'American Cup',
  "Women's World Championship",
  'Women World Chess Championship',
]

type Tour = {
  id: string
  name: string
  url?: string
  dates?: number[]
  info?: { tc?: string; fideTC?: string }
}

/**
 * Builds the offline chess backtest file from Lichess broadcast PGNs (CC0).
 * Nothing is written to Payload. The public site does not read this file.
 */
async function main() {
  const from = flag('--from') ?? '2023-10-01'
  const to = flag('--to') ?? new Date().toISOString().slice(0, 10)
  const checkedOn = new Date().toISOString().slice(0, 10)
  const minElo = Number(flag('--min-elo') ?? '2500')
  const maxGames = Number(flag('--max-games') ?? '2500')
  const out = flag('--out') ?? OUT
  if (!Number.isFinite(minElo) || !Number.isFinite(maxGames)) throw new Error('min-elo and max-games must be numbers.')
  const pages = Number(flag('--pages') ?? '3')
  if (!Number.isFinite(pages) || pages < 1) throw new Error('pages must be a number of at least 1.')
  const tours = await discoverTours(from, to, pages)
  console.error(`${tours.length} broadcasts inside the window`)
  const records = new Map<string, BacktestRecord>()
  const reasons = new Map<string, number>()
  for (const tour of tours) {
    let detail: Awaited<ReturnType<typeof getJson>>
    try {
      detail = await tourDetail(tour.id)
    } catch (error) {
      console.error(`skip ${tour.name}: ${error instanceof Error ? error.message : error}`)
      continue
    }
    const rounds = Array.isArray(detail.rounds) ? detail.rounds : []
    const defaultClassical = tourLooksClassical(tour)
    for (const round of rounds) {
      if (!round || typeof round.id !== 'string') continue
      const roundName = typeof round.name === 'string' ? round.name : ''
      if (/blitz|rapid|armageddon|bullet|tie-?break/i.test(roundName)) continue
      let pgn = ''
      try {
        pgn = await roundPgn(round.id)
      } catch (error) {
        console.error(`skip round ${round.id}: ${error instanceof Error ? error.message : error}`)
        continue
      }
      for (const game of splitPgnGames(pgn)) {
        const parsed = parseBroadcastGame({
          pgn: game,
          sourceUrl: typeof round.url === 'string' ? round.url : tour.url ?? `https://lichess.org/api/broadcast/${tour.id}`,
          checkedOn,
          from,
          to,
          minElo,
          defaultClassical,
        })
        if (!parsed.ok) {
          reasons.set(parsed.reason, (reasons.get(parsed.reason) ?? 0) + 1)
          continue
        }
        records.set(parsed.record.id, parsed.record)
      }
    }
    console.error(`${tour.name}: running total ${records.size}`)
  }
  let kept = [...records.values()]
  let floor = minElo
  if (kept.length > maxGames) {
    const ranked = [...kept].sort(
      (a, b) => Math.min(b.whiteElo ?? 0, b.blackElo ?? 0) - Math.min(a.whiteElo ?? 0, a.blackElo ?? 0),
    )
    const cut = ranked[maxGames - 1]
    floor = Math.min(cut?.whiteElo ?? minElo, cut?.blackElo ?? minElo)
    kept = ranked.filter((record) => Math.min(record.whiteElo ?? 0, record.blackElo ?? 0) >= floor).slice(0, maxGames)
  }
  const merged = new Map(kept.map((record) => [record.id, record]))
  try {
    const prior = JSON.parse(await readFile(out, 'utf8')) as { records?: BacktestRecord[] }
    for (const record of prior.records ?? []) {
      if (record && typeof record.id === 'string' && !merged.has(record.id)) merged.set(record.id, record)
    }
  } catch {
    // First import. There is no earlier file to keep.
  }
  kept = [...merged.values()]
  kept.sort((a, b) => a.eventDate.localeCompare(b.eventDate) || a.id.localeCompare(b.id))
  const dataset: BacktestDataset = {
    schema: 'backtest-dataset/1',
    publication: 'backtest-only',
    publicSite: false,
    sport: 'chess',
    checkedOn,
    licence: {
      name: 'CC0 1.0 Universal',
      uri: 'https://creativecommons.org/publicdomain/zero/1.0/',
      credit: `${LICHESS_CREDIT} Broadcast PGN from https://lichess.org/api.`,
      sourceIndexUrl: 'https://lichess.org/api',
    },
    window: { from, to },
    notes: [
      'Offline backtest only. This file is not loaded by the public site, which keeps the fictional demonstration and noindex.',
      'Games are classical Lichess broadcasts of strong events, CC0. Movetext is not stored.',
      `Both players are at least ${floor} Elo on the broadcast header. The requested floor was ${minElo}. The cap is ${maxGames} games.`,
      'White is personId. The engine has no first-move term. FIDE Elos are kept for a baseline and are not written into the official-rating input.',
      'Each row is a single open-data source. secondSourceUrl is null.',
      'Rapid, blitz, armageddon and Chess960 rounds are left out.',
    ],
    records: kept,
  }
  await writeBacktestDataset(out, dataset)
  console.log(
    JSON.stringify(
      {
        out,
        checkedOn,
        from,
        to,
        broadcasts: tours.length,
        games: kept.length,
        eloFloor: floor,
        skipped: Object.fromEntries(reasons),
      },
      null,
      2,
    ),
  )
}

async function discoverTours(from: string, to: string, pages: number): Promise<Tour[]> {
  const seen = new Map<string, Tour>()
  for (const query of QUERIES) {
    let url: string | null = `https://lichess.org/api/broadcast/search?q=${encodeURIComponent(query)}&nb=20`
    for (let page = 0; url && page < pages; page += 1) {
      assertCollectionAllowed(url)
      const body = await getJson(url)
      const results = Array.isArray(body.currentPageResults) ? body.currentPageResults : []
      for (const row of results) {
        const tour = isTour(row?.tour) ? row.tour : null
        if (!tour || seen.has(tour.id) || !keepTour(tour, from, to)) continue
        seen.set(tour.id, tour)
      }
      url = nextPage(body.nextPage, url)
    }
  }
  return [...seen.values()]
}

function keepTour(tour: Tour, from: string, to: string): boolean {
  if (/blitz|rapid|armageddon|bullet|freestyle|960|titled tuesday|under[-\s]?\d|\bu-?\d\b|youth|junior|amateur|weekend/i.test(tour.name)) return false
  const clock = `${tour.info?.fideTC ?? ''} ${tour.info?.tc ?? ''}`.toLowerCase()
  if (clock.trim() && /blitz|rapid|armageddon/.test(clock) && !/standard|classical/.test(clock)) return false
  const dates = (tour.dates ?? []).map((value) => new Date(value).toISOString().slice(0, 10)).sort()
  if (dates.length > 0 && (dates[dates.length - 1] < from || dates[0] > to)) return false
  return true
}

function tourLooksClassical(tour: Tour): boolean {
  const clock = `${tour.info?.fideTC ?? ''} ${tour.info?.tc ?? ''}`.toLowerCase()
  if (/standard|classical/.test(clock)) return true
  if (/90 min|7200|40 moves/.test(clock)) return true
  return clock.trim() === ''
}

function isTour(value: unknown): value is Tour {
  return typeof value === 'object' && value !== null && typeof (value as Tour).id === 'string' && typeof (value as Tour).name === 'string'
}

function nextPage(value: unknown, current: string): string | null {
  if (typeof value === 'string' && value.startsWith('http')) return value
  if (typeof value === 'number') {
    const url = new URL(current)
    url.searchParams.set('page', String(value))
    return url.toString()
  }
  return null
}

async function tourDetail(tourId: string): Promise<Awaited<ReturnType<typeof getJson>>> {
  const file = path.join(CACHE, `${tourId}.json`)
  try {
    return JSON.parse(await readFile(file, 'utf8')) as Awaited<ReturnType<typeof getJson>>
  } catch {
    const url = `https://lichess.org/api/broadcast/${tourId}`
    assertCollectionAllowed(url)
    const detail = await getJson(url)
    await mkdir(CACHE, { recursive: true })
    await writeFile(file, JSON.stringify(detail))
    return detail
  }
}

async function roundPgn(roundId: string): Promise<string> {
  const file = path.join(CACHE, `${roundId}.pgn`)
  try {
    return await readFile(file, 'utf8')
  } catch {
    // Fetch below.
  }
  const url = `https://lichess.org/api/broadcast/round/${roundId}.pgn`
  assertCollectionAllowed(url)
  const text = await getText(url)
  await mkdir(CACHE, { recursive: true })
  await writeFile(file, text)
  return text
}

async function getJson(url: string): Promise<Record<string, unknown> & { tour?: Tour; rounds?: { id?: string; name?: string; url?: string }[]; currentPageResults?: { tour?: Tour }[]; nextPage?: unknown }> {
  const text = await getText(url)
  return JSON.parse(text) as Awaited<ReturnType<typeof getJson>>
}

async function getText(url: string): Promise<string> {
  let last = 'request failed'
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await pause(attempt === 0 ? 200 : 800 * 2 ** attempt)
    const response = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/json, application/x-chess-pgn, text/plain' } })
    if (response.status === 429 || response.status >= 500) {
      last = `${response.status} ${url}`
      continue
    }
    if (!response.ok) throw new Error(`Lichess ${response.status} for ${url}`)
    return response.text()
  }
  throw new Error(last)
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
