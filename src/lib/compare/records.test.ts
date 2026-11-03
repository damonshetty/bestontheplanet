import { describe, expect, it } from 'vitest'

import { pairRecord, recordsGrid, type ResultCard } from './records'

function card(partial: Partial<ResultCard> & Pick<ResultCard, 'eventName' | 'eventDate'>): ResultCard {
  return { outcome: null, position: null, opponent: null, ...partial }
}

describe('head-to-head records', () => {
  it('counts a named opponent once, including a draw, and does not double a mirrored card', () => {
    const left = [
      card({ eventName: 'Demo Crown', eventDate: '2026-05-01', opponent: 'Demo Player B', outcome: 'win' }),
      card({ eventName: 'Demo Ranking', eventDate: '2026-06-01', opponent: 'Demo Player B', outcome: 'draw' }),
    ]
    const right = [
      card({ eventName: 'Demo Crown', eventDate: '2026-05-01', opponent: 'Demo Player A', outcome: 'loss' }),
      card({ eventName: 'Demo Ranking', eventDate: '2026-06-01', opponent: 'Demo Player A', outcome: 'draw' }),
    ]
    expect(pairRecord('Demo Player A', 'Demo Player B', left, right)).toEqual({ leftWins: 1, rightWins: 0, draws: 1 })
  })

  it('uses finishing position when neither card names the other, and ignores a shared event with nothing to compare', () => {
    const left = [
      card({ eventName: 'Demo Grand Prix', eventDate: '2026-07-01', position: 1 }),
      card({ eventName: 'Demo Sprint', eventDate: '2026-07-08' }),
    ]
    const right = [
      card({ eventName: 'Demo Grand Prix', eventDate: '2026-07-01', position: 3 }),
      card({ eventName: 'Demo Sprint', eventDate: '2026-07-08' }),
    ]
    expect(pairRecord('Demo Driver A', 'Demo Driver B', left, right)).toEqual({ leftWins: 1, rightWins: 0, draws: 0 })
  })

  it('builds a cell for every ordered pair', () => {
    const players = [
      { key: 'a', name: 'A', results: [card({ eventName: 'Match', eventDate: '2026-01-01', opponent: 'B', outcome: 'win' })] },
      { key: 'b', name: 'B', results: [] },
      { key: 'c', name: 'C', results: [] },
    ]
    const cells = recordsGrid(players)
    expect(cells).toHaveLength(6)
    expect(cells.find((cell) => cell.row === 'a' && cell.column === 'b')).toMatchObject({ leftWins: 1, rightWins: 0, draws: 0 })
    expect(cells.find((cell) => cell.row === 'b' && cell.column === 'a')).toMatchObject({ leftWins: 0, rightWins: 1, draws: 0 })
  })
})
