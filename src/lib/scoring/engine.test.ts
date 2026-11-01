import { describe, expect, it } from 'vitest'

import { parseScoringConfig } from './config'
import { DAYS_PER_MONTH, recencyWeight } from './dates'
import { scoreCategory } from './engine'
import { fingerprint } from './fingerprint'
import type { EnginePerson, EngineResult, ScoringConfig } from './types'

const AS_OF = '2026-10-24'

function config(inputs: ScoringConfig['inputs'], overrides: Partial<ScoringConfig> = {}): ScoringConfig {
  return {
    version: '0.1.0-draft',
    status: 'draft',
    windowMonths: 12,
    decayHalfLifeMonths: 6,
    minActivity: 1,
    minRecentActivity: 0,
    recentActivityMonths: 6,
    inactiveMonths: 12,
    minCoverage: 0,
    elo: { initial: 1500, kFactor: 24, scale: 400 },
    eventTiers: [{ tier: 5, label: 'Major' }],
    notes: ['Draft test config.'],
    inputs,
    ...overrides,
  }
}

const recentOnly = config([{ key: 'recent', label: 'Recent results', block: 'recent_results', weight: 100 }])

function verified(partial: Omit<EngineResult, 'status' | 'secondSourceUrl'> & Partial<EngineResult>): EngineResult {
  return {
    status: 'verified',
    secondSourceUrl: 'https://example.com/demo/second',
    ...partial,
  }
}

const people = (...ids: string[]): EnginePerson[] => ids.map((id) => ({ id, status: 'active' }))

describe('recency decay', () => {
  it('halves the weight at one half-life and ignores nothing at age zero', () => {
    const halfLife = 6 * DAYS_PER_MONTH
    expect(recencyWeight(0, halfLife)).toBe(1)
    expect(recencyWeight(halfLife, halfLife)).toBeCloseTo(0.5, 12)
    expect(recencyWeight(halfLife * 2, halfLife)).toBeCloseTo(0.25, 12)
  })
})

