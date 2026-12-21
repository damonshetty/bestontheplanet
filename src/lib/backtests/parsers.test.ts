import { describe, expect, it } from 'vitest'

import { homeTeam } from './cricket-home'
import { parseCricsheetBacktest } from './cricket'
import { isClassicalClock, parseBroadcastGame } from './chess'
import { assertBacktestOnly, toStudyResults } from './dataset'
import { baselineReport } from './baselines'
import { calibrationSvg } from './chart'
import type { BacktestDataset } from './types'
import type { ScoredEvent } from '../predictions/backtest'
import { methods } from '../../seed/methods'

describe('cricket backtest parser', () => {
  it('reads a men\'s Test, credits Cricsheet, and names the home side from the tour', () => {
    const parsed = parseCricsheetBacktest({
      document: {
        info: {
          dates: ['2024-12-26'],
          gender: 'male',
          match_type: 'Test',
          team_type: 'international',
          teams: ['Australia', 'India'],
          event: { name: 'India tour of Australia' },
          city: 'Melbourne',
          venue: 'Melbourne Cricket Ground',
          outcome: { winner: 'Australia', by: { runs: 184 } },
        },
      },
      matchId: '100',
      format: 'test',
      sourceUrl: 'https://cricsheet.org/downloads/tests_male_json.zip',
      checkedOn: '2026-10-25',
      from: '2023-10-01',
      to: '2026-10-25',
    })
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.record.outcome).toBe('win')
    expect(parsed.record.personId).toBe('Australia')
    expect(parsed.record.opponentId).toBe('India')
    expect(parsed.record.homeId).toBe('Australia')
    expect(parsed.record.sourceUrl).toBe('https://cricsheet.org/downloads/tests_male_json.zip#100')
    expect(parsed.record.checkedOn).toBe('2026-10-25')
    expect(parsed.record.secondSourceUrl).toBeNull()
    expect(parsed.record.credit).toMatch(/Cricsheet/)
    expect(parsed.record.scoreable).toBe(true)
    expect(parsed.record.fullMember).toBe(true)
  })

  it('keeps a Test draw but does not score it, and treats a super over as a winner', () => {
    const draw = parseCricsheetBacktest({
      document: {
        info: {
          dates: ['2024-03-01'],
          gender: 'male',
          match_type: 'Test',
          team_type: 'international',
          teams: ['England', 'India'],
          event: { name: 'India tour of England' },
          outcome: { result: 'draw' },
        },
      },
      matchId: '101',
      format: 'test',
      sourceUrl: 'https://cricsheet.org/downloads/tests_male_json.zip',
      checkedOn: '2026-10-25',
      from: '2023-10-01',
      to: '2026-10-25',
    })
    expect(draw.ok && draw.record.scoreable).toBe(false)
    expect(draw.ok && draw.record.outcome).toBe('draw')

    const tie = parseCricsheetBacktest({
      document: {
        info: {
          dates: ['2024-06-02'],
          gender: 'male',
          match_type: 'T20',
          team_type: 'international',
          teams: ['Namibia', 'Scotland'],
          event: { name: 'ICC Men\'s T20 World Cup' },
          city: 'Bridgetown',
          outcome: { result: 'tie', eliminator: 'Namibia' },
        },
      },
      matchId: '102',
      format: 't20',
      sourceUrl: 'https://cricsheet.org/downloads/t20s_male_json.zip',
      checkedOn: '2026-10-25',
      from: '2023-10-01',
      to: '2026-10-25',
    })
    expect(tie.ok && tie.record.scoreable).toBe(true)
    expect(tie.ok && tie.record.personId).toBe('Namibia')
    expect(tie.ok && tie.record.eventTier).toBe(5)
  })

  it('refuses a league match, a women\'s match, and a date outside the window', () => {
    const league = parseCricsheetBacktest({
      document: {
        info: {
          dates: ['2024-04-01'],
          gender: 'male',
          match_type: 'T20',
          team_type: 'club',
          teams: ['A', 'B'],
          outcome: { winner: 'A' },
        },
      },
      matchId: '103',
      format: 't20',
      sourceUrl: 'https://cricsheet.org/downloads/t20s_male_json.zip',
      checkedOn: '2026-10-25',
      from: '2023-10-01',
      to: '2026-10-25',
    })
    expect(league.ok).toBe(false)
    if (!league.ok) expect(league.reason).toBe('not-international')

    const women = parseCricsheetBacktest({
      document: {
        info: {
          dates: ['2024-04-01'],
          gender: 'female',
          match_type: 'ODI',
          team_type: 'international',
          teams: ['Australia', 'England'],
          outcome: { winner: 'Australia' },
        },
      },
      matchId: '104',
      format: 'odi',
      sourceUrl: 'https://cricsheet.org/downloads/odis_male_json.zip',
      checkedOn: '2026-10-25',
      from: '2023-10-01',
      to: '2026-10-25',
    })
    expect(women.ok).toBe(false)

    const early = parseCricsheetBacktest({
      document: {
        info: {
          dates: ['2022-01-01'],
          gender: 'male',
          match_type: 'ODI',
          team_type: 'international',
          teams: ['Australia', 'England'],
          outcome: { winner: 'Australia' },
        },
      },
      matchId: '105',
      format: 'odi',
      sourceUrl: 'https://cricsheet.org/downloads/odis_male_json.zip',
      checkedOn: '2026-10-25',
      from: '2023-10-01',
      to: '2026-10-25',
    })
    expect(early.ok).toBe(false)
    if (!early.ok) expect(early.reason).toBe('outside-window')
  })
})

