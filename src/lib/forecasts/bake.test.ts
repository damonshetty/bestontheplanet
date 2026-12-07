import { readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { bakeForecastSnapshot } from './bake'
import { FORECASTS } from './public'

describe('published forecast snapshot', () => {
  const committed = JSON.parse(readFileSync(path.resolve('src/lib/forecasts/public-data.json'), 'utf8'))

  it('matches what the repo reports and the locked track produce today', () => {
    // If this fails, run `npm run bake:forecasts` and review the diff.
    expect(committed).toEqual(JSON.parse(JSON.stringify(bakeForecastSnapshot())))
  })

  it('holds model probabilities only, every locked row sums to 1, and nothing is scored that was not', () => {
    const text = JSON.stringify(committed)
    expect(text).not.toMatch(/\b(odds|bookmaker|decimalPrice|price)\b/i)
    const track = JSON.parse(readFileSync(path.resolve('data/live/track.json'), 'utf8')) as {
      predictions: { id: string; locked: boolean }[]
      evaluations: { predictionId: string; favouriteId: string; actualId: string }[]
      scoreboard: { sport: string; n: number }[]
    }
    const lockedIds = new Set(track.predictions.filter((prediction) => prediction.locked).map((prediction) => prediction.id))
    expect(committed.locked.length).toBe(lockedIds.size)
    expect(committed.locked.length).toBeGreaterThan(0)
    for (const row of committed.locked) {
      const sum = row.probabilities.reduce((total: number, outcome: { probability: number }) => total + outcome.probability, 0)
      expect(Math.abs(sum - 1)).toBeLessThan(1e-6)
      expect(Date.parse(row.lockedAt)).toBeLessThan(Date.parse(row.startsAt))
      expect(lockedIds.has(row.id)).toBe(true)
    }
    for (const evaluation of track.evaluations) expect(lockedIds.has(evaluation.predictionId)).toBe(true)
    const favouritesWon = track.evaluations.filter((evaluation) => evaluation.favouriteId === evaluation.actualId).length
    const cricket = track.scoreboard.find((row) => row.sport === 'cricket' && row.n > 0)
    expect(committed.scored).toBe(track.evaluations.length)
    expect(committed.trackRecord.favouritesWon).toBe(favouritesWon)
    expect(committed.trackRecord.cricket?.n).toBe(cricket?.n)
    expect(committed.trackRecord.scored).toBe(track.evaluations.length)
  })

  it('copies the headline backtest figures unchanged', () => {
    const report = JSON.parse(readFileSync(path.resolve('data/backtests/report.json'), 'utf8'))
    const cricket = report.find((row: { sport: string }) => row.sport === 'cricket')
    expect(committed.walkForward020.cricket.engine.logLoss).toBe(cricket.engine.logLoss)
    expect(committed.walkForward020.cricket.sample.scoreable).toBe(2177)
    expect(committed.study030.chess.heldOutGain).toBeCloseTo(0.37254098389034385, 12)
    const chessDates = JSON.parse(
      readFileSync(path.resolve('data/backtests/report-0.3.1-chess-dates-2026-12-01.json'), 'utf8'),
    )
    expect(committed.chessDatesRerun.checkedOn).toBe('2026-12-01')
    expect(committed.chessDatesRerun.heldOut.engine.logLoss).toBe(chessDates.heldOut.engine.logLoss)
    expect(committed.chessDatesRerun.heldOut.engine.counted).toBe(627)
    expect(committed.chessDatesRerun.previous.heldOut.engine.counted).toBe(611)
  })

  it('matches the forecast service snapshot the Try it live page reads', () => {
    const service = JSON.parse(readFileSync(path.resolve('services/forecast/snapshot/public.json'), 'utf8')) as {
      containsBookmakerOdds: boolean
      disclaimer: string
      upcoming: { matchId: string; outcomes: { id: string; probability: number }[] }[]
      trackRecord: unknown[]
    }
    expect(service.containsBookmakerOdds).toBe(false)
    expect(service.disclaimer).toBe('For demonstration only, not betting advice. 18+ if you gamble')
    expect(service.upcoming.map((row) => row.matchId)).toEqual(FORECASTS.locked.map((row) => row.id))
    expect(service.trackRecord).toHaveLength(FORECASTS.scored)
    for (const [index, row] of service.upcoming.entries()) {
      expect(row.outcomes).toEqual(FORECASTS.locked[index]?.probabilities)
    }
  })
})
