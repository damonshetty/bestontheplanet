import { describe, expect, it } from 'vitest'

import { dartsAverageSpread, f1QualifyingVersusRace, snookerCenturyRate, type LoggedFigure } from './sport'

function row(partial: Partial<LoggedFigure> = {}): LoggedFigure {
  return {
    person: 'Demo Player',
    event: 'Demo Event',
    date: '2026-08-01',
    score: null,
    position: null,
    qualifying: null,
    centuries: null,
    frames: null,
    isDemo: true,
    ...partial,
  }
}

describe('sport charts', () => {
  it('plots a three-dart average only when the result stored one', () => {
    expect(dartsAverageSpread([row(), row({ score: null })])).toBeNull()
    const spread = dartsAverageSpread([
      row({ person: 'Demo Arrow A', event: 'Demo Worlds', score: 98.4 }),
      row({ person: 'Demo Arrow B', event: 'Demo Worlds', score: 90.1 }),
    ])
    expect(spread?.low).toBe(90.1)
    expect(spread?.high).toBe(98.4)
    expect(spread?.points).toHaveLength(2)
  })

  it('does not treat a missing century count as zero', () => {
    expect(snookerCenturyRate([row({ centuries: null, frames: 12 }), row({ centuries: 2, frames: null })])).toBeNull()
    const rates = snookerCenturyRate([
      row({ person: 'Demo Player A', centuries: 2, frames: 20 }),
      row({ person: 'Demo Player A', centuries: 1, frames: 10 }),
      row({ person: 'Demo Player B', centuries: 0, frames: 15 }),
    ])
    expect(rates?.[0]).toMatchObject({ person: 'Demo Player A', centuries: 3, frames: 30, rate: 0.1 })
    expect(rates?.[1].rate).toBe(0)
  })

  it('needs both a qualifying place and a race place', () => {
    expect(f1QualifyingVersusRace([row({ position: 1, qualifying: null })])).toBeNull()
    const pace = f1QualifyingVersusRace([
      row({ person: 'Demo Driver A', event: 'Demo Grand Prix', qualifying: 3, position: 1 }),
    ])
    expect(pace).toEqual([
      { person: 'Demo Driver A', event: 'Demo Grand Prix', date: '2026-08-01', qualifying: 3, race: 1, isDemo: true },
    ])
  })
})
