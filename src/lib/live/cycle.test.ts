import { describe, expect, it } from 'vitest'

import type { BacktestRecord } from '../backtests/types'
import type { AggregateMetrics } from '../predictions/metrics'
import { nextVersionLabel, type TuneResult } from '../predictions/tune'
import { methods } from '../../seed/methods'
import { adminFixturesToLive, type AdminFixtureFile } from './admin'
import { applyChessPromotion, runLiveCycle } from './cycle'
import { method030 } from '../predictions/method030'
import { mergeResultRecords } from './discover'
import { fixturesFromRound, tourIsClassical } from './lichess'
import { approveTrack, emptyTrack } from './store'
import type { LiveFixture } from './types'

const NOW = '2026-10-25T12:00:00.000Z'
const START = '2026-10-27T00:00:00.000Z'

function tune(gain: number, improved: boolean): TuneResult {
  const row = (logLoss: number): AggregateMetrics => ({
    counted: 10,
    accuracy: 0.5,
    brier: 0.4,
    logLoss,
    calibration: [],
  })
  return {
    current: {
      candidate: { kFactor: 24, decayHalfLifeMonths: 6, recentWeightFactor: 1 },
      train: row(0.5),
      heldOut: row(0.7),
    },
    best: {
      candidate: { kFactor: 32, decayHalfLifeMonths: 4, recentWeightFactor: 1.25 },
      train: row(0.4),
      heldOut: row(0.7 - gain),
    },
    improved,
    trainDates: ['2026-01-01', '2026-01-02'],
    heldOutDates: ['2026-02-01', '2026-02-02'],
  }
}

function cricketFixture(overrides: Partial<LiveFixture> = {}): LiveFixture {
  return {
    id: 'nz-ind-t20-2026-10-27',
    sport: 'cricket',
    name: 'New Zealand vs India, T20I',
    eventName: 'India tour of New Zealand',
    startsAt: START,
    status: 'scheduled',
    entrants: [
      { personId: 'New Zealand', side: 'a' },
      { personId: 'India', side: 'b' },
    ],
    cricketFormat: 't20',
    eventTier: 4,
    homeId: 'New Zealand',
    sourceUrl: 'https://en.wikipedia.org/wiki/International_cricket_in_2026%E2%80%9327',
    checkedOn: '2026-10-25',
    credit: 'Wikipedia, CC BY-SA 4.0.',
    enteredBy: 'admin',
    venue: 'Wellington Regional Stadium',
    city: 'Wellington',
    externalId: null,
    resultId: null,
    lockMissed: false,
    ...overrides,
  }
}

function chessFixture(): LiveFixture {
  return {
    id: 'chess-future',
    sport: 'chess',
    name: 'White vs Black',
    eventName: 'Example Masters',
    startsAt: START,
    status: 'scheduled',
    entrants: [
      { personId: 'White', side: 'a' },
      { personId: 'Black', side: 'b' },
    ],
    timeControl: 'classical',
    eventTier: 4,
    homeId: null,
    sourceUrl: 'https://lichess.org/broadcast/example/round/future',
    checkedOn: '2026-10-25',
    credit: 'Lichess, CC0.',
    enteredBy: 'lichess',
    venue: null,
    city: null,
    externalId: 'future',
    resultId: null,
    lockMissed: false,
  }
}

function chessGame(index: number): BacktestRecord {
  const day = String(index + 1).padStart(2, '0')
  return {
    id: `lichess-g${index}`,
    matchId: `g${index}`,
    eventDate: `2026-09-${day}`,
    eventName: 'Example Masters',
    eventTier: 4,
    personId: 'White',
    opponentId: 'Black',
    outcome: 'win',
    scoreable: true,
    resultLabel: '1-0',
    timeControl: 'classical',
    homeId: null,
    whiteElo: 2700,
    blackElo: 2700,
    sourceUrl: `https://lichess.org/broadcast/example/round/g${index}`,
    checkedOn: '2026-10-25',
    credit: 'Lichess, CC0.',
    secondSourceUrl: null,
    venue: null,
  }
}

