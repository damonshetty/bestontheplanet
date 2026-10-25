import { describe, expect, it } from 'vitest'

import type { EngineResult, ScoringConfig } from '../scoring/types'
import { compareForecast } from './forecast-view'

function config(): ScoringConfig {
  return {
    version: '0.2.0-draft',
    status: 'draft',
    windowMonths: 12,
    decayHalfLifeMonths: 6,
    minActivity: 1,
    minRecentActivity: 0,
    recentActivityMonths: 6,
    inactiveMonths: 18,
    minCoverage: 0,
    elo: { initial: 1500, kFactor: 24, scale: 400 },
    eventTiers: [],
    notes: [],
    inputs: [
      { key: 'rating', label: 'Rating', block: 'live_rating', weight: 70 },
      { key: 'recent', label: 'Recent', block: 'recent_results', weight: 30 },
    ],
    uncertainty: {
      initialDeviation: 80,
      minDeviation: 40,
      maxDeviation: 350,
      volatility: 0.06,
      tau: 0.5,
      ratingPeriodDays: 7,
    },
  }
}

function verified(partial: Omit<EngineResult, 'status' | 'secondSourceUrl'>): EngineResult {
  return { status: 'verified', secondSourceUrl: 'https://example.com/demo/second', ...partial }
}

const people = [
  { id: 'a', status: 'active' as const },
  { id: 'b', status: 'active' as const },
  { id: 'c', status: 'active' as const },
]

describe('compare forecast', () => {
  it('gives two players a win probability and refuses a mixed-sport field', () => {
    const past = verified({
      id: 'past',
      personId: 'a',
      opponentId: 'b',
      eventId: 'past',
      eventDate: '2026-09-01',
      eventTier: 4,
      outcome: 'win',
    })
    const later = verified({
      id: 'later',
      personId: 'b',
      opponentId: 'a',
      eventId: 'later',
      eventDate: '2026-10-25',
      eventTier: 5,
      outcome: 'win',
    })
    const match = compareForecast({
      sameSport: true,
      config: config(),
      people,
      results: [past, later],
      entrants: [
        { personId: 'a', name: 'Demo Player A' },
        { personId: 'b', name: 'Demo Player B' },
      ],
      asOf: '2026-10-24',
    })
    expect(match.kind).toBe('match')
    if (match.kind !== 'match') return
    const favourite = match.outcomes.find((outcome) => outcome.personId === 'a')
    const other = match.outcomes.find((outcome) => outcome.personId === 'b')
    expect(favourite?.probability).toBeGreaterThan(other?.probability ?? 1)
    expect(match.outcomes.reduce((sum, outcome) => sum + outcome.probability, 0) + (match.draw ?? 0)).toBeCloseTo(1, 8)

    const mixed = compareForecast({
      sameSport: false,
      config: config(),
      people,
      results: [past],
      entrants: [
        { personId: 'a', name: 'Demo Player A' },
        { personId: 'b', name: 'Demo Player B' },
      ],
      asOf: '2026-10-24',
    })
    expect(mixed).toEqual({ kind: 'unavailable', reason: 'Forecasts stay inside one sport.' })
  })

  it('returns a finishing order for three players and a reason when the method is missing', () => {
    const order = compareForecast({
      sameSport: true,
      config: config(),
      people,
      results: [
        verified({
          id: 'one',
          personId: 'a',
          opponentId: 'b',
          eventId: 'one',
          eventDate: '2026-08-01',
          eventTier: 4,
          outcome: 'win',
        }),
      ],
      entrants: [
        { personId: 'a', name: 'A' },
        { personId: 'b', name: 'B' },
        { personId: 'c', name: 'C' },
      ],
      asOf: '2026-10-24',
    })
    expect(order.kind).toBe('order')
    if (order.kind !== 'order') return
    expect(order.places.map((place) => place.place)).toEqual([1, 2, 3])
    expect(order.places.reduce((sum, place) => sum + place.winProbability, 0)).toBeCloseTo(1, 8)
    expect(compareForecast({ sameSport: true, config: null, people, results: [], entrants: [{ personId: 'a', name: 'A' }, { personId: 'b', name: 'B' }], asOf: '2026-10-24' }).kind).toBe('unavailable')
  })
})
