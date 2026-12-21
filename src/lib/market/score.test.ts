import { describe, expect, it } from 'vitest'

import { logLoss } from '../predictions/metrics'
import {
  alignToForecast,
  bootstrapMeanDifference,
  higherRatedProbabilities,
  homeTeamProbabilities,
  quantile,
  scoreOverlap,
  type OverlapRow,
} from './score'

describe('market scoring', () => {
  it('puts the listed-side price on the forecast order and scores two hand-worked matches', () => {
    const first = alignToForecast({
      outcomes: [
        { id: 'England', probability: 0.3 },
        { id: 'India', probability: 0.7 },
      ],
      ratings: [
        { personId: 'England', rating: 1500 },
        { personId: 'India', rating: 1600 },
      ],
      listedTeam: 'India',
      otherTeam: 'England',
      listedProbability: 0.6,
      winner: 'India',
      homeId: 'England',
    })
    const second = alignToForecast({
      outcomes: [
        { id: 'Australia', probability: 0.2 },
        { id: 'Pakistan', probability: 0.8 },
      ],
      ratings: [
        { personId: 'Australia', rating: 1700 },
        { personId: 'Pakistan', rating: 1550 },
      ],
      listedTeam: 'Pakistan',
      otherTeam: 'Australia',
      listedProbability: 0.55,
      winner: 'Australia',
      homeId: null,
    })
    if ('error' in first || 'error' in second) throw new Error('alignment failed')
    // India is the listed side at 0.6, so England, the other side, is 0.4.
    expect(first.market).toEqual([0.4, 0.6])
    expect(first.actualIndex).toBe(1)
    expect(first.home).toEqual([1, 0])
    expect(first.higherRated).toEqual([0, 1])
    expect(first.coin).toEqual([0.5, 0.5])
    // Australia won. The market priced Pakistan at 0.55, so Australia is 1 − 0.55.
    expect(second.market[0]).toBeCloseTo(0.45, 12)
    expect(second.market[1]).toBe(0.55)
    expect(second.actualIndex).toBe(0)
    expect(second.home).toEqual([0.5, 0.5])
    expect(second.homeIdentified).toBe(false)
    expect(second.higherRated).toEqual([1, 0])

    const rows: OverlapRow[] = [
      { ...first, format: 'odi' },
      { ...second, format: 'odi' },
    ]
    const scored = scoreOverlap(rows)
    // Model log loss: −ln(0.7) and −ln(0.2). Market: −ln(0.6) and −ln(0.45).
    const modelLoss = (-Math.log(0.7) + -Math.log(0.2)) / 2
    const marketLoss = (-Math.log(0.6) + -Math.log(0.45)) / 2
    expect(scored.model.logLoss).toBeCloseTo(modelLoss, 12)
    expect(scored.market.logLoss).toBeCloseTo(marketLoss, 12)
    expect(scored.logLossDifference.point).toBeCloseTo(modelLoss - marketLoss, 12)
    // Multiclass Brier. Match 1 model (0.3−0)²+(0.7−1)² = 0.18. Match 2 (0.2−1)²+(0.8−0)² = 1.28.
    expect(scored.model.brier).toBeCloseTo((0.18 + 1.28) / 2, 12)
    // Market match 1 (0.4−0)²+(0.6−1)² = 0.32. Match 2 (0.45−1)²+(0.55−0)² = 0.605.
    expect(scored.market.brier).toBeCloseTo((0.32 + 0.605) / 2, 12)
    expect(scored.model.accuracy).toBe(0.5)
    // Market picks India (hit) then Pakistan (miss).
    expect(scored.market.accuracy).toBe(0.5)
    expect(scored.coin.brier).toBe(0.5)
    expect(scored.coin.logLoss).toBeCloseTo(-Math.log(0.5), 12)
    expect(scored.coin.accuracy).toBe(0)
    // Home picks England, who lost. The second match has no home side, so it is not a sole pick.
    expect(scored.home.accuracy).toBe(0)
    expect(scored.homeWhereIdentified.counted).toBe(1)
    expect(scored.homeWhereIdentified.accuracy).toBe(0)
    // Higher Elo picks India, who won, then Australia, who won.
    expect(scored.higherRated.accuracy).toBe(1)
    expect(scored.modelCloser).toBe(1)
    expect(scored.marketCloser).toBe(1)
    expect(logLoss([1, 0], 1)).toBe(-Math.log(1e-15))
  })

  it('splits equal Elos and refuses a draw outcome with no price', () => {
    expect(
      higherRatedProbabilities(
        [
          { personId: 'England', rating: 1500 },
          { personId: 'India', rating: 1500 },
        ],
        ['England', 'draw', 'India'],
      ),
    ).toEqual([0.5, 0, 0.5])
    expect(homeTeamProbabilities(['England', 'India'], null).identified).toBe(false)
    const refused = alignToForecast({
      outcomes: [
        { id: 'England', probability: 0.4 },
        { id: 'draw', probability: 0.2 },
        { id: 'India', probability: 0.4 },
      ],
      ratings: [
        { personId: 'England', rating: 1500 },
        { personId: 'India', rating: 1600 },
      ],
      listedTeam: 'England',
      otherTeam: 'India',
      listedProbability: 0.5,
      winner: 'England',
      homeId: 'England',
    })
    expect(refused).toEqual({ error: 'outcome-without-a-price' })
  })

  it('interpolates a type-7 quantile and leaves a constant bootstrap on that constant', () => {
    expect(quantile([0, 10], 0.25)).toBe(2.5)
    expect(quantile([0, 10, 20], 0.5)).toBe(10)
    const interval = bootstrapMeanDifference([0.1, 0.1, 0.1], { samples: 20, seed: 1 })
    expect(interval.point).toBeCloseTo(0.1, 12)
    expect(interval.low).toBeCloseTo(0.1, 12)
    expect(interval.high).toBeCloseTo(0.1, 12)
  })
})