function played(winner: string): BacktestRecord {
  return {
    id: 'cricsheet-999',
    matchId: '999',
    eventDate: '2026-10-27',
    eventName: 'India tour of New Zealand',
    eventTier: 4,
    personId: winner,
    opponentId: winner === 'India' ? 'New Zealand' : 'India',
    outcome: 'win',
    scoreable: true,
    resultLabel: 'winner',
    cricketFormat: 't20',
    homeId: 'New Zealand',
    sourceUrl: 'https://cricsheet.org/downloads/t20s_male_json.zip#999',
    checkedOn: '2026-10-28',
    credit: 'Cricsheet',
    secondSourceUrl: null,
    venue: 'Wellington Regional Stadium',
  }
}

describe('live prediction cycle', () => {
  it('locks a prediction before the start and leaves it unchanged on the next run', () => {
    const first = runLiveCycle({
      track: emptyTrack(NOW),
      now: NOW,
      cricketResults: [],
      chessResults: [],
      incomingFixtures: [cricketFixture()],
      cricketConfig: methods.cricket,
      chessConfig: methods.chess,
      retune: () => tune(0, false),
    })
    expect(first.report.locked).toHaveLength(1)
    expect(first.report.locked[0]?.outcomes.map((outcome) => outcome.id)).toEqual(['New Zealand', 'India'])
    const total = first.report.locked[0]?.outcomes.reduce((sum, outcome) => sum + outcome.probability, 0) ?? 0
    expect(total).toBeCloseTo(1, 5)
    expect(first.track.predictions[0]?.locked).toBe(true)
    expect(first.track.predictions[0]?.replay).toBe(false)
    expect(Date.parse(first.track.predictions[0]?.lockedAt ?? '')).toBeLessThan(Date.parse(START))
    expect(first.track.publicSite).toBe(false)
    expect(first.track.ownerApproved).toBe(false)

    const second = runLiveCycle({
      track: first.track,
      now: '2026-10-26T08:00:00.000Z',
      cricketResults: [],
      chessResults: [],
      incomingFixtures: [cricketFixture()],
      cricketConfig: methods.cricket,
      chessConfig: methods.chess,
      retune: () => tune(0, false),
    })
    expect(second.report.locked).toHaveLength(0)
    expect(second.track.predictions).toEqual(first.track.predictions)
  })

  it('does not backfill a prediction after the start', () => {
    const run = runLiveCycle({
      track: emptyTrack('2026-10-27T01:00:00.000Z'),
      now: '2026-10-27T01:00:00.000Z',
      cricketResults: [],
      chessResults: [],
      incomingFixtures: [cricketFixture()],
      cricketConfig: methods.cricket,
      chessConfig: methods.chess,
      retune: false,
    })
    expect(run.track.predictions).toHaveLength(0)
    expect(run.track.fixtures[0]?.lockMissed).toBe(true)
    expect(run.report.missed).toEqual(['nz-ind-t20-2026-10-27'])
  })

  it('evaluates a settled fixture once and keeps the scoreboard by model version', () => {
    const locked = runLiveCycle({
      track: emptyTrack(NOW),
      now: NOW,
      cricketResults: [],
      chessResults: [],
      incomingFixtures: [cricketFixture()],
      cricketConfig: methods.cricket,
      chessConfig: methods.chess,
      retune: false,
    })
    const settled = runLiveCycle({
      track: locked.track,
      now: '2026-10-28T06:00:00.000Z',
      cricketResults: [played('India')],
      chessResults: [],
      incomingFixtures: [],
      cricketConfig: methods.cricket,
      chessConfig: methods.chess,
      retune: false,
    })
    expect(settled.report.evaluated).toHaveLength(1)
    expect(settled.track.predictions[0]?.probabilities).toEqual(locked.track.predictions[0]?.probabilities)
    const evaluation = settled.track.evaluations[0]
    expect(evaluation?.actualId).toBe('India')
    expect(evaluation?.modelVersion).toBe('0.2.0-draft')
    const again = runLiveCycle({
      track: settled.track,
      now: '2026-10-28T07:00:00.000Z',
      cricketResults: [played('India')],
      chessResults: [],
      incomingFixtures: [],
      cricketConfig: methods.cricket,
      chessConfig: methods.chess,
      retune: false,
    })
    expect(again.track.evaluations).toHaveLength(1)
    expect(again.track.evaluations[0]).toEqual(settled.track.evaluations[0])
    const line = again.track.scoreboard.find((row) => row.sport === 'cricket' && row.role === 'champion')
    expect(line?.n).toBe(1)
    expect(line?.logLoss).toBeCloseTo(evaluation?.logLoss ?? -1, 5)
  })

  it('promotes only when the held-out gain clears 0.01 and does not edit the locked row', () => {
    const base = {
      track: emptyTrack(NOW),
      now: NOW,
      cricketResults: [],
      chessResults: [],
      incomingFixtures: [cricketFixture()],
      cricketConfig: methods.cricket,
      chessConfig: methods.chess,
    }
    const small = runLiveCycle({ ...base, retune: () => tune(0.005, true) })
    expect(small.report.retune.find((row) => row.sport === 'cricket')?.promoted).toBe(false)
    expect(small.track.models.filter((model) => model.sport === 'cricket')).toHaveLength(1)
    const published = {
      counted: 601,
      accuracy: 0.5906821963394343,
      brier: 0.46534665269687264,
      logLoss: 0.6573604444502362,
      gain: 0.0057,
      candidate: { kFactor: 24, decayHalfLifeMonths: 6, recentWeightFactor: 1 },
      comparedWith: { kFactor: 24, decayHalfLifeMonths: 6, recentWeightFactor: 1 },
    }
    const seeded = small.track.models.find((model) => model.id === 'cricket-0.2.0-draft')
    if (!seeded) throw new Error('expected the cricket champion')
    seeded.heldOut = published
    const kept = runLiveCycle({ ...base, track: small.track, retune: () => tune(0.005, true) })
    expect(kept.report.retune.find((row) => row.sport === 'cricket')?.promoted).toBe(false)
    expect(kept.track.models.find((model) => model.id === 'cricket-0.2.0-draft')?.heldOut).toEqual(published)
    const promotedHeldOut = runLiveCycle({ ...base, track: structuredClone(small.track), retune: () => tune(0.02, true) })
    expect(promotedHeldOut.track.models.find((model) => model.id === 'cricket-0.2.0-draft')?.heldOut).toEqual(published)
    expect(promotedHeldOut.track.models.find((model) => model.sport === 'cricket' && model.role === 'champion')?.heldOut?.logLoss).toBeCloseTo(0.68, 12)
    const locked = small.track.predictions[0]

    const promoted = runLiveCycle({ ...base, retune: () => tune(0.02, true) })
    expect(promoted.report.retune.find((row) => row.sport === 'cricket')).toMatchObject({
      promoted: true,
      versionLabel: '0.2.1-draft',
    })
    const retired = promoted.track.models.find((model) => model.id === 'cricket-0.2.0-draft')
    const champion = promoted.track.models.find((model) => model.sport === 'cricket' && model.role === 'champion')
    expect(retired?.role).toBe('retired')
    expect(champion?.versionLabel).toBe('0.2.1-draft')
    expect(champion?.parameters.elo.kFactor).toBe(32)
    expect(retired?.parameters.elo.kFactor).toBe(24)
    const original = promoted.track.predictions.find((prediction) => prediction.modelId === 'cricket-0.2.0-draft')
    const challenger = promoted.track.predictions.find((prediction) => prediction.modelId === 'cricket-0.2.1-draft')
    expect(original?.probabilities).toEqual(locked?.probabilities)
    expect(challenger).toBeUndefined()
    expect(promoted.track.predictions).toHaveLength(1)
    expect(nextVersionLabel('0.2.0-draft')).toBe('0.2.1-draft')
  })

  it('installs chess 0.3.0 without editing a locked row or the cricket champion', () => {
    const seeded = runLiveCycle({
      track: emptyTrack(NOW),
      now: NOW,
      cricketResults: [],
      chessResults: [],
      incomingFixtures: [cricketFixture()],
      cricketConfig: methods.cricket,
      chessConfig: methods.chess,
      retune: false,
    })
    const locked = seeded.track.predictions[0]
    const games = Array.from({ length: 12 }, (_, index) => chessGame(index))
    const promoted = applyChessPromotion(seeded.track, {
      now: NOW,
      parameters: method030(methods.chess, 'chess'),
      versionLabel: '0.3.0-draft',
      heldOut: {
        counted: 611,
        accuracy: null,
        brier: null,
        logLoss: null,
        gain: 0.37,
        candidate: { kFactor: 24, decayHalfLifeMonths: 6, recentWeightFactor: 1 },
        comparedWith: { kFactor: 24, decayHalfLifeMonths: 6, recentWeightFactor: 1 },
      },
      notes: 'Test promotion.',
    })
    expect(promoted.predictions).toEqual(seeded.track.predictions)
    expect(promoted.models.find((model) => model.sport === 'cricket' && model.role === 'champion')?.versionLabel).toBe('0.2.0-draft')
    expect(promoted.models.find((model) => model.id === 'chess-0.2.0-draft')?.role).toBe('retired')
    expect(promoted.models.find((model) => model.sport === 'chess' && model.role === 'champion')?.versionLabel).toBe('0.3.0-draft')
    expect(promoted.publicSite).toBe(false)
    const plain = runLiveCycle({
      track: seeded.track,
      now: NOW,
      cricketResults: [],
      chessResults: games,
      incomingFixtures: [chessFixture()],
      cricketConfig: methods.cricket,
      chessConfig: methods.chess,
      retune: false,
    })
    const next = runLiveCycle({
      track: promoted,
      now: NOW,
      cricketResults: [],
      chessResults: games,
      incomingFixtures: [chessFixture()],
      cricketConfig: methods.cricket,
      chessConfig: methods.chess,
      retune: false,
    })
    const cricketRow = next.track.predictions.find((prediction) => prediction.modelId === 'cricket-0.2.0-draft')
    expect(cricketRow?.probabilities).toEqual(locked?.probabilities)
    const previous = plain.track.predictions.find((prediction) => prediction.modelId === 'chess-0.2.0-draft')
    const current = next.track.predictions.find((prediction) => prediction.modelId === 'chess-0.3.0-draft')
    const whiteBefore = previous?.probabilities.find((outcome) => outcome.id === 'White')?.probability ?? 1
    const whiteAfter = current?.probabilities.find((outcome) => outcome.id === 'White')?.probability ?? 0
    expect(current?.probabilities.map((outcome) => outcome.id)).toContain('draw')
    expect(whiteAfter).toBeGreaterThan(whiteBefore)
    expect(next.track.predictions.find((prediction) => prediction.id === locked?.id)?.probabilities).toEqual(locked?.probabilities)
  })

  it('refuses to move a locked fixture and keeps approval off the public site', () => {
    const locked = runLiveCycle({
      track: emptyTrack(NOW),
      now: NOW,
      cricketResults: [],
      chessResults: [],
      incomingFixtures: [cricketFixture()],
      cricketConfig: methods.cricket,
      chessConfig: methods.chess,
      retune: false,
    })
    const moved = runLiveCycle({
      track: locked.track,
      now: NOW,
      cricketResults: [],
      chessResults: [],
      incomingFixtures: [cricketFixture({ startsAt: '2026-10-28T00:00:00.000Z' })],
      cricketConfig: methods.cricket,
      chessConfig: methods.chess,
      retune: false,
    })
    expect(moved.report.fixtureConflicts).toEqual(['nz-ind-t20-2026-10-27'])
    expect(moved.track.fixtures[0]?.startsAt).toBe(START)
    const approved = approveTrack(moved.track, { at: NOW, note: 'Owner checked the private track.' })
    expect(approved.ownerApproved).toBe(true)
    expect(approved.publicSite).toBe(false)
    expect(approved.noindex).toBe(true)
    expect(approveTrack(approved, { at: '2026-10-26T00:00:00.000Z', note: 'again' }).approvedAt).toBe(NOW)
  })
})

