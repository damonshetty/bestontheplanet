import { describe, expect, it } from 'vitest'

import { parseBroadcastGame } from '../backtests/chess'
import type { BacktestRecord } from '../backtests/types'
import { methods } from '../../seed/methods'
import { runLiveCycle } from './cycle'
import { discoverLichessBroadcasts } from './discover'
import { lichessRoundIdFromUrl, sameChessPlayer } from './lichess'
import {
  approachingRounds,
  imminentUnpairedRounds,
  lockCheckNeeded,
  nextRetryWaitMs,
  pendingChessScores,
  runPrestartRetry,
  shouldVoidMissingRound,
} from './lock-check'
import { emptyTrack } from './store'
import type { LiveFixture, LiveTrack } from './types'

const NOW = '2026-12-07T05:20:53.931Z'

function wccFixture(overrides: Partial<LiveFixture> = {}): LiveFixture {
  return {
    id: 'lichess-JCsNRDzc',
    sport: 'chess',
    name: 'Sindarov, Javokhir vs Gukesh D',
    eventName: 'FIDE World Chess Championship 2026',
    startsAt: '2026-12-07T14:00:00.000Z',
    status: 'scheduled',
    entrants: [
      { personId: 'Sindarov, Javokhir', side: 'a' },
      { personId: 'Gukesh D', side: 'b' },
    ],
    timeControl: 'classical',
    eventTier: 5,
    homeId: null,
    sourceUrl: 'https://lichess.org/broadcast/fide-world-chess-championship-2026/game-11/bAU22Apj/JCsNRDzc',
    checkedOn: '2026-12-07',
    credit: 'Lichess data, CC0. https://lichess.org/',
    enteredBy: 'lichess',
    venue: 'Geneva, Switzerland',
    city: null,
    externalId: 'JCsNRDzc',
    resultId: null,
    lockMissed: false,
    ...overrides,
  }
}

function wccResult(overrides: Partial<BacktestRecord> = {}): BacktestRecord {
  return {
    id: 'lichess-JCsNRDzc',
    matchId: 'JCsNRDzc',
    eventDate: '2026-12-07',
    eventName: 'FIDE World Championship Match 2026',
    eventTier: 5,
    personId: 'Sindarov, Javokhir',
    opponentId: 'Gukesh D',
    outcome: 'loss',
    scoreable: true,
    resultLabel: '0-1',
    timeControl: 'classical',
    homeId: null,
    whiteElo: 2782,
    blackElo: 2710,
    sourceUrl: 'https://lichess.org/broadcast/fide-world-chess-championship-2026/game-11/bAU22Apj/JCsNRDzc',
    checkedOn: '2026-12-21',
    credit: 'Lichess data, CC0. https://lichess.org/',
    secondSourceUrl: null,
    venue: 'Geneva, Switzerland',
    city: null,
    ...overrides,
  }
}

describe('chess lock check schedule', () => {
  it('reads a round id from the locked fixture URL', () => {
    expect(lichessRoundIdFromUrl('https://lichess.org/broadcast/fide-world-chess-championship-2026/game-11/bAU22Apj/JCsNRDzc')).toBe(
      'bAU22Apj',
    )
    expect(lichessRoundIdFromUrl('https://lichess.org/api/broadcast/round/bAU22Apj.pgn')).toBe('bAU22Apj')
  })

  it('prioritises rounds that start within 30 minutes and ignores later ones', () => {
    const now = '2026-12-21T12:00:00.000Z'
    const rounds = approachingRounds(
      [
        { id: 'later', startsAt: Date.parse('2026-12-21T15:30:00.000Z'), tourId: 't', tourName: 'Later' },
        { id: 'soon', startsAt: Date.parse('2026-12-21T12:20:00.000Z'), tourId: 't', tourName: 'Soon' },
        { id: 'far', startsAt: Date.parse('2026-12-21T18:00:00.000Z'), tourId: 't', tourName: 'Far' },
        { id: 'done', startsAt: Date.parse('2026-12-21T12:10:00.000Z'), finished: true, tourId: 't', tourName: 'Done' },
      ],
      now,
    )
    expect(rounds.map((round) => round.id)).toEqual(['soon', 'later'])
    expect(lockCheckNeeded({ approaching: rounds, pendingScores: [] })).toBe(true)
    expect(lockCheckNeeded({ approaching: [], pendingScores: [] })).toBe(false)
  })

  it('treats a missing round as cancelled only after the grace period', () => {
    expect(shouldVoidMissingRound(wccFixture({ startsAt: '2026-12-11T14:00:00.000Z' }), '2026-12-11T20:00:00.000Z')).toBe(false)
    expect(shouldVoidMissingRound(wccFixture({ startsAt: '2026-12-11T14:00:00.000Z' }), '2026-12-12T03:00:00.000Z')).toBe(true)
  })
})

