import { describe, expect, it } from 'vitest'

import type { BacktestRecord } from '../backtests/types'
import { methods } from '../../seed/methods'
import { challengerMatches } from './shadow'
import { walkCricket } from './walk'

function record(id: string, date: string, winner: string, loser: string): BacktestRecord {
  return {
    id,
    matchId: id,
    eventDate: date,
    eventName: 'Match',
    eventTier: 4,
    personId: winner,
    opponentId: loser,
    outcome: 'win',
    scoreable: true,
    resultLabel: 'winner',
    cricketFormat: 't20',
    homeId: winner,
    sourceUrl: 'https://cricsheet.org/downloads/',
    checkedOn: '2026-12-01',
    credit: 'Cricsheet',
    secondSourceUrl: null,
  }
}

describe('shadow rows', () => {
  it('copies the locked probability and does not edit the prediction object', () => {
    const records = [
      record('m1', '2024-01-01', 'Australia', 'England'),
      record('m2', '2024-06-01', 'Australia', 'England'),
    ]
    const rows = walkCricket({ config: methods.cricket, records })
    const probabilities = [
      { id: 'England', probability: 0.4 },
      { id: 'Australia', probability: 0.6 },
    ]
    const prediction = {
      id: 'pred-1',
      fixtureId: 'fx',
      sport: 'cricket' as const,
      modelId: 'cricket-0.2.0-draft',
      modelVersion: '0.2.0-draft',
      probabilities,
    }
    const before = JSON.stringify(prediction)
    const matches = challengerMatches({
      sport: 'cricket',
      config: methods.cricket,
      records,
      rows,
      fixtures: [
        {
          id: 'fx',
          sport: 'cricket',
          name: 'England vs Australia',
          startsAt: '2024-08-01T00:00:00.000Z',
          entrants: [
            { personId: 'England', side: 'a' },
            { personId: 'Australia', side: 'b' },
          ],
          cricketFormat: 't20',
          homeId: 'England',
        },
      ],
      predictions: [prediction],
    })
    expect(JSON.stringify(prediction)).toBe(before)
    expect(matches[0]?.sides.map((side) => side.champion)).toEqual([0.4, 0.6])
    const sum = matches[0]?.sides.reduce((total, side) => total + side.logistic, 0) ?? 0
    expect(sum).toBeCloseTo(1, 6)
    expect(matches[0]?.sides.every((side) => side.logistic > 0 && side.logistic < 1)).toBe(true)
  })
})
