import { describe, expect, it } from 'vitest'

import { bestKeys, compareStatRows, type CompareStatInput } from './stats'

const players: CompareStatInput[] = [
  { key: 'a', rank: 2, score: 80, elo: 1600, deviation: 80, movement: 1, results: 4 },
  { key: 'b', rank: 1, score: 80, elo: 1500, deviation: 40, movement: -2, results: 6 },
  { key: 'c', rank: null, score: null, elo: null, deviation: null, movement: null, results: null },
]

describe('compare stats', () => {
  it('highlights tied leaders, but nothing when everyone ties', () => {
    expect(bestKeys([{ key: 'a', value: 3 }, { key: 'b', value: 3 }, { key: 'c', value: 1 }], 'higher')).toEqual(['a', 'b'])
    expect(bestKeys([{ key: 'a', value: 3 }, { key: 'b', value: 3 }, { key: 'c', value: null }], 'higher')).toEqual([])
    expect(bestKeys([{ key: 'a', value: null }], 'lower')).toEqual([])
    const rows = compareStatRows(players)
    const byId = Object.fromEntries(rows.map((row) => [row.id, row]))
    expect(byId.rank.best).toEqual(['b'])
    expect(byId.score.best).toEqual([]) // a and b tie, c is blank: no leader
    expect(byId.elo.best).toEqual(['a'])
    expect(byId.deviation.best).toEqual(['b'])
    expect(byId.movement.best).toEqual(['a'])
    expect(byId.results.best).toEqual(['b'])
    expect(byId.score.cells.map((cell) => cell.text)).toEqual(['80.00', '80.00', '–'])
    expect(byId.movement.cells[1].text).toBe('−2')
  })

  it('leaves a deviation row unhighlighted when no band is stored', () => {
    const [row] = compareStatRows([
      { key: 'a', rank: 1, score: 1, elo: 1500, deviation: null, movement: 0, results: 1 },
      { key: 'b', rank: 2, score: 1, elo: 1490, deviation: null, movement: 0, results: 1 },
    ]).filter((entry) => entry.id === 'deviation')
    expect(row.best).toEqual([])
    expect(row.cells.every((cell) => cell.text === '–')).toBe(true)
  })
})