describe('locked chess scoring', () => {
  it('scores a finished World Championship lock by game id and leaves the probabilities unchanged', () => {
    const locked = runLiveCycle({
      track: emptyTrack(NOW),
      now: NOW,
      cricketResults: [],
      chessResults: [],
      incomingFixtures: [wccFixture()],
      cricketConfig: methods.cricket,
      chessConfig: methods.chess,
      retune: false,
    })
    const probabilities = locked.track.predictions[0]?.probabilities
    expect(locked.report.locked).toHaveLength(1)
    const settled = runLiveCycle({
      track: locked.track,
      now: '2026-12-08T05:20:00.000Z',
      cricketResults: [],
      chessResults: [wccResult()],
      incomingFixtures: [],
      cricketConfig: methods.cricket,
      chessConfig: methods.chess,
      retune: false,
    })
    expect(settled.report.evaluated).toHaveLength(1)
    expect(settled.track.evaluations[0]?.actualId).toBe('Gukesh D')
    expect(settled.track.predictions[0]?.probabilities).toEqual(probabilities)
    expect(settled.track.fixtures[0]?.status).toBe('completed')
  })

  it('matches a finished game when the PGN drops a comma from the player name', () => {
    expect(sameChessPlayer('Gukesh, D', 'Gukesh D')).toBe(true)
    const locked = runLiveCycle({
      track: emptyTrack(NOW),
      now: NOW,
      cricketResults: [],
      chessResults: [],
      incomingFixtures: [wccFixture({ externalId: null })],
      cricketConfig: methods.cricket,
      chessConfig: methods.chess,
      retune: false,
    })
    const settled = runLiveCycle({
      track: locked.track,
      now: '2026-12-08T05:20:00.000Z',
      cricketResults: [],
      chessResults: [wccResult({ id: 'lichess-other', matchId: 'other', opponentId: 'Gukesh, D' })],
      incomingFixtures: [],
      cricketConfig: methods.cricket,
      chessConfig: methods.chess,
      retune: false,
    })
    expect(settled.report.evaluated).toHaveLength(1)
    expect(settled.track.evaluations[0]?.actualId).toBe('Gukesh D')
  })

  it('does not score a cancelled lock and does not rewrite a locked probability', () => {
    const locked = runLiveCycle({
      track: emptyTrack(NOW),
      now: NOW,
      cricketResults: [],
      chessResults: [],
      incomingFixtures: [wccFixture({ id: 'lichess-rslBKIa3', externalId: 'rslBKIa3', startsAt: '2026-12-11T14:00:00.000Z' })],
      cricketConfig: methods.cricket,
      chessConfig: methods.chess,
      retune: false,
    })
    const voided: LiveTrack = structuredClone(locked.track)
    voided.fixtures[0]!.status = 'void'
    const settled = runLiveCycle({
      track: voided,
      now: '2026-12-21T05:20:00.000Z',
      cricketResults: [],
      chessResults: [],
      incomingFixtures: [],
      cricketConfig: methods.cricket,
      chessConfig: methods.chess,
      retune: false,
    })
    expect(settled.report.evaluated).toHaveLength(0)
    expect(settled.track.predictions[0]?.probabilities).toEqual(locked.track.predictions[0]?.probabilities)
    expect(pendingChessScores(settled.track, '2026-12-21T05:20:00.000Z')).toHaveLength(0)
  })
})