describe('scoreCategory', () => {
  it('ranks a newer win above an older win against equal opposition', () => {
    const older = '2026-04-24'
    const output = scoreCategory({
      config: recentOnly,
      asOf: AS_OF,
      people: people('newer', 'older'),
      results: [
        verified({
          id: 'n',
          personId: 'newer',
          opponentId: 'opp-n',
          eventId: 'en',
          eventDate: AS_OF,
          eventTier: 5,
          outcome: 'win',
        }),
        verified({
          id: 'o',
          personId: 'older',
          opponentId: 'opp-o',
          eventId: 'eo',
          eventDate: older,
          eventTier: 5,
          outcome: 'win',
        }),
      ],
    })

    expect(output.ranked.map((row) => row.personId)).toEqual(['newer', 'older'])
    expect(output.ranked[0].score).toBeGreaterThan(output.ranked[1].score ?? 0)
    const newerRaw = output.ranked[0].components[0].raw ?? 0
    const olderRaw = output.ranked[1].components[0].raw ?? 0
    expect(olderRaw).toBeLessThan(newerRaw)
    expect(olderRaw / newerRaw).toBeCloseTo(0.5, 1)
  })

  it('ignores results outside the window, pending results, and verified results with no second source', () => {
    const base = scoreCategory({
      config: recentOnly,
      asOf: AS_OF,
      people: people('newer', 'older'),
      results: [
        verified({
          id: 'n',
          personId: 'newer',
          opponentId: 'opp-n',
          eventId: 'en',
          eventDate: AS_OF,
          eventTier: 5,
          outcome: 'win',
        }),
        verified({
          id: 'o',
          personId: 'older',
          opponentId: 'opp-o',
          eventId: 'eo',
          eventDate: '2026-04-24',
          eventTier: 5,
          outcome: 'win',
        }),
      ],
    })
    const polluted = scoreCategory({
      config: recentOnly,
      asOf: AS_OF,
      people: people('newer', 'older'),
      results: [
        ...baseRankedResults(),
        verified({
          id: 'ancient',
          personId: 'older',
          opponentId: 'opp-z',
          eventId: 'ancient',
          eventDate: '2020-01-01',
          eventTier: 5,
          outcome: 'win',
        }),
        {
          id: 'pending',
          personId: 'older',
          opponentId: 'opp-p',
          eventId: 'pending',
          eventDate: AS_OF,
          eventTier: 5,
          outcome: 'win',
          status: 'pending',
          secondSourceUrl: 'https://example.com/demo/second',
        },
        {
          id: 'one-source',
          personId: 'older',
          opponentId: 'opp-s',
          eventId: 'one-source',
          eventDate: AS_OF,
          eventTier: 5,
          outcome: 'win',
          status: 'verified',
          secondSourceUrl: '   ',
        },
        {
          id: 'rejected',
          personId: 'older',
          opponentId: 'opp-r',
          eventId: 'rejected',
          eventDate: AS_OF,
          eventTier: 5,
          outcome: 'win',
          status: 'rejected',
          secondSourceUrl: 'https://example.com/demo/second',
        },
      ],
    })

    expect(polluted.ranked.map((row) => [row.personId, row.score])).toEqual(
      base.ranked.map((row) => [row.personId, row.score]),
    )
  })

  it('shares a rank when published scores tie and leaves the next rank open', () => {
    const output = scoreCategory({
      config: recentOnly,
      asOf: AS_OF,
      people: people('a', 'b', 'c'),
      results: [
        verified({
          id: 'a',
          personId: 'a',
          opponentId: 'xa',
          eventId: 'ea',
          eventDate: AS_OF,
          eventTier: 5,
          outcome: 'win',
        }),
        verified({
          id: 'b',
          personId: 'b',
          opponentId: 'xb',
          eventId: 'eb',
          eventDate: AS_OF,
          eventTier: 5,
          outcome: 'win',
        }),
        verified({
          id: 'c',
          personId: 'c',
          opponentId: 'xc',
          eventId: 'ec',
          eventDate: '2026-04-24',
          eventTier: 5,
          outcome: 'win',
        }),
      ],
    })

    expect(output.ranked.map((row) => [row.personId, row.rank])).toEqual([
      ['a', 1],
      ['b', 1],
      ['c', 3],
    ])
  })

  it('puts short records on the provisional list and keeps retired people off every list', () => {
    const output = scoreCategory({
      config: config([{ key: 'recent', label: 'Recent results', block: 'recent_results', weight: 100 }], {
        minActivity: 2,
      }),
      asOf: AS_OF,
      people: [
        { id: 'regular', status: 'active' },
        { id: 'thin', status: 'active' },
        { id: 'stopped', status: 'retired' },
        { id: 'paused', status: 'inactive' },
      ],
      results: [
        verified({
          id: 'r1',
          personId: 'regular',
          opponentId: 'o1',
          eventId: 'r1',
          eventDate: '2026-08-01',
          eventTier: 4,
          outcome: 'win',
        }),
        verified({
          id: 'r2',
          personId: 'regular',
          opponentId: 'o2',
          eventId: 'r2',
          eventDate: '2026-09-01',
          eventTier: 4,
          outcome: 'win',
        }),
        verified({
          id: 't1',
          personId: 'thin',
          opponentId: 'o3',
          eventId: 't1',
          eventDate: '2026-09-15',
          eventTier: 4,
          outcome: 'win',
        }),
        verified({
          id: 's1',
          personId: 'stopped',
          opponentId: 'o4',
          eventId: 's1',
          eventDate: '2026-09-20',
          eventTier: 5,
          outcome: 'win',
        }),
        verified({
          id: 'p1',
          personId: 'paused',
          opponentId: 'o5',
          eventId: 'p1',
          eventDate: '2026-09-20',
          eventTier: 5,
          outcome: 'win',
        }),
        verified({
          id: 'p2',
          personId: 'paused',
          opponentId: 'o6',
          eventId: 'p2',
          eventDate: '2026-10-01',
          eventTier: 5,
          outcome: 'win',
        }),
      ],
    })

    expect(output.ranked.map((row) => row.personId)).toEqual(['regular'])
    expect(output.provisional.map((row) => row.personId)).toEqual(['thin'])
    expect(output.provisional[0].rank).toBeNull()
    expect(output.inactive.map((row) => row.personId)).toEqual(['paused'])
    expect([...output.ranked, ...output.provisional, ...output.inactive].some((row) => row.personId === 'stopped')).toBe(
      false,
    )
  })

  it('rescales when an input is missing instead of treating it as zero', () => {
    const results = [
      verified({
        id: 'a',
        personId: 'a',
        opponentId: 'xa',
        eventId: 'ea',
        eventDate: AS_OF,
        eventTier: 5,
        outcome: 'win',
      }),
      verified({
        id: 'b',
        personId: 'b',
        opponentId: 'xb',
        eventId: 'eb',
        eventDate: '2026-04-24',
        eventTier: 5,
        outcome: 'win',
      }),
    ]
    const withGap = scoreCategory({
      config: config([
        { key: 'recent', label: 'Recent results', block: 'recent_results', weight: 50 },
        { key: 'official', label: 'Official ranking', block: 'official_ranking', weight: 50 },
      ]),
      asOf: AS_OF,
      people: people('a', 'b'),
      results,
    })
    const without = scoreCategory({
      config: config([{ key: 'recent', label: 'Recent results', block: 'recent_results', weight: 50 }]),
      asOf: AS_OF,
      people: people('a', 'b'),
      results,
    })

    expect(withGap.ranked[0].excludedInputs).toContain('Official ranking')
    expect(withGap.ranked.map((row) => [row.personId, row.score])).toEqual(
      without.ranked.map((row) => [row.personId, row.score]),
    )
  })

  it('weights a field finish by position and ranks the winner first', () => {
    const output = scoreCategory({
      config: recentOnly,
      asOf: AS_OF,
      people: people('p1', 'p2', 'p3'),
      results: [1, 2, 3].map((position) =>
        verified({
          id: `p${position}`,
          personId: `p${position}`,
          eventId: 'race',
          eventDate: AS_OF,
          eventTier: 5,
          position,
        }),
      ),
    })

    expect(output.ranked.map((row) => row.personId)).toEqual(['p1', 'p2', 'p3'])
  })

  it('is deterministic and reports movement against the previous ranks', () => {
    const input = {
      config: recentOnly,
      asOf: AS_OF,
      people: people('newer', 'older'),
      previousRanks: { newer: 2, older: 1 },
      results: [
        verified({
          id: 'n',
          personId: 'newer',
          opponentId: 'opp-n',
          eventId: 'en',
          eventDate: AS_OF,
          eventTier: 5,
          outcome: 'win',
        }),
        verified({
          id: 'o',
          personId: 'older',
          opponentId: 'opp-o',
          eventId: 'eo',
          eventDate: '2026-04-24',
          eventTier: 5,
          outcome: 'win',
        }),
      ],
    }
    const first = scoreCategory(input)
    const second = scoreCategory(input)
    expect(first).toEqual(second)
    expect(first.ranked[0]).toMatchObject({ personId: 'newer', movement: 1, movementLabel: 'up' })
    expect(first.ranked[1]).toMatchObject({ personId: 'older', movement: -1, movementLabel: 'down' })
    expect(first.ranked[0].rankLow).toBeLessThanOrEqual(first.ranked[0].rank ?? 0)
    expect(first.ranked[0].rankHigh).toBeGreaterThanOrEqual(first.ranked[0].rank ?? 0)
  })

  it('keeps Elo when rank bands are skipped', () => {
    const input = {
      config: recentOnly,
      asOf: AS_OF,
      people: people('newer', 'older'),
      results: [
        verified({
          id: 'n',
          personId: 'newer',
          opponentId: 'older',
          eventId: 'en',
          eventDate: '2026-10-01',
          eventTier: 5,
          outcome: 'win',
        }),
      ],
    }
    const full = scoreCategory(input)
    const fast = scoreCategory(input, { rankBands: false })
    expect(fast.ranked.map((row) => [row.personId, row.elo, row.score])).toEqual(
      full.ranked.map((row) => [row.personId, row.elo, row.score]),
    )
    expect(fast.ranked.every((row) => row.rankLow == null && row.rankHigh == null)).toBe(true)
    expect(full.ranked[0].rankLow).not.toBeNull()
  })
})

