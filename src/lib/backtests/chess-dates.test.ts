import { readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

type Game = { eventDate: string; eventName: string; sourceUrl: string; personId: string; opponentId: string }
type EventSource = {
  slug: string
  from: string | null
  to: string | null
  rounds: number
  broadcastUrl: string | null
  gameDates: string[]
  games: number
}

const chess = JSON.parse(readFileSync(path.resolve('data/backtests/chess.json'), 'utf8')) as { records: Game[] }
const catalogue = JSON.parse(readFileSync(path.resolve('data/backtests/chess-events.json'), 'utf8')) as {
  checkedOn: string
  events: EventSource[]
}

function gamesFor(slug: string): Game[] {
  return chess.records.filter((record) => record.sourceUrl.includes(`/${slug}/`))
}

describe('chess game dates', () => {
  it('keeps every multi-day broadcast inside its own date range, with more than one game date', () => {
    const multi = catalogue.events.filter((event) => event.from && event.to && event.from !== event.to && event.rounds > 1)
    expect(multi.length).toBeGreaterThan(10)
    for (const event of multi) {
      expect(event.broadcastUrl, event.slug).toMatch(/^https:\/\/lichess\.org\/broadcast\//)
      const games = gamesFor(event.slug)
      expect(games.length, event.slug).toBeGreaterThan(0)
      const dates = [...new Set(games.map((game) => game.eventDate))]
      expect(dates.length, `${event.slug} still has one date`).toBeGreaterThan(1)
      for (const day of dates) {
        expect(day >= (event.from as string) && day <= (event.to as string), `${event.slug} ${day}`).toBe(true)
      }
    }
  })

  it('dates Norway Chess 2026, the Candidates and the Sinquefield Cup by round', () => {
    const norway = gamesFor('norway-chess-2026-open')
    expect(new Set(norway.map((game) => game.eventDate))).toEqual(
      new Set([
        '2026-05-25',
        '2026-05-26',
        '2026-05-27',
        '2026-05-28',
        '2026-05-30',
        '2026-05-31',
        '2026-06-01',
        '2026-06-02',
        '2026-06-04',
        '2026-06-05',
      ]),
    )
    expect(norway.some((game) => game.eventDate === '2026-05-24')).toBe(false)
    const candidates = [...new Set(gamesFor('fide-candidates-2026-open').map((game) => game.eventDate))].sort()
    expect(candidates[0]).toBe('2026-03-29')
    expect(candidates.at(-1)).toBe('2026-04-15')
    expect(candidates).not.toContain('2026-03-21')
    const sinquefield = [...new Set(gamesFor('gct-sinquefield-cup-2026').map((game) => game.eventDate))].sort()
    expect(sinquefield[0]).toBe('2026-08-10')
    expect(sinquefield.at(-1)).toBe('2026-08-19')
    expect(sinquefield).not.toContain('2026-08-04')
  })
})