describe('lichess lock-check discovery', () => {
  it('skips PGN downloads when no round starts soon and no lock is waiting', async () => {
    const calls: string[] = []
    const discovered = await discoverLichessBroadcasts({
      now: '2026-12-21T03:00:00.000Z',
      checkedOn: '2026-12-21',
      mode: 'lock-check',
      pendingFixtures: [],
      getText: async (url) => {
        calls.push(url)
        if (url.endsWith('/broadcast/top')) {
          return JSON.stringify({
            active: [{ tour: { id: 'abc', name: 'Example Masters', info: { tc: '90 min + 30 sec', fideTC: 'standard' } } }],
            upcoming: [],
            past: { currentPageResults: [] },
          })
        }
        if (url.endsWith('/broadcast/abc')) {
          return JSON.stringify({
            tour: { id: 'abc', name: 'Example Masters', info: { tc: '90 min + 30 sec', fideTC: 'standard' } },
            rounds: [{ id: 'round-far', startsAt: Date.parse('2026-12-22T15:00:00.000Z') }],
          })
        }
        throw new Error(`unexpected fetch ${url}`)
      },
    })
    expect(discovered.skipped).toBe(true)
    expect(calls.some((url) => url.endsWith('.pgn'))).toBe(false)
  })

  it('rechecks known unpaired rounds without listing every broadcast again', async () => {
    const calls: string[] = []
    const start = Date.parse('2026-12-21T12:20:00.000Z')
    const discovered = await discoverLichessBroadcasts({
      now: '2026-12-21T12:15:00.000Z',
      checkedOn: '2026-12-21',
      mode: 'lock-check',
      onlyRounds: [{ id: 'round-soon', startsAt: start, tourId: 'abc', tourName: 'Example Masters' }],
      getText: async (url) => {
        calls.push(url)
        if (url.endsWith('/round/round-soon.pgn')) {
          return `[Event "Round 4"]
[White "Alpha"]
[Black "Beta"]
[WhiteElo "2700"]
[BlackElo "2680"]
[Result "*"]
[TimeControl "90 min + 30 sec"]
`
        }
        throw new Error(`unexpected fetch ${url}`)
      },
    })
    expect(calls).toEqual(['https://lichess.org/api/broadcast/round/round-soon.pgn'])
    expect(discovered.fixtures).toHaveLength(1)
    expect(discovered.awaitingPairings).toBe(0)
    expect(discovered.skipped).toBe(false)
  })

  it('fetches a round that is still awaiting pairings when its scheduled start is imminent', async () => {
    const pgn = `[Event "Round 4"]
[Result "*"]
`
    const discovered = await discoverLichessBroadcasts({
      now: '2026-12-21T12:00:00.000Z',
      checkedOn: '2026-12-21',
      mode: 'lock-check',
      pendingFixtures: [],
      getText: async (url) => {
        if (url.endsWith('/broadcast/top')) {
          return JSON.stringify({
            active: [{ tour: { id: 'abc', name: 'Example Masters', info: { tc: "90' + 30\"", fideTC: 'standard' } } }],
          })
        }
        if (url.endsWith('/broadcast/abc')) {
          return JSON.stringify({
            tour: { id: 'abc', name: 'Example Masters', info: { tc: "90' + 30\"", fideTC: 'standard' } },
            rounds: [{ id: 'round-soon', startsAt: Date.parse('2026-12-21T12:20:00.000Z') }],
          })
        }
        if (url.endsWith('/round/round-soon.pgn')) return pgn
        throw new Error(`unexpected fetch ${url}`)
      },
    })
    expect(discovered.skipped).toBe(false)
    expect(discovered.awaitingPairings).toBe(1)
    expect(discovered.awaitingRounds).toEqual([
      { id: 'round-soon', startsAt: Date.parse('2026-12-21T12:20:00.000Z'), tourId: 'abc', tourName: 'Example Masters' },
    ])
    expect(discovered.fixtures).toHaveLength(0)
  })

  it('ingests a finished locked game from its round PGN after the event has left the top list', async () => {
    const parsed = parseBroadcastGame({
      pgn: `[Event "FIDE World Championship Match 2026"]
[Date "2026.12.07"]
[White "Sindarov, Javokhir"]
[Black "Gukesh D"]
[Result "0-1"]
[WhiteElo "2782"]
[BlackElo "2710"]
[TimeControl "120'/40m + 30'/end, 30/move from move 41"]
[Variant "Standard"]
[GameURL "https://lichess.org/broadcast/fide-world-chess-championship-2026/game-11/bAU22Apj/JCsNRDzc"]
`,
      sourceUrl: 'https://lichess.org/api/broadcast/round/bAU22Apj.pgn',
      checkedOn: '2026-12-21',
      from: '2023-10-01',
      to: '2026-12-21',
      minElo: 2500,
    })
    expect(parsed.ok).toBe(true)
    const discovered = await discoverLichessBroadcasts({
      now: '2026-12-21T05:20:00.000Z',
      checkedOn: '2026-12-21',
      mode: 'lock-check',
      pendingFixtures: [wccFixture()],
      getText: async (url) => {
        if (url.endsWith('/broadcast/top')) return JSON.stringify({ active: [], upcoming: [], past: { currentPageResults: [] } })
        throw new Error(`unexpected fetch ${url}`)
      },
      getStatus: async (url) => {
        if (url.endsWith('/round/bAU22Apj.pgn')) {
          return {
            status: 200,
            text: `[Event "FIDE World Championship Match 2026"]
[Date "2026.12.07"]
[White "Sindarov, Javokhir"]
[Black "Gukesh D"]
[Result "0-1"]
[WhiteElo "2782"]
[BlackElo "2710"]
[TimeControl "120'/40m + 30'/end, 30/move from move 41"]
[Variant "Standard"]
[GameURL "https://lichess.org/broadcast/fide-world-chess-championship-2026/game-11/bAU22Apj/JCsNRDzc"]
`,
          }
        }
        return { status: 404, text: '' }
      },
    })
    expect(discovered.results.map((record) => record.matchId)).toEqual(['JCsNRDzc'])
  })
})

