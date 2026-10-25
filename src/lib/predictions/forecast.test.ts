import { describe, expect, it } from 'vitest'

import type { EngineResult, ScoringConfig } from '../scoring/types'
import { scoreCategory } from '../scoring/engine'
import { davidsonProbabilities, dayBefore, forecastFixture, shrinkPair } from './forecast'

function config(overrides: Partial<ScoringConfig> = {}): ScoringConfig {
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
      initialDeviation: 200,
      minDeviation: 40,
      maxDeviation: 350,
      volatility: 0.06,
      tau: 0.5,
      ratingPeriodDays: 7,
    },
    ...overrides,
  }
}

function verified(partial: Omit<EngineResult, 'status' | 'secondSourceUrl'>): EngineResult {
  return { status: 'verified', secondSourceUrl: 'https://example.com/demo/second', ...partial }
}

describe('forecasts', () => {
  it('gives the higher rating the higher win probability and shrinks a wide deviation toward even', () => {
    const sharp = davidsonProbabilities(1700, 1500, 0, 400)
    expect(sharp.draw).toBe(0)
    expect(sharp.aWin).toBeGreaterThan(sharp.bWin)
    expect(sharp.aWin + sharp.bWin).toBeCloseTo(1, 12)
    const withDraw = davidsonProbabilities(1500, 1500, 0.55, 400)
    expect(withDraw.draw).toBeGreaterThan(0.2)
    expect(withDraw.aWin).toBeCloseTo(withDraw.bWin, 12)

    const shrunk = shrinkPair(1700, 1500, 350, 350)
    expect(Math.abs(shrunk.a - shrunk.b)).toBeLessThan(200)
    const tight = shrinkPair(1700, 1500, 0, 0)
    expect(tight.a).toBeCloseTo(1700, 8)
  })

  it('does not use a result dated on or after the fixture', () => {
    const past = verified({
      id: 'past',
      personId: 'a',
      opponentId: 'b',
      eventId: 'past',
      eventDate: '2026-01-01',
      eventTier: 3,
      outcome: 'win',
    })
    const sameDay = verified({
      id: 'same',
      personId: 'a',
      opponentId: 'b',
      eventId: 'same',
      eventDate: '2026-02-01',
      eventTier: 5,
      outcome: 'loss',
    })
    const future = verified({
      id: 'future',
      personId: 'b',
      opponentId: 'a',
      eventId: 'future',
      eventDate: '2026-03-01',
      eventTier: 5,
      outcome: 'win',
    })
    const people = [
      { id: 'a', status: 'active' as const },
      { id: 'b', status: 'active' as const },
    ]
    const fixture = {
      config: config(),
      people,
      startsOn: '2026-02-01',
      shape: 'head-to-head' as const,
      entrants: [
        { personId: 'a', side: 'a' as const },
        { personId: 'b', side: 'b' as const },
      ],
    }
    const clean = forecastFixture({ ...fixture, results: [past] })
    const polluted = forecastFixture({ ...fixture, results: [past, sameDay, future] })
    expect(polluted.outcomes.map((outcome) => outcome.probability)).toEqual(
      clean.outcomes.map((outcome) => outcome.probability),
    )
    expect(clean.outcomes.find((outcome) => outcome.id === 'a')?.probability).toBeGreaterThan(0.5)
  })

  it('sums race win probabilities to 1 and puts the stronger driver first', () => {
    const forecast = forecastFixture({
      config: config({ adapter: { kind: 'formula-1', model: 'plackett-luce' } }),
      people: ['a', 'b', 'c'].map((id) => ({ id, status: 'active' as const })),
      results: [
        verified({ id: 'a', personId: 'a', eventId: 'r1', eventDate: '2026-01-01', eventTier: 5, position: 1 }),
        verified({ id: 'b', personId: 'b', eventId: 'r1', eventDate: '2026-01-01', eventTier: 5, position: 2 }),
        verified({ id: 'c', personId: 'c', eventId: 'r1', eventDate: '2026-01-01', eventTier: 5, position: 3 }),
      ],
      startsOn: '2026-06-01',
      shape: 'field',
      entrants: [{ personId: 'a' }, { personId: 'b' }, { personId: 'c' }],
      unit: 'finishing-order',
    })
    const total = forecast.outcomes.reduce((sum, outcome) => sum + outcome.probability, 0)
    expect(total).toBeCloseTo(1, 8)
    const order = forecast.predictedScore?.order as { personId: string }[]
    expect(order[0].personId).toBe('a')
  })

  it('reuses ratings prepared for the day before the fixture', () => {
    const results = [
      verified({
        id: 'past',
        personId: 'a',
        opponentId: 'b',
        eventId: 'past',
        eventDate: '2026-01-01',
        eventTier: 4,
        outcome: 'win',
      }),
    ]
    const people = [
      { id: 'a', status: 'active' as const },
      { id: 'b', status: 'active' as const },
    ]
    const startsOn = '2026-02-01'
    const direct = forecastFixture({
      config: config(),
      people,
      results,
      startsOn,
      shape: 'head-to-head',
      entrants: [
        { personId: 'a', side: 'a' },
        { personId: 'b', side: 'b' },
      ],
    })
    const prepared = scoreCategory(
      { config: config(), people, results, asOf: dayBefore(startsOn) },
      { rankBands: false },
    )
    const cached = forecastFixture({
      config: config(),
      people,
      results,
      startsOn,
      shape: 'head-to-head',
      entrants: [
        { personId: 'a', side: 'a' },
        { personId: 'b', side: 'b' },
      ],
      prepared,
    })
    expect(cached.outcomes).toEqual(direct.outcomes)
    expect(cached.ratings.map((side) => side.rating)).toEqual(direct.ratings.map((side) => side.rating))
  })
})
