import { readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { bakeForecastSnapshot } from './bake'

describe('published forecast snapshot', () => {
  const committed = JSON.parse(readFileSync(path.resolve('src/lib/forecasts/public-data.json'), 'utf8'))

  it('matches what the repo reports and the locked track produce today', () => {
    // If this fails, run `npm run bake:forecasts` and review the diff.
    expect(committed).toEqual(JSON.parse(JSON.stringify(bakeForecastSnapshot())))
  })

  it('holds model probabilities only, every locked row sums to 1, and nothing is scored that was not', () => {
    const text = JSON.stringify(committed)
    expect(text).not.toMatch(/\b(odds|bookmaker|decimalPrice|price)\b/i)
    expect(committed.locked.length).toBe(26)
    for (const row of committed.locked) {
      const sum = row.probabilities.reduce((total: number, outcome: { probability: number }) => total + outcome.probability, 0)
      expect(Math.abs(sum - 1)).toBeLessThan(1e-6)
      expect(Date.parse(row.lockedAt)).toBeLessThan(Date.parse(row.startsAt))
    }
    expect(committed.scored).toBe(0)
  })

  it('copies the headline backtest figures unchanged', () => {
    const report = JSON.parse(readFileSync(path.resolve('data/backtests/report.json'), 'utf8'))
    const cricket = report.find((row: { sport: string }) => row.sport === 'cricket')
    expect(committed.walkForward020.cricket.engine.logLoss).toBe(cricket.engine.logLoss)
    expect(committed.walkForward020.cricket.sample.scoreable).toBe(2177)
    expect(committed.study030.chess.heldOutGain).toBeCloseTo(0.37254098389034385, 12)
  })
})
