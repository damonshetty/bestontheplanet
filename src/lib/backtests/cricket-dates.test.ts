import { readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { parseCricsheetBacktest } from './cricket'

type Match = { eventName: string; eventDate: string; matchId: string }

describe('cricket match dates', () => {
  it('keeps each match on its own start date, including several matches in one series', () => {
    const file = JSON.parse(readFileSync(path.resolve('data/backtests/cricket.json'), 'utf8')) as { records: Match[] }
    const byEvent = new Map<string, Map<string, number>>()
    for (const record of file.records) {
      const dates = byEvent.get(record.eventName) ?? new Map<string, number>()
      dates.set(record.eventDate, (dates.get(record.eventDate) ?? 0) + 1)
      byEvent.set(record.eventName, dates)
    }
    const multi = [...byEvent.values()].filter((dates) => dates.size > 1)
    expect(multi.length).toBeGreaterThan(200)
    for (const [name, dates] of byEvent) {
      const matches = [...dates.values()].reduce((sum, count) => sum + count, 0)
      if (matches >= 5) expect(dates.size, name).toBeGreaterThan(1)
    }
  })

  it('stores the match start from Cricsheet, so a series is not one date', () => {
    const shared = {
      sourceUrl: 'https://cricsheet.org/downloads/t20s_male_json.zip',
      checkedOn: '2026-11-29',
      from: '2023-10-01',
      to: '2026-11-29',
      format: 't20' as const,
    }
    const match = (id: string, date: string) =>
      parseCricsheetBacktest({
        ...shared,
        matchId: id,
        document: {
          info: {
            dates: [date],
            gender: 'male',
            match_type: 'T20',
            team_type: 'international',
            teams: ['Scotland', 'Netherlands'],
            event: { name: 'Tri-Nation T20I Series' },
            outcome: { winner: 'Scotland' },
          },
        },
      })
    const first = match('a', '2025-08-17')
    const second = match('b', '2025-08-19')
    expect(first.ok && second.ok).toBe(true)
    if (!first.ok || !second.ok) return
    expect(first.record.eventName).toBe(second.record.eventName)
    expect(first.record.eventDate).toBe('2025-08-17')
    expect(second.record.eventDate).toBe('2025-08-19')
  })
})
