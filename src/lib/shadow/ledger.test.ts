import { describe, expect, it } from 'vitest'

import type { LiveTrack } from '../live/types'
import {
  emptyLedger,
  evaluateGate,
  GATE_MIN_SAMPLE,
  lockShadowForecasts,
  recordSignOff,
  refreshLeaderboard,
  scoreShadowForecasts,
  windowScores,
  type ChallengerForecastFn,
  type ShadowScore,
} from './ledger'

const NOW = '2026-12-01T05:00:00.000Z'

function fixture(id: string, startsAt: string, status: 'scheduled' | 'completed' | 'void' = 'scheduled') {
  return {
    id,
    sport: 'cricket' as const,
    name: id,
    eventName: 'Series',
    startsAt,
    status,
    entrants: [
      { personId: 'Australia', side: 'a' as const },
      { personId: 'England', side: 'b' as const },
    ],
    cricketFormat: 'odi' as const,
    eventTier: 4,
    homeId: null,
    sourceUrl: 'https://example.org',
    checkedOn: '2026-11-01',
    credit: 'test',
    enteredBy: 'admin' as const,
    venue: null,
    city: null,
    externalId: null,
    resultId: null,
    lockMissed: false,
  }
}

function prediction(fixtureId: string, a = 0.6) {
  return {
    id: 'pred-' + fixtureId,
    fixtureId,
    sport: 'cricket' as const,
    modelId: 'cricket-0.2.0-draft',
    modelVersion: '0.2.0-draft',
    locked: true as const,
    lockedAt: '2026-11-30T05:00:00.000Z',
    startsAt: '',
    probabilities: [
      { id: 'Australia', probability: a },
      { id: 'England', probability: 1 - a },
    ],
    predictedScore: null,
    ratingsUsed: [],
    replay: false as const,
  }
}

function track(fixtures: ReturnType<typeof fixture>[], predictions: ReturnType<typeof prediction>[]): LiveTrack {
  return {
    schema: 'live-track/1',
    publication: 'private',
    publicSite: false,
    noindex: true,
    ownerApproved: false,
    approvedAt: null,
    approvalNote: null,
    updatedAt: NOW,
    fixtures,
    predictions,
    evaluations: [],
    models: [],
    scoreboard: [],
  } as unknown as LiveTrack
}

const challenger: ChallengerForecastFn = ({ prediction }) => ({
  probabilities: prediction.probabilities.map((outcome) => ({ id: outcome.id, probability: outcome.id === 'Australia' ? 0.7 : 0.3 })),
  trainedBefore: '2026-12-05',
  trainN: 100,
  homeUsed: false,
})

const day = (startsAt: string) => startsAt.slice(0, 10)

describe('shadow locks', () => {
  it('locks a shadow beside the champion lock before the start and marks it unofficial', () => {
    const ledger = emptyLedger(NOW)
    const t = track([fixture('f1', '2026-12-05T00:00:00.000Z')], [prediction('f1')])
    const before = JSON.stringify(t)
    const result = lockShadowForecasts(ledger, t, NOW, challenger, day)
    expect(result.locked).toEqual(['shadow-f1-logistic-rating-gap'])
    expect(ledger.forecasts[0].official).toBe(false)
    expect(ledger.forecasts[0].championPredictionId).toBe('pred-f1')
    expect(JSON.stringify(t)).toBe(before)
  })

  it('never changes a shadow forecast that is already written', () => {
    const ledger = emptyLedger(NOW)
    const t = track([fixture('f1', '2026-12-05T00:00:00.000Z')], [prediction('f1')])
    lockShadowForecasts(ledger, t, NOW, challenger, day)
    const snapshot = JSON.stringify(ledger.forecasts)
    const other: ChallengerForecastFn = (input) => ({ ...challenger(input), probabilities: [{ id: 'Australia', probability: 0.1 }, { id: 'England', probability: 0.9 }] })
    const again = lockShadowForecasts(ledger, t, '2026-12-02T05:00:00.000Z', other, day)
    expect(again.locked).toEqual([])
    expect(JSON.stringify(ledger.forecasts)).toBe(snapshot)
  })

  it('does not backfill a fixture that has already started', () => {
    const ledger = emptyLedger(NOW)
    const t = track([fixture('old', '2026-11-20T00:00:00.000Z', 'completed')], [prediction('old')])
    const result = lockShadowForecasts(ledger, t, NOW, challenger, day)
    expect(result.locked).toEqual([])
    expect(ledger.forecasts).toEqual([])
    expect(ledger.skipped.map((row) => row.reason)).toEqual(['started-before-shadow'])
  })

  it('waits for the champion lock', () => {
    const ledger = emptyLedger(NOW)
    const t = track([fixture('f2', '2026-12-05T00:00:00.000Z')], [])
    expect(lockShadowForecasts(ledger, t, NOW, challenger, day).locked).toEqual([])
  })
})