describe('scoring config and fingerprint', () => {
  it('rejects a config without inputs', () => {
    expect(() => parseScoringConfig({ status: 'draft', version: 'x' })).toThrow(/at least one input/)
  })

  it('parses a draft config and fingerprints it independently of key order', () => {
    const parsed = parseScoringConfig({
      version: '0.1.0-draft',
      status: 'draft',
      windowMonths: 12,
      decayHalfLifeMonths: 6,
      minActivity: 3,
      minRecentActivity: 1,
      recentActivityMonths: 6,
      inactiveMonths: 12,
      minCoverage: 0.4,
      elo: { initial: 1500, kFactor: 24, scale: 400 },
      inputs: [{ key: 'recent', label: 'Recent results', block: 'recent_results', weight: 35 }],
      eventTiers: [{ tier: 5, label: 'Major' }],
      notes: ['Draft.'],
    })
    expect(parsed.status).toBe('draft')
    expect(fingerprint({ b: 1, a: { d: 2, c: 3 } })).toBe(fingerprint({ a: { c: 3, d: 2 }, b: 1 }))
  })
})

function baseRankedResults(): EngineResult[] {
  return [
    verified({
      id: 'n',
      personId: 'newer',
      opponentId: 'opp-n',
      eventId: 'en',
      eventDate: AS_OF,
      eventTier: 5,
      outcome: 'win',
    }),
    verified({
      id: 'o',
      personId: 'older',
      opponentId: 'opp-o',
      eventId: 'eo',
      eventDate: '2026-04-24',
      eventTier: 5,
      outcome: 'win',
    }),
  ]
}
