import { describe, expect, it } from 'vitest'

import type { BacktestRecord } from '../backtests/types'
import { method030 } from '../predictions/method030'
import { methods } from '../../seed/methods'
import { orientCricket, ratingGap, walkChess, walkCricket } from './walk'

function cricketRecord(partial: Pick<BacktestRecord, 'id' | 'eventDate' | 'personId' | 'opponentId' | 'homeId'>): BacktestRecord {
  return {
    matchId: partial.id,
    eventName: 'Match',
    eventTier: 4,
    outcome: 'win',
    scoreable: true,
    resultLabel: 'winner',
    cricketFormat: 't20',
    sourceUrl: 'https://cricsheet.org/downloads/',
    checkedOn: '2026-12-01',
    credit: 'Cricsheet',
    secondSourceUrl: null,
    ...partial,
  }
}

describe('pre-match challenger features', () => {
  it('orients cricket by name, not by the winner stored on the row', () => {
    const oriented = orientCricket(
      cricketRecord({ id: '1', eventDate: '2024-01-02', personId: 'Zimbabwe', opponentId: 'Australia', homeId: 'Australia' }),
    )
    expect(oriented).toEqual({ sideA: 'Australia', sideB: 'Zimbabwe', actual: 1 })
  })

  it('keeps the same-day result out of the pre-match gap', () => {
    const records = [
      cricketRecord({ id: '1', eventDate: '2024-01-01', personId: 'Australia', opponentId: 'England', homeId: 'Australia' }),
      cricketRecord({ id: '2', eventDate: '2024-01-02', personId: 'Australia', opponentId: 'England', homeId: null }),
      cricketRecord({ id: '3', eventDate: '2024-01-02', personId: 'India', opponentId: 'Pakistan', homeId: 'India' }),
    ]
    const rows = walkCricket({ config: methods.cricket, records })
    const first = rows.find((row) => row.id === '1')
    const second = rows.find((row) => row.id === '2')
    const sameDay = rows.find((row) => row.id === '3')
    expect(first?.gap).toBeCloseTo(0, 8)
    expect(first?.home).toBe(1)
    expect(first?.actual).toBe(0)
    expect(second && first && second.gap).toBeGreaterThan(0)
    expect(sameDay?.gap).toBeCloseTo(0, 8)
    expect(sameDay?.champion.reduce((sum, value) => sum + value, 0)).toBeCloseTo(1, 8)
    const later = ratingGap({
      config: methods.cricket,
      records,
      startsOn: '2024-02-01',
      sideA: 'Australia',
      sideB: 'England',
    })
    expect(later).toBeGreaterThan(second?.gap ?? 0)
  })

  it('scores chess as White, draw and Black, with no home flag', () => {
    const game = (id: string, date: string, white: string, black: string, outcome: 'win' | 'draw' | 'loss'): BacktestRecord => ({
      id,
      matchId: id,
      eventDate: date,
      eventName: 'Event',
      eventTier: 5,
      personId: white,
      opponentId: black,
      outcome,
      scoreable: true,
      resultLabel: outcome,
      timeControl: 'classical',
      homeId: null,
      whiteElo: 2750,
      blackElo: 2750,
      sourceUrl: 'https://lichess.org/broadcast/event',
      checkedOn: '2026-12-01',
      credit: 'Lichess CC0',
      secondSourceUrl: null,
    })
    const rows = walkChess({
      config: method030(methods.chess, 'chess'),
      records: [
        game('g1', '2024-05-01', 'White One', 'Black One', 'win'),
        game('g2', '2024-05-01', 'White Two', 'Black Two', 'draw'),
        game('g3', '2024-05-02', 'White One', 'Black One', 'draw'),
      ],
    })
    expect(rows.map((row) => row.home)).toEqual([0, 0, 0])
    expect(rows.map((row) => row.actual)).toEqual([0, 1, 1])
    for (const row of rows) {
      expect(row.champion).toHaveLength(3)
      expect(row.champion.reduce((sum, value) => sum + value, 0)).toBeCloseTo(1, 6)
      expect(row.outcomeIds[1]).toBe('draw')
    }
    const first = rows.find((row) => row.id === 'g1')
    const third = rows.find((row) => row.id === 'g3')
    expect(first).toBeDefined()
    expect(third).toBeDefined()
    expect(first?.gap).toBeCloseTo(0, 8)
    expect(third?.gap ?? 0).toBeGreaterThan(first?.gap ?? 0)
  })
})
