import { describe, expect, it } from 'vitest'

import { adapterWeight, drawNu, plackettLuceGradients, plackettLuceWinProbabilities } from './adapters'
import type { EngineResult, SportAdapter } from './types'

function result(partial: Partial<EngineResult>): EngineResult {
  return {
    id: 'r',
    personId: 'a',
    eventId: 'e',
    eventDate: '2026-10-01',
    eventTier: 4,
    status: 'verified',
    secondSourceUrl: 'https://example.com/demo/second',
    ...partial,
  }
}

describe('sport adapters', () => {
  it('weights a Test innings above a T20 innings and leaves a blank format alone', () => {
    const cricket: SportAdapter = {
      kind: 'cricket',
      formatWeights: { test: 1, odi: 0.75, t20: 0.55 },
      roleWeights: { batting: 1, bowling: 1, keeping: 0.8, 'all-round': 1 },
    }
    const test = adapterWeight(result({ cricketFormat: 'test', cricketRole: 'batting' }), cricket)
    const t20 = adapterWeight(result({ cricketFormat: 't20', cricketRole: 'batting' }), cricket)
    const keeping = adapterWeight(result({ cricketFormat: 'test', cricketRole: 'keeping' }), cricket)
    expect(test).toBeGreaterThan(t20)
    expect(keeping).toBeLessThan(test)
    expect(adapterWeight(result({}), cricket)).toBe(1)
  })

  it('weights a classical game above bullet and only chess has a draw parameter', () => {
    const chess: SportAdapter = {
      kind: 'chess',
      timeControlWeights: { classical: 1, rapid: 0.55, blitz: 0.3, bullet: 0.15 },
      drawNu: { classical: 0.55, rapid: 0.35, blitz: 0.22, bullet: 0.12 },
    }
    expect(adapterWeight(result({ timeControl: 'classical' }), chess)).toBeGreaterThan(
      adapterWeight(result({ timeControl: 'bullet' }), chess),
    )
    expect(drawNu(chess, 'classical')).toBeGreaterThan(drawNu(chess, 'bullet'))
    expect(drawNu({ kind: 'snooker' }, 'classical')).toBe(0)
    expect(drawNu(chess, null)).toBe(0.55)
  })

  it('gives the race winner the highest Plackett-Luce win probability', () => {
    const ratings = [1580, 1510, 1490, 1420]
    const probabilities = plackettLuceWinProbabilities(ratings, 400)
    expect(probabilities.reduce((sum, probability) => sum + probability, 0)).toBeCloseTo(1, 12)
    expect(probabilities[0]).toBeGreaterThan(probabilities[1])
    expect(probabilities[1]).toBeGreaterThan(probabilities[3])
    const gradients = plackettLuceGradients(ratings, 400)
    expect(gradients[0]).toBeGreaterThan(0)
    expect(gradients[gradients.length - 1]).toBeLessThan(0)
    expect(gradients.reduce((sum, gradient) => sum + gradient, 0)).toBeCloseTo(0, 8)
  })
})
