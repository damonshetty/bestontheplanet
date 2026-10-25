import { describe, expect, it } from 'vitest'

import { inflateDeviation, uncertaintyShrink, updateGlickoPeriod } from './glicko'

describe('Glicko-2', () => {
  it('matches Glickman’s one-period worked example', () => {
    const next = updateGlickoPeriod(
      { rating: 1500, rd: 200, sigma: 0.06 },
      [
        { rating: 1400, rd: 30, score: 1 },
        { rating: 1550, rd: 100, score: 0 },
        { rating: 1700, rd: 300, score: 0 },
      ],
      0.5,
    )
    expect(next.rating).toBeCloseTo(1464.06, 1)
    expect(next.rd).toBeCloseTo(151.52, 1)
    expect(next.sigma).toBeCloseTo(0.05999, 4)
  })

  it('raises the winner and lowers deviation after a single game', () => {
    const start = { rating: 1500, rd: 200, sigma: 0.06 }
    const opponent = { rating: 1500, rd: 200, sigma: 0.06 }
    const winner = updateGlickoPeriod(start, [{ ...opponent, score: 1 }], 0.5)
    const loser = updateGlickoPeriod(start, [{ ...opponent, score: 0 }], 0.5)
    expect(winner.rating).toBeGreaterThan(start.rating)
    expect(loser.rating).toBeLessThan(start.rating)
    expect(winner.rating - start.rating).toBeCloseTo(start.rating - loser.rating, 6)
    expect(winner.rd).toBeLessThan(start.rd)
  })

  it('widens deviation across empty periods and caps it', () => {
    const fresh = { rating: 1600, rd: 80, sigma: 0.06 }
    const idle = inflateDeviation(fresh, 40, 350)
    const capped = inflateDeviation(fresh, 5000, 350)
    expect(idle.rd).toBeGreaterThan(fresh.rd)
    expect(idle.rating).toBe(fresh.rating)
    expect(capped.rd).toBe(350)
  })

  it('shrinks toward even odds as deviation grows', () => {
    expect(uncertaintyShrink(0)).toBe(1)
    expect(uncertaintyShrink(80)).toBeGreaterThan(uncertaintyShrink(350))
    expect(uncertaintyShrink(350)).toBeGreaterThan(0.5)
    expect(uncertaintyShrink(350)).toBeLessThan(0.75)
  })
})
