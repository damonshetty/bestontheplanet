import { describe, expect, it } from 'vitest'

import { parseScoringConfig } from '../scoring/config'
import type { EngineResult, ScoringConfig } from '../scoring/types'
import { backtestHistory } from './backtest'
import { davidsonProbabilities } from './forecast'
import {
  CHESS_NU_SLOPE_GRID,
  CHESS_WHITE_GRID,
  chessDrawNu,
  contextProbabilities,
  fitChess,
  fitCricket,
  fitCricket031,
  method030,
  method031,
  mixFormatRating,
  nuForDrawProbability,
  testDrawProbability,
  type ContextFitRow,
} from './method030'
import { retuneParameters, withCandidate } from './tune'

function config(overrides: Partial<ScoringConfig> = {}): ScoringConfig {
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
    elo: { initial: 1500, kFactor: 24, scale: 400 },
    eventTiers: [],
    notes: [],
    inputs: [{ key: 'rating', label: 'Rating', block: 'live_rating', weight: 1 }],
    adapter: { kind: 'cricket', formatWeights: { test: 1, odi: 0.75, t20: 0.55 } },
    ...overrides,
  }
}

function verified(partial: Omit<EngineResult, 'status' | 'secondSourceUrl'>): EngineResult {
  return { status: 'verified', secondSourceUrl: 'https://example.com/source', ...partial }
}

function row(partial: Partial<ContextFitRow> & Pick<ContextFitRow, 'actual'>): ContextFitRow {
  return {
    ratingA: 1500,
    ratingB: 1500,
    rdA: 0,
    rdB: 0,
    home: null,
    white: null,
    format: 'odi',
    scale: 400,
    ...partial,
  }
}

