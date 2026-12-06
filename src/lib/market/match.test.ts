import { describe, expect, it } from 'vitest'

import { joinMarkets, type MatchCandidate } from './match'
import type { OddsRow } from './parse'

const window = { from: '2023-10-01', to: '2026-12-01' }

function row(overrides: Partial<OddsRow> = {}): OddsRow {
  return {
    date: '2024-06-01',
    listedTeam: 'India',
    otherTeam: 'England',
    listedProbability: 0.6,
    listedWon: true,
    books: 5,
    formatLabel: 'One-day internationals (ODI)',
    format: 'odi',
    gender: 'Men',
    ...overrides,
  }
}

function record(overrides: Partial<MatchCandidate> = {}): MatchCandidate {
  return {
    matchId: '100',
    eventDate: '2024-06-01',
    format: 'odi',
    personId: 'India',
    opponentId: 'England',
    outcome: 'win',
    scoreable: true,
    homeId: 'England',
    resultLabel: 'winner',
    ...overrides,
  }
}

describe('market matching', () => {
  it('joins on date, format and the two names, and keeps the listed-side probability', () => {
    const join = joinMarkets({
      rows: [row(), row({ date: '2023-01-09', listedTeam: 'Pakistan', otherTeam: 'New Zealand' })],
      records: [record()],
      window,
    })
    expect(join.tallies.matched).toBe(1)
    expect(join.tallies.noCandidate).toBe(1)
    expect(join.tallies.noCandidateBeforeWindow).toBe(1)
    expect(join.matched[0]).toMatchObject({
      matchId: '100',
      listedTeam: 'India',
      listedProbability: 0.6,
      winner: 'India',
      homeId: 'England',
    })
  })

  it('drops a league row, a disagreement, a double header and two prices for one match', () => {
    const join = joinMarkets({
      rows: [
        row({ format: null, formatLabel: 'The Hundred (men)', gender: 'Men' }),
        row({ gender: 'Women', format: 'odi' }),
        row({ date: '2024-07-01', listedWon: false }),
        row({ date: '2024-08-01', listedTeam: 'Australia', otherTeam: 'India' }),
        row({ date: '2024-08-01', listedTeam: 'Australia', otherTeam: 'India', listedProbability: 0.4 }),
        row({ date: '2024-09-01', listedTeam: 'Sri Lanka', otherTeam: 'Bangladesh' }),
      ],
      records: [
        record({ matchId: '200', eventDate: '2024-07-01' }),
        record({ matchId: '300', eventDate: '2024-08-01', personId: 'Australia', opponentId: 'India', homeId: null }),
        record({
          matchId: '400',
          eventDate: '2024-09-01',
          personId: 'Sri Lanka',
          opponentId: 'Bangladesh',
          homeId: null,
        }),
        record({
          matchId: '401',
          eventDate: '2024-09-01',
          personId: 'Sri Lanka',
          opponentId: 'Bangladesh',
          homeId: null,
        }),
        record({ matchId: '500', format: 'test', scoreable: true, outcome: 'win' }),
        record({ matchId: '501', scoreable: false, outcome: 'draw', resultLabel: 'draw' }),
      ],
      window,
    })
    expect(join.tallies.internationalMen).toBe(4)
    expect(join.tallies.matched).toBe(0)
    expect(join.tallies.resultDisagree).toBe(1)
    expect(join.tallies.ambiguousOdds).toBe(2)
    expect(join.tallies.ambiguousBacktest).toBe(1)
    expect(join.tallies.backtestScoreable).toBe(5)
    expect(join.tallies.backtestScoreableByFormat.test).toBe(1)
  })
})
