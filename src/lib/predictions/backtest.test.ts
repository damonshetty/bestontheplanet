import { describe, expect, it } from 'vitest'

import type { EngineResult, ScoringConfig } from '../scoring/types'
import { backtestHistory } from './backtest'
import { promotionAllowed, retuneParameters } from './tune'

function config(kFactor: number): ScoringConfig {
  return {
    version: '0.2.0-draft',
    status: 'draft',
    windowMonths: 24,
    decayHalfLifeMonths: 6,
    minActivity: 1,
    minRecentActivity: 0,
    recentActivityMonths: 12,
    inactiveMonths: 24,
    minCoverage: 0,
    elo: { initial: 1500, kFactor, scale: 400 },
    eventTiers: [],
    notes: [],
    inputs: [
      { key: 'rating', label: 'Rating', block: 'live_rating', weight: 80 },
      { key: 'recent', label: 'Recent', block: 'recent_results', weight: 20 },
    ],
    forecast: { recentWeightFactor: 1 },
  }
}

function series(winner: string, loser: string, dates: string[]): EngineResult[] {
  return dates.map((date, index) => ({
    id: `${winner}-${date}-${index}`,
    personId: winner,
    opponentId: loser,
    eventId: `e-${date}-${index}`,
    eventDate: date,
    eventTier: 3,
    outcome: 'win' as const,
    status: 'verified' as const,
    secondSourceUrl: 'https://example.com/demo/second',
  }))
}

const people = [
  { id: 'a', status: 'active' as const },
  { id: 'b', status: 'active' as const },
]

const trainDates = ['2026-01-01', '2026-02-01', '2026-03-01', '2026-04-01']
const holdoutDate = '2026-05-01'

describe('backtest harness', () => {
  it('is deterministic and learns a repeated winner', () => {
    const results = series('a', 'b', [...trainDates, holdoutDate])
    const first = backtestHistory({ config: config(32), people, results })
    const second = backtestHistory({ config: config(32), people, results })
    expect(first.events.map((event) => event.probabilities)).toEqual(second.events.map((event) => event.probabilities))
    expect(first.counted).toBe(5)
    expect(first.calibration.reduce((sum, bucket) => sum + bucket.count, 0)).toBe(5)
    expect(first.accuracy).toBeGreaterThan(0.5)
    expect(first.logLoss).not.toBeNull()
  })

  it('registers a challenger only when held-out log loss improves', () => {
    const grid = { kFactor: [4, 40], decayHalfLifeMonths: [6], recentWeightFactor: [1] }
    const wins = retuneParameters({
      config: config(4),
      people,
      results: series('a', 'b', [...trainDates, holdoutDate]),
      grid,
      holdoutFraction: 0.2,
    })
    expect(wins.improved).toBe(true)
    expect(wins.best.candidate.kFactor).toBe(40)
    expect(wins.best.heldOut.logLoss ?? 1).toBeLessThan(wins.current.heldOut.logLoss ?? 0)

    const alreadyFit = retuneParameters({
      config: config(40),
      people,
      results: series('a', 'b', [...trainDates, holdoutDate]),
      grid,
      holdoutFraction: 0.2,
    })
    expect(alreadyFit.improved).toBe(false)

    const upset = retuneParameters({
      config: config(4),
      people,
      results: [
        ...series('a', 'b', trainDates),
        ...series('b', 'a', [holdoutDate]),
      ],
      grid,
      holdoutFraction: 0.2,
    })
    expect(upset.best.candidate.kFactor).toBe(40)
    expect(upset.improved).toBe(false)
  })

  it('does not promote a one-event or sub-0.01 held-out gain', () => {
    expect(promotionAllowed({ improved: true, heldOutCount: 1, gain: 0.2 })).toBe(false)
    expect(promotionAllowed({ improved: true, heldOutCount: 4, gain: 0.009 })).toBe(false)
    expect(promotionAllowed({ improved: false, heldOutCount: 4, gain: 0.2 })).toBe(false)
    expect(promotionAllowed({ improved: true, heldOutCount: 4, gain: 0.012 })).toBe(true)
  })
})