describe('method 0.3.0', () => {
  it('keeps a neutral venue at home offset 0 and raises the home side when it keeps winning', () => {
    const neutral = fitCricket([
      row({ actual: 'a' }),
      row({ actual: 'b' }),
      row({ actual: 'a' }),
      row({ actual: 'b' }),
    ])
    expect(neutral.homeElo).toBe(0)
    const home = fitCricket(Array.from({ length: 12 }, () => row({ actual: 'a', home: 'a', format: 'odi' })))
    expect(home.homeElo).toBeGreaterThan(0)
    const level = contextProbabilities({ ...row({ actual: 'a' }), bonusA: 0, bonusB: 0, nu: 0 })
    expect(level.aWin).toBeCloseTo(level.bWin, 12)
    const boosted = contextProbabilities({ ...row({ actual: 'a' }), bonusA: 80, bonusB: 0, nu: 0 })
    expect(boosted.aWin).toBeGreaterThan(boosted.bWin)
  })

  it('gives Tests a draw and leaves limited-overs matches two-way', () => {
    const people = [
      { id: 'Australia', status: 'active' as const },
      { id: 'India', status: 'active' as const },
    ]
    const draw = verified({
      id: 'test-draw',
      personId: 'Australia',
      opponentId: 'India',
      eventId: 'test-draw',
      eventDate: '2024-06-01',
      eventTier: 4,
      outcome: 'draw',
      cricketFormat: 'test',
    })
    const odi = verified({
      id: 'odi',
      personId: 'India',
      opponentId: 'Australia',
      eventId: 'odi',
      eventDate: '2024-07-01',
      eventTier: 4,
      outcome: 'win',
      cricketFormat: 'odi',
    })
    const context = new Map([
      ['test-draw', { homeId: null }],
      ['odi', { homeId: 'India' }],
    ])
    const study = method030(config(), 'cricket')
    const scored = backtestHistory({ config: study, people, results: [draw, odi], matchContext: context })
    const test = scored.events.find((event) => event.sourceEventId === 'test-draw')
    const limited = scored.events.find((event) => event.sourceEventId === 'odi')
    expect(test?.forecast.outcomes.map((outcome) => outcome.id)).toContain('draw')
    expect(test?.probabilities[test.forecast.outcomes.findIndex((outcome) => outcome.id === 'draw')]).toBeGreaterThan(0)
    expect(limited?.forecast.outcomes.map((outcome) => outcome.id)).toEqual(['Australia', 'India'])
    const published = backtestHistory({ config: config(), people, results: [draw, odi] })
    expect(published.counted).toBe(1)
    expect(published.events[0]?.sourceEventId).toBe('odi')
    expect(published.skipped).toBe(1)
  })

  it('does not let a later home sweep change an earlier forecast', () => {
    const people = [
      { id: 'Away', status: 'active' as const },
      { id: 'Home', status: 'active' as const },
    ]
    const probe = verified({
      id: 'probe',
      personId: 'Home',
      opponentId: 'Away',
      eventId: 'probe',
      eventDate: '2024-02-01',
      eventTier: 3,
      outcome: 'win',
      cricketFormat: 'odi',
    })
    const later = Array.from({ length: 8 }, (_, index) =>
      verified({
        id: `later-${index}`,
        personId: 'Home',
        opponentId: 'Away',
        eventId: `later-${index}`,
        eventDate: `2024-04-${String(index + 1).padStart(2, '0')}`,
        eventTier: 3,
        outcome: 'win',
        cricketFormat: 'odi',
      }),
    )
    const context = new Map(
      [probe, ...later].map((result) => [result.eventId, { homeId: 'Home' as string | null }]),
    )
    const study = method030(config(), 'cricket')
    const early = backtestHistory({ config: study, people, results: [probe], matchContext: context })
    const full = backtestHistory({ config: study, people, results: [probe, ...later], matchContext: context })
    expect(full.events[0]?.probabilities).toEqual(early.events[0]?.probabilities)
    expect(full.contextFit?.homeElo).toBeGreaterThan(0)
  })

  it('leans on the format that produced the results', () => {
    const people = [
      { id: 'A', status: 'active' as const },
      { id: 'B', status: 'active' as const },
    ]
    const series: EngineResult[] = []
    for (let index = 0; index < 8; index += 1) {
      series.push(
        verified({
          id: `odi-${index}`,
          personId: 'A',
          opponentId: 'B',
          eventId: `odi-${index}`,
          eventDate: `2024-01-${String(index + 1).padStart(2, '0')}`,
          eventTier: 3,
          outcome: 'win',
          cricketFormat: 'odi',
        }),
      )
      series.push(
        verified({
          id: `t20-${index}`,
          personId: 'B',
          opponentId: 'A',
          eventId: `t20-${index}`,
          eventDate: `2024-03-${String(index + 1).padStart(2, '0')}`,
          eventTier: 3,
          outcome: 'win',
          cricketFormat: 't20',
        }),
      )
    }
    series.push(
      verified({
        id: 'probe',
        personId: 'A',
        opponentId: 'B',
        eventId: 'probe',
        eventDate: '2024-05-01',
        eventTier: 3,
        outcome: 'win',
        cricketFormat: 'odi',
      }),
    )
    const context = new Map(series.map((result) => [result.eventId, { homeId: null }]))
    const study = method030(config(), 'cricket')
    const next = backtestHistory({ config: study, people, results: series, matchContext: context })
    const current = backtestHistory({ config: config(), people, results: series })
    const probability = (events: typeof next.events) => {
      const event = events.find((candidate) => candidate.sourceEventId === 'probe')
      if (!event) throw new Error('missing probe')
      const a = event.probabilities[event.forecast.outcomes.findIndex((outcome) => outcome.id === 'A')]
      const b = event.probabilities[event.forecast.outcomes.findIndex((outcome) => outcome.id === 'B')]
      return a / b
    }
    expect(probability(next.events)).toBeGreaterThan(probability(current.events))
  })

  it('fits a White offset on the White side and lets draws rise with rating', () => {
    expect(chessDrawNu(0.4, 0.5, 2700)).toBeGreaterThan(chessDrawNu(0.4, 0.5, 1500))
    const white = fitChess(Array.from({ length: 12 }, () => row({ actual: 'b', white: 'b', format: null })))
    expect(white.whiteElo).toBeGreaterThan(0)
    const moved = contextProbabilities({ ...row({ actual: 'b' }), bonusA: 0, bonusB: white.whiteElo, nu: 0.55 })
    expect(moved.bWin).toBeGreaterThan(moved.aWin)
    const low = Array.from({ length: 16 }, (_, index) =>
      row({ actual: index % 2 === 0 ? 'a' : 'b', white: 'a', format: null, ratingA: 1500, ratingB: 1500 }),
    )
    const high = Array.from({ length: 16 }, () =>
      row({ actual: 'draw', white: 'a', format: null, ratingA: 2700, ratingB: 2700 }),
    )
    const curve = fitChess([...low, ...high])
    expect(curve.nuSlope).toBeGreaterThan(0)
    expect(chessDrawNu(curve.nu0, curve.nuSlope, 2700)).toBeGreaterThan(chessDrawNu(curve.nu0, curve.nuSlope, 1500))
  })

  it('shrinks a cold format toward the pooled rating and keeps 0.3 flags through a retune candidate', () => {
    expect(mixFormatRating(1600, 0, 1400, 6)).toBeCloseTo(1600, 8)
    expect(mixFormatRating(1500, 600, 1700, 6)).toBeGreaterThan(1690)
    const study = method030(config(), 'cricket')
    const candidate = withCandidate(study, { kFactor: 32, decayHalfLifeMonths: 4, recentWeightFactor: 1.25 })
    expect(candidate.version).toBe('0.3.0-draft')
    expect(candidate.forecast?.cricketContext).toBe(true)
    expect(candidate.forecast?.separateFormatRatings).toBe(true)
    expect(candidate.forecast?.formatPriorGames).toBe(6)
    expect(candidate.forecast?.recentWeightFactor).toBe(1.25)
    expect(candidate.elo.kFactor).toBe(32)
    const parsed = parseScoringConfig({
      ...candidate,
      notes: [],
      eventTiers: [],
    })
    expect(parsed.forecast?.chessContext).toBe(false)
    expect(parsed.forecast?.cricketContext).toBe(true)
  })

  it('retunes a 0.3.0 cricket config when every match has a home context', () => {
    const people = [
      { id: 'Away', status: 'active' as const },
      { id: 'Home', status: 'active' as const },
    ]
    const results = ['2024-01-01', '2024-02-01', '2024-03-01', '2024-04-01', '2024-05-01', '2024-06-01'].map(
      (date, index) =>
        verified({
          id: date,
          personId: index % 2 === 0 ? 'Home' : 'Away',
          opponentId: index % 2 === 0 ? 'Away' : 'Home',
          eventId: date,
          eventDate: date,
          eventTier: 3,
          outcome: 'win',
          cricketFormat: index === 5 ? 'test' : 'odi',
        }),
    )
    const context = new Map(results.map((result) => [result.eventId, { homeId: 'Home' }]))
    const tuned = retuneParameters({
      config: method030(config(), 'cricket'),
      people,
      results,
      grid: { kFactor: [24], decayHalfLifeMonths: [6], recentWeightFactor: [1] },
      matchContext: context,
    })
    expect(tuned.current.heldOut.counted).toBeGreaterThan(0)
    expect(tuned.contextFit?.current?.mode).toBe('frozen')
    expect(tuned.contextFit?.current?.matchesUsed).toBeLessThan(results.length)
  })

  it('widens the chess search past the October 2026 edges', () => {
    expect(Math.max(...CHESS_WHITE_GRID)).toBeGreaterThan(80)
    expect(Math.max(...CHESS_NU_SLOPE_GRID)).toBeGreaterThan(1.5)
  })

  it('turns a target draw probability into the Davidson ν that hits it', () => {
    const nu = nuForDrawProbability(1620, 1480, 400, 0.3)
    expect(davidsonProbabilities(1620, 1480, nu, 400).draw).toBeCloseTo(0.3, 8)
  })

  it('fits a separate home offset per format and a higher flat draw probability when Tests are drawn', () => {
    const fit = fitCricket031(
      [
        ...Array.from({ length: 8 }, () => row({ actual: 'a', home: 'a', format: 't20' })),
        ...Array.from({ length: 8 }, () => row({ actual: 'draw', format: 'test', year: 2024, venueRate: 0.2 })),
      ],
      'level',
    )
    expect(fit.home.t20).toBeGreaterThan(0)
    expect(fit.home.test).toBe(0)
    expect(fit.home.odi).toBe(0)
    expect(fit.p0).toBeGreaterThanOrEqual(0.3)
    expect(fit.gapSlope).toBe(0)
    expect(fit.eraSlope).toBe(0)
    expect(fit.venueWeight).toBe(0)
  })

  it('puts more Test draw probability on a close rating than on a mismatch', () => {
    const close = Array.from({ length: 12 }, () =>
      row({ actual: 'draw', format: 'test', ratingA: 1500, ratingB: 1500, year: 2024, venueRate: 0.2 }),
    )
    const mismatch = Array.from({ length: 12 }, () =>
      row({ actual: 'a', format: 'test', ratingA: 1900, ratingB: 1500, year: 2024, venueRate: 0.2 }),
    )
    const fit = fitCricket031([...close, ...mismatch], 'gap')
    expect(fit.gapSlope).toBeGreaterThan(0)
    const shared = { p0: fit.p0, gapSlope: fit.gapSlope, eraSlope: 0, venueWeight: 0, scale: 400, year: 2024, venueRate: 0.2 }
    const closeP = testDrawProbability({ ...shared, ratingA: 1500, ratingB: 1500 })
    const farP = testDrawProbability({ ...shared, ratingA: 1900, ratingB: 1500 })
    expect(closeP).toBeGreaterThan(farP)
  })

  it('keeps 0.3.1 flags through a parsed retune candidate and does not let a later sweep change an earlier Test', () => {
    const study = method031(config(), 'gap')
    const parsed = parseScoringConfig({ ...study, notes: [], eventTiers: [] })
    expect(parsed.version).toBe('0.3.1-gap-draft')
    expect(parsed.forecast?.cricketStudy).toBe('gap')
    expect(parsed.forecast?.cricketContext).toBe(true)
    const people = [
      { id: 'Away', status: 'active' as const },
      { id: 'Home', status: 'active' as const },
    ]
    const probe = verified({
      id: 'probe',
      personId: 'Home',
      opponentId: 'Away',
      eventId: 'probe',
      eventDate: '2024-02-01',
      eventTier: 3,
      outcome: 'draw',
      cricketFormat: 'test',
    })
    const later = Array.from({ length: 6 }, (_, index) =>
      verified({
        id: `later-${index}`,
        personId: 'Home',
        opponentId: 'Away',
        eventId: `later-${index}`,
        eventDate: `2024-04-${String(index + 1).padStart(2, '0')}`,
        eventTier: 3,
        outcome: 'win',
        cricketFormat: 't20',
      }),
    )
    const matchContext = new Map(
      [probe, ...later].map((result) => [result.eventId, { homeId: 'Home', venue: result.cricketFormat === 'test' ? 'Lords' : 'The Oval' }]),
    )
    const early = backtestHistory({ config: study, people, results: [probe], matchContext })
    const full = backtestHistory({ config: study, people, results: [probe, ...later], matchContext })
    expect(full.events[0]?.probabilities).toEqual(early.events[0]?.probabilities)
    expect(full.contextFit?.homeByFormat?.t20).toBeGreaterThan(0)
    expect(full.events[0]?.forecast.outcomes.map((outcome) => outcome.id)).toContain('draw')
  })
})