describe('pre-start pairing retry', () => {
  it('does not wait when no unpaired round is imminent', async () => {
    const sleeps: number[] = []
    const now = Date.parse('2026-12-21T12:00:00.000Z')
    expect(imminentUnpairedRounds([{ id: 'far', startsAt: now + 50 * 60 * 1000 }], now)).toEqual([])
    expect(nextRetryWaitMs([{ id: 'far', startsAt: now + 50 * 60 * 1000 }], now)).toBeNull()
    expect(nextRetryWaitMs([{ id: 'too-close', startsAt: now + 4 * 60 * 1000 }], now)).toBeNull()
    const retry = await runPrestartRetry({
      awaiting: [
        { id: 'far', startsAt: now + 50 * 60 * 1000 },
        { id: 'too-close', startsAt: now + 4 * 60 * 1000 },
      ],
      clock: {
        now: () => now,
        sleep: async (ms) => {
          sleeps.push(ms)
        },
      },
      recheck: async () => {
        throw new Error('should not recheck')
      },
    })
    expect(sleeps).toEqual([])
    expect(retry).toEqual({ waitedMs: 0, rechecks: 0, locked: [] })
  })

  it('waits until about five minutes before startsAt, then locks if pairings appear', async () => {
    let now = Date.parse('2026-12-21T12:00:00.000Z')
    const start = now + 20 * 60 * 1000
    const sleeps: number[] = []
    const rechecked: string[][] = []
    const retry = await runPrestartRetry({
      awaiting: [{ id: 'round-soon', startsAt: start }],
      clock: {
        now: () => now,
        sleep: async (ms) => {
          sleeps.push(ms)
          now += ms
        },
      },
      recheck: async (rounds, nowIso) => {
        rechecked.push(rounds.map((round) => round.id))
        expect(Date.parse(nowIso)).toBe(start - 5 * 60 * 1000)
        expect(Date.parse(nowIso)).toBeLessThan(start)
        return { awaiting: [], locked: ['pred-lichess-game-chess-0.3.0-draft'] }
      },
    })
    expect(sleeps).toEqual([15 * 60 * 1000])
    expect(rechecked).toEqual([['round-soon']])
    expect(retry.locked).toEqual(['pred-lichess-game-chess-0.3.0-draft'])
    expect(retry.waitedMs).toBe(15 * 60 * 1000)
  })

  it('stops without locking once startsAt has passed', async () => {
    let now = Date.parse('2026-12-21T12:00:00.000Z')
    const start = now + 8 * 60 * 1000
    const retry = await runPrestartRetry({
      awaiting: [{ id: 'round-soon', startsAt: start }],
      clock: {
        now: () => now,
        sleep: async () => {
          now = start + 1000
        },
      },
      recheck: async () => {
        throw new Error('must not lock after startsAt')
      },
    })
    expect(retry.rechecks).toBe(0)
    expect(retry.locked).toEqual([])
  })

  it('caps the wait at 25 minutes so the run cannot overlap the next tick', async () => {
    let now = Date.parse('2026-12-21T12:00:00.000Z')
    const start = now + 35 * 60 * 1000
    const sleeps: number[] = []
    const retry = await runPrestartRetry({
      awaiting: [{ id: 'round-soon', startsAt: start }],
      clock: {
        now: () => now,
        sleep: async (ms) => {
          sleeps.push(ms)
          now += ms
        },
      },
      recheck: async () => ({ awaiting: [{ id: 'round-soon', startsAt: start }], locked: [] }),
    })
    expect(sleeps).toEqual([25 * 60 * 1000])
    expect(retry.waitedMs).toBe(25 * 60 * 1000)
    expect(retry.rechecks).toBe(1)
    expect(now).toBeLessThan(start)
  })
})