describe('live fixture intake', () => {
  it('turns a Lichess pairing into a fixture and ignores an empty chapter', () => {
    expect(tourIsClassical({ id: 'a', name: 'KazChess Masters', info: { tc: '90 min + 30 sec', fideTC: 'standard' } })).toBe(true)
    expect(tourIsClassical({ id: 'b', name: 'English Rapid', info: { tc: '15 min + 10 sec', fideTC: 'rapid' } })).toBe(false)
    const pgn = `
[Event "Round 1"]
[White "Carlsen, Magnus"]
[Black "Nepomniachtchi, Ian"]
[Result "*"]
[WhiteElo "2830"]
[BlackElo "2750"]
[TimeControl "5400+30"]
[Variant "Standard"]
[GameURL "https://lichess.org/broadcast/example/round-1/abc/game1"]

[Event "Round 1"]
[Result "*"]
`
    const parsed = fixturesFromRound({
      tour: { id: 'abc', name: 'Example Masters', info: { tc: '90 min + 30 sec', fideTC: 'standard' } },
      round: { id: 'round', startsAt: Date.parse('2026-10-26T10:15:00.000Z') },
      pgn,
      now: NOW,
      checkedOn: '2026-10-25',
    })
    expect(parsed.fixtures).toHaveLength(1)
    expect(parsed.fixtures[0]).toMatchObject({
      sport: 'chess',
      externalId: 'game1',
      entrants: [
        { personId: 'Carlsen, Magnus', side: 'a' },
        { personId: 'Nepomniachtchi, Ian', side: 'b' },
      ],
    })
    expect(parsed.awaitingPairings).toBe(false)
    const empty = fixturesFromRound({
      tour: { id: 'abc', name: 'Example Masters', info: { fideTC: 'standard', tc: '90 min + 30 sec' } },
      round: { id: 'round', startsAt: Date.parse('2026-10-26T10:15:00.000Z') },
      pgn: '[Event "Round 1"]\n[Result "*"]\n',
      now: NOW,
      checkedOn: '2026-10-25',
    })
    expect(empty.fixtures).toHaveLength(0)
    expect(empty.awaitingPairings).toBe(true)
  })

  it('rejects an admin fixture on a forbidden host', () => {
    const file: AdminFixtureFile = {
      schema: 'live-admin-fixtures/1',
      credit: 'test',
      fixtures: [
        {
          id: 'bad',
          sport: 'cricket',
          name: 'A vs B',
          eventName: 'Tour',
          startsAt: START,
          entrants: [
            { personId: 'A', side: 'a' },
            { personId: 'B', side: 'b' },
          ],
          cricketFormat: 't20',
          sourceUrl: 'https://www.formula1.com/en/results.html',
          checkedOn: '2026-10-25',
          credit: 'no',
        },
      ],
    }
    expect(() => adminFixturesToLive(file)).toThrow(/do-not-scrape/i)
  })

  it('merges a new result without rewriting an unchanged row', () => {
    const prior = played('India')
    const same = { ...prior, checkedOn: '2026-10-29' }
    const first = mergeResultRecords([prior], [same])
    expect(first.added).toBe(0)
    expect(first.updated).toBe(0)
    expect(first.records[0]?.checkedOn).toBe('2026-10-28')
    const changed = mergeResultRecords([prior], [{ ...prior, outcome: 'loss', opponentId: 'India', personId: 'New Zealand' }])
    expect(changed.updated).toBe(1)
    expect(changed.records[0]?.outcome).toBe('loss')
  })
})