function score(index: number, championLoss: number, challengerLoss: number): ShadowScore {
  return {
    fixtureId: 'f' + index,
    sport: 'cricket',
    startsAt: '2026-12-' + String((index % 28) + 1).padStart(2, '0') + 'T00:00:00.000Z',
    scoredAt: NOW,
    actualId: 'Australia',
    resultId: 'r' + index,
    champion: { predictionId: 'p' + index, modelId: 'c', probabilityOfActual: 0.5, logLoss: championLoss, brier: 0.5 },
    challenger: { shadowId: 's' + index, probabilityOfActual: 0.5, logLoss: challengerLoss, brier: 0.45 },
  }
}

describe('shadow scoring', () => {
  it('scores champion and challenger on the same result, once', () => {
    const ledger = emptyLedger(NOW)
    const t = track([fixture('f1', '2026-12-05T00:00:00.000Z')], [prediction('f1', 0.6)])
    lockShadowForecasts(ledger, t, NOW, challenger, day)
    t.evaluations.push({
      id: 'eval-pred-f1',
      predictionId: 'pred-f1',
      fixtureId: 'f1',
      modelId: 'cricket-0.2.0-draft',
      modelVersion: '0.2.0-draft',
      sport: 'cricket',
      evaluatedAt: '2026-12-06T05:00:00.000Z',
      actualId: 'England',
      brier: 0,
      logLoss: 0,
      correct: false,
      probabilityOfActual: 0.4,
      favouriteId: 'Australia',
      favouriteProbability: 0.6,
      bucket: '',
      resultId: 'res-1',
    })
    expect(scoreShadowForecasts(ledger, t, '2026-12-06T05:00:00.000Z')).toEqual(['f1'])
    expect(scoreShadowForecasts(ledger, t, '2026-12-07T05:00:00.000Z')).toEqual([])
    expect(ledger.scores[0].champion.logLoss).toBeCloseTo(-Math.log(0.4), 5)
    expect(ledger.scores[0].challenger.logLoss).toBeCloseTo(-Math.log(0.3), 5)
  })

  it('reports rolling windows and marks incomplete ones', () => {
    const rows = Array.from({ length: 40 }, (_, index) => score(index, 0.6, 0.58))
    const windows = windowScores(rows)
    expect(windows.map((window) => [window.window, window.n, window.complete])).toEqual([
      ['all', 40, true],
      ['last-30', 30, true],
      ['last-90', 40, false],
    ])
    expect(windows[0].logLossGain).toBeCloseTo(0.02, 6)
  })
})

describe('promotion gate', () => {
  it('is not eligible under the minimum sample even with a big gain', () => {
    const rows = Array.from({ length: GATE_MIN_SAMPLE - 1 }, (_, index) => score(index, 0.7, 0.5))
    const gate = evaluateGate('cricket', rows, null)
    expect(gate.status).toBe('insufficient-sample')
    expect(gate.eligible).toBe(false)
  })

  it('is not eligible when the gain is under 0.01', () => {
    const rows = Array.from({ length: 40 }, (_, index) => score(index, 0.6, 0.595))
    expect(evaluateGate('cricket', rows, null).status).toBe('not-eligible')
  })

  it('is eligible at 0.01 over the minimum sample, and still never promotes', () => {
    const rows = Array.from({ length: 40 }, (_, index) => score(index, 0.6, 0.59))
    const gate = evaluateGate('cricket', rows, null)
    expect(gate.status).toBe('eligible-awaiting-sign-off')
    expect(gate.autoPromoted).toBe(false)
    expect(gate.promotion).toBe('manual-only')
  })

  it('refuses an approval while not eligible, records a decline, and logs gate changes', () => {
    const ledger = emptyLedger(NOW)
    const t = track([], [])
    refreshLeaderboard(ledger, t, NOW)
    expect(ledger.decisions.filter((entry) => entry.kind === 'gate-status')).toHaveLength(2)
    refreshLeaderboard(ledger, t, '2026-12-02T05:00:00.000Z')
    expect(ledger.decisions.filter((entry) => entry.kind === 'gate-status')).toHaveLength(2)
    expect(() => recordSignOff(ledger, { sport: 'cricket', decision: 'approve', by: 'Damon S', note: 'ok', at: NOW })).toThrow(/Refusing/)
    recordSignOff(ledger, { sport: 'cricket', decision: 'decline', by: 'Damon S', note: 'Too few results.', at: NOW })
    refreshLeaderboard(ledger, t, NOW)
    expect(ledger.leaderboard[0].gate.signOff?.decision).toBe('decline')
    expect(ledger.decisions.every((entry) => entry.promoted === false)).toBe(true)
  })

  it('records an approval only when eligible, without applying it', () => {
    const ledger = emptyLedger(NOW)
    const t = track([], [])
    ledger.scores.push(...Array.from({ length: 40 }, (_, index) => score(index, 0.6, 0.58)))
    refreshLeaderboard(ledger, t, NOW)
    const entry = recordSignOff(ledger, { sport: 'cricket', decision: 'approve', by: 'Damon S', note: 'Reviewed.', at: NOW })
    expect(entry.promoted).toBe(false)
    expect(entry.note).toContain('Not applied')
    expect(t.models).toEqual([])
  })
})