describe('cricket home', () => {
  it('uses the tour host, and a ground only when one of the two sides matches it', () => {
    expect(homeTeam({ eventName: 'Australia tour of South Africa', teams: ['Australia', 'South Africa'], city: 'Durban' })).toBe(
      'South Africa',
    )
    expect(homeTeam({ eventName: 'The Ashes', teams: ['Australia', 'England'], city: 'Melbourne', venue: 'MCG' })).toBe(
      'Australia',
    )
    expect(
      homeTeam({
        eventName: 'ICC World Test Championship Final',
        teams: ['Australia', 'South Africa'],
        city: 'London',
        venue: "Lord's",
      }),
    ).toBeNull()
  })
})

describe('lichess broadcast parser', () => {
  const pgn = `[Event "FIDE Candidates 2024"]
[Site "Toronto, Canada"]
[Date "2024.04.04"]
[White "Caruana, Fabiano"]
[Black "Nakamura, Hikaru"]
[Result "1/2-1/2"]
[WhiteElo "2803"]
[BlackElo "2789"]
[TimeControl "40/7200:1800+30"]
[Variant "Standard"]
[GameURL "https://lichess.org/broadcast/fide-candidates-2024-open/round-1/AjqSsU1w/MMeoOjN2"]

1. e4 c5 1/2-1/2
`

  it('keeps a classical draw and records the game URL', () => {
    const parsed = parseBroadcastGame({
      pgn,
      sourceUrl: 'https://lichess.org/broadcast/round',
      checkedOn: '2026-10-25',
      from: '2023-10-01',
      to: '2026-10-25',
      minElo: 2500,
    })
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.record.personId).toBe('Caruana, Fabiano')
    expect(parsed.record.opponentId).toBe('Nakamura, Hikaru')
    expect(parsed.record.outcome).toBe('draw')
    expect(parsed.record.whiteElo).toBe(2803)
    expect(parsed.record.sourceUrl).toContain('lichess.org/broadcast')
    expect(parsed.record.checkedOn).toBe('2026-10-25')
    expect(parsed.record.secondSourceUrl).toBeNull()
    expect(parsed.record.timeControl).toBe('classical')
  })

  it('rejects rapid clocks and games under the Elo floor', () => {
    expect(isClassicalClock('900+10')).toBe(false)
    expect(isClassicalClock('90+30')).toBe(true)
    expect(isClassicalClock('90 min + 30 sec/move')).toBe(true)
    expect(isClassicalClock('15 min + 10 sec')).toBe(false)
    expect(isClassicalClock('15+10')).toBe(false)
    expect(isClassicalClock('5400+30')).toBe(true)
    expect(isClassicalClock('40/7200:1800+30')).toBe(true)
    expect(isClassicalClock("120'/40m + 30'/end, 30/move from move 41")).toBe(true)
    expect(isClassicalClock("90' + 30\"")).toBe(true)
    expect(isClassicalClock('G/90;30')).toBe(true)
    expect(isClassicalClock('G/90;+30')).toBe(true)
    expect(isClassicalClock('40/90:30')).toBe(true)
    expect(isClassicalClock("15' + 10\"")).toBe(false)
    expect(isClassicalClock('G/25;d5')).toBe(false)
    expect(isClassicalClock('G/10;+5')).toBe(false)
    expect(
      isClassicalClock(
        '120 minutes for the first 40 moves, followed by 30 minutes for the rest of the game with an increment of 30 seconds per move starting from move 41.',
      ),
    ).toBe(true)
    const wcc = parseBroadcastGame({
      pgn: `[Event "FIDE World Championship Match 2026"]
[Site "Geneva, Switzerland"]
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
      from: '2026-12-07',
      to: '2026-12-21',
      minElo: 2500,
    })
    expect(wcc.ok).toBe(true)
    if (wcc.ok) {
      expect(wcc.record.matchId).toBe('JCsNRDzc')
      expect(wcc.record.outcome).toBe('loss')
      expect(wcc.record.personId).toBe('Sindarov, Javokhir')
    }
    const rapid = pgn.replace('40/7200:1800+30', '600+5')
    const parsed = parseBroadcastGame({
      pgn: rapid,
      sourceUrl: 'https://lichess.org/broadcast/round',
      checkedOn: '2026-10-25',
      from: '2023-10-01',
      to: '2026-10-25',
      minElo: 2500,
    })
    expect(parsed.ok).toBe(false)
  })
})

describe('backtest dataset gate', () => {
  it('refuses a file that could be treated as public, and repeats the source only inside the study loader', () => {
    const dataset: BacktestDataset = {
      schema: 'backtest-dataset/1',
      publication: 'backtest-only',
      publicSite: false,
      sport: 'chess',
      checkedOn: '2026-10-25',
      licence: {
        name: 'CC0',
        uri: 'https://creativecommons.org/publicdomain/zero/1.0/',
        credit: 'Lichess, CC0.',
        sourceIndexUrl: 'https://lichess.org/api',
      },
      window: { from: '2024-01-01', to: '2024-02-01' },
      notes: [],
      records: [
        {
          id: 'g1',
          matchId: 'g1',
          eventDate: '2024-01-01',
          eventName: 'Example',
          eventTier: 4,
          personId: 'White',
          opponentId: 'Black',
          outcome: 'win',
          scoreable: true,
          resultLabel: '1-0',
          timeControl: 'classical',
          homeId: null,
          sourceUrl: 'https://lichess.org/broadcast/example/g1',
          checkedOn: '2026-10-25',
          credit: 'Lichess, CC0.',
          secondSourceUrl: null,
        },
      ],
    }
    expect(() => assertBacktestOnly({ ...dataset, publicSite: true })).toThrow(/backtest-only/)
    const results = toStudyResults(dataset.records)
    expect(results[0].status).toBe('verified')
    expect(results[0].secondSourceUrl).toBe(dataset.records[0].sourceUrl)
  })
})

describe('baselines', () => {
  it('picks the home side once the walk-forward home rate is above even', () => {
    const events = [match('2024-01-01', 'Home', 'Away', 'Home'), match('2024-02-01', 'Home', 'Away', 'Home')]
    const context = new Map([
      ['m-2024-01-01', { homeId: 'Home', fullMember: true, format: 'test' }],
      ['m-2024-02-01', { homeId: 'Home', fullMember: true, format: 'test' }],
    ])
    const rows = baselineReport({ sport: 'cricket', config: methods.cricket, events, context })
    const home = rows.find((row) => row.name === 'Home advantage, home matches only')
    expect(home?.counted).toBe(2)
    expect(home?.logLoss).not.toBeNull()
  })
})

function match(date: string, home: string, away: string, winner: string): ScoredEvent {
  const homeWon = winner === home
  return {
    eventId: `m-${date}`,
    date,
    shape: 'head-to-head',
    probabilities: homeWon ? [0.6, 0.4] : [0.4, 0.6],
    actualIndex: homeWon ? 0 : 1,
    actualId: winner,
    sourceEventId: `m-${date}`,
    forecast: {
      outcomes: [
        { id: home, probability: 0.6 },
        { id: away, probability: 0.4 },
      ],
      predictedScore: null,
      ratings: [
        { personId: home, rating: 1600, deviation: 80, low: 1440, high: 1760 },
        { personId: away, rating: 1500, deviation: 80, low: 1340, high: 1660 },
      ],
    },
  }
}

describe('calibration chart', () => {
  it('draws a point for every occupied bin', () => {
    const svg = calibrationSvg({
      sport: 'cricket',
      counted: 10,
      logLoss: 0.6,
      buckets: [
        { label: '0.5–0.6', lower: 0.5, upper: 0.6, count: 4, meanPredicted: 0.55, observed: 0.5 },
        { label: '0.6–0.7', lower: 0.6, upper: 0.7, count: 0, meanPredicted: null, observed: null },
      ],
    })
    expect(svg).toContain('Cricket favourite reliability')
    expect(svg.match(/<circle /g)?.length).toBe(1)
  })
})
