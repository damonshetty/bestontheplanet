import { describe, expect, it } from 'vitest'

import { parseScoringConfig } from './config'
import { scoreCategory } from './engine'
import type { EngineResult, ScoringConfig } from './types'

const AS_OF = '2026-10-24'

function verified(partial: Omit<EngineResult, 'status' | 'secondSourceUrl'> & Partial<EngineResult>): EngineResult {
  return { status: 'verified', secondSourceUrl: 'https://example.com/demo/second', ...partial }
}

function base(overrides: Partial<ScoringConfig> = {}): ScoringConfig {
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
    eventTiers: [{ tier: 5, label: 'Major' }],
    notes: ['Draft extension test.'],
    inputs: [{ key: 'rating', label: 'Site rating', block: 'live_rating', weight: 100 }],
    uncertainty: {
      initialDeviation: 350,
      minDeviation: 40,
      maxDeviation: 350,
      volatility: 0.06,
      tau: 0.5,
      ratingPeriodDays: 7,
    },
    ...overrides,
  }
}

describe('extended ratings', () => {
  it('publishes a deviation band and widens it when a player goes quiet', () => {
    const results = [
      verified({
        id: 'a1',
        personId: 'busy',
        opponentId: 'quiet',
        eventId: 'e1',
        eventDate: '2026-01-10',
        eventTier: 4,
        outcome: 'win',
      }),
      verified({
        id: 'a2',
        personId: 'busy',
        opponentId: 'other',
        eventId: 'e2',
        eventDate: '2026-10-01',
        eventTier: 4,
        outcome: 'win',
      }),
    ]
    const early = scoreCategory({
      config: base(),
      asOf: '2026-01-10',
      people: [
        { id: 'busy', status: 'active' },
        { id: 'quiet', status: 'active' },
      ],
      results,
    })
    const later = scoreCategory({
      config: base(),
      asOf: AS_OF,
      people: [
        { id: 'busy', status: 'active' },
        { id: 'quiet', status: 'active' },
      ],
      results,
    })
    const quietEarly = [...early.ranked, ...early.provisional].find((row) => row.personId === 'quiet')
    const quietLater = [...later.ranked, ...later.provisional].find((row) => row.personId === 'quiet')
    const busyLater = [...later.ranked, ...later.provisional].find((row) => row.personId === 'busy')
    expect(quietEarly?.ratingDeviation).not.toBeNull()
    expect(quietLater?.ratingDeviation ?? 0).toBeGreaterThan(quietEarly?.ratingDeviation ?? 0)
    expect(busyLater?.ratingDeviation ?? 999).toBeLessThan(quietLater?.ratingDeviation ?? 0)
    expect(busyLater?.ratingLow ?? 0).toBeLessThan(busyLater?.elo ?? 0)
    expect(busyLater?.ratingHigh ?? 0).toBeGreaterThan(busyLater?.elo ?? 0)
  })

  it('moves the rating further for a wider frame margin and for a classical game than for bullet', () => {
    const match = (id: string, margin: number) =>
      verified({
        id,
        personId: 'winner',
        opponentId: 'loser',
        eventId: id,
        eventDate: '2026-10-01',
        eventTier: 4,
        outcome: 'win',
        margin,
      })
    const marginConfig = base({
      marginOfVictory: { enabled: true, alpha: 0.2, cap: 2 },
      adapter: { kind: 'snooker' },
    })
    const narrow = scoreCategory({
      config: marginConfig,
      asOf: AS_OF,
      people: [
        { id: 'winner', status: 'active' },
        { id: 'loser', status: 'active' },
      ],
      results: [match('narrow', 1)],
    })
    const wide = scoreCategory({
      config: marginConfig,
      asOf: AS_OF,
      people: [
        { id: 'winner', status: 'active' },
        { id: 'loser', status: 'active' },
      ],
      results: [match('wide', 12)],
    })
    const narrowElo = narrow.ranked.find((row) => row.personId === 'winner')?.elo ?? 0
    const wideElo = wide.ranked.find((row) => row.personId === 'winner')?.elo ?? 0
    expect(wideElo).toBeGreaterThan(narrowElo)

    const chess = base({
      adapter: {
        kind: 'chess',
        timeControlWeights: { classical: 1, rapid: 0.55, blitz: 0.3, bullet: 0.15 },
      },
    })
    const classical = scoreCategory({
      config: chess,
      asOf: AS_OF,
      people: [
        { id: 'winner', status: 'active' },
        { id: 'loser', status: 'active' },
      ],
      results: [
        verified({
          id: 'c',
          personId: 'winner',
          opponentId: 'loser',
          eventId: 'c',
          eventDate: '2026-10-01',
          eventTier: 4,
          outcome: 'win',
          timeControl: 'classical',
        }),
      ],
    })
    const bullet = scoreCategory({
      config: chess,
      asOf: AS_OF,
      people: [
        { id: 'winner', status: 'active' },
        { id: 'loser', status: 'active' },
      ],
      results: [
        verified({
          id: 'b',
          personId: 'winner',
          opponentId: 'loser',
          eventId: 'b',
          eventDate: '2026-10-01',
          eventTier: 4,
          outcome: 'win',
          timeControl: 'bullet',
        }),
      ],
    })
    expect(classical.ranked.find((row) => row.personId === 'winner')?.elo ?? 0).toBeGreaterThan(
      bullet.ranked.find((row) => row.personId === 'winner')?.elo ?? 0,
    )
  })

  it('ranks the race winner first under Plackett-Luce and lets a Test score move a rating more than a T20 score', () => {
    const race = scoreCategory({
      config: base({
        adapter: { kind: 'formula-1', model: 'plackett-luce' },
        inputs: [{ key: 'recent', label: 'Recent', block: 'recent_results', weight: 100 }],
      }),
      asOf: AS_OF,
      people: [
        { id: 'p1', status: 'active' },
        { id: 'p2', status: 'active' },
        { id: 'p3', status: 'active' },
      ],
      results: [1, 2, 3].map((position) =>
        verified({
          id: `p${position}`,
          personId: `p${position}`,
          eventId: 'race',
          eventDate: '2026-10-01',
          eventTier: 5,
          position,
        }),
      ),
    })
    expect(race.ranked.map((row) => row.personId)).toEqual(['p1', 'p2', 'p3'])
    expect(race.ranked[0].elo ?? 0).toBeGreaterThan(race.ranked[2].elo ?? 0)

    const cricket = base({
      adapter: {
        kind: 'cricket',
        formatWeights: { test: 1, odi: 0.75, t20: 0.55 },
        roleWeights: { batting: 1, bowling: 1, keeping: 0.8, 'all-round': 1 },
      },
      marginOfVictory: { enabled: true, alpha: 0.05, cap: 1.4 },
    })
    const innings = (format: 'test' | 't20') =>
      scoreCategory({
        config: cricket,
        asOf: AS_OF,
        people: [
          { id: 'top', status: 'active' },
          { id: 'other', status: 'active' },
        ],
        results: [
          verified({
            id: `${format}-a`,
            personId: 'top',
            eventId: format,
            eventDate: '2026-10-01',
            eventTier: 4,
            position: 1,
            score: 80,
            cricketFormat: format,
            cricketRole: 'batting',
          }),
          verified({
            id: `${format}-b`,
            personId: 'other',
            eventId: format,
            eventDate: '2026-10-01',
            eventTier: 4,
            position: 2,
            score: 20,
            cricketFormat: format,
            cricketRole: 'batting',
          }),
        ],
      })
    const testElo = innings('test').ranked.find((row) => row.personId === 'top')?.elo ?? 0
    const t20Elo = innings('t20').ranked.find((row) => row.personId === 'top')?.elo ?? 0
    expect(testElo).toBeGreaterThan(t20Elo)
  })

  it('parses the 0.2.0 blocks and rejects an unknown adapter', () => {
    const parsed = parseScoringConfig({
      ...base(),
      marginOfVictory: { enabled: true, alpha: 0.1, cap: 1.5 },
      adapter: { kind: 'darts' },
      forecast: { recentWeightFactor: 1 },
    })
    expect(parsed.uncertainty?.tau).toBe(0.5)
    expect(parsed.adapter?.kind).toBe('darts')
    expect(() => parseScoringConfig({ ...base(), adapter: { kind: 'tennis' } })).toThrow(/adapter\.kind/)
  })
})
