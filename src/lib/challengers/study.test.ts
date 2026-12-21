import { describe, expect, it } from 'vitest'

import { logLoss } from '../predictions/metrics'
import { scoreStudy, trainBinary, type FeatureRow } from './study'

function row(partial: Pick<FeatureRow, 'id' | 'date' | 'gap' | 'home' | 'actual'> & Partial<FeatureRow>): FeatureRow {
  const sideA = partial.sideA ?? 'A'
  const sideB = partial.sideB ?? 'B'
  return {
    sport: 'cricket',
    format: 't20',
    sideA,
    sideB,
    champion: partial.actual === 0 ? [0.8, 0.2] : [0.2, 0.8],
    outcomeIds: [sideA, sideB],
    ...partial,
  }
}

describe('challenger study', () => {
  it('ignores held-out labels when it fits', () => {
    const rows = [
      row({ id: '1', date: '2024-01-01', gap: 1, home: 1, actual: 1 }),
      row({ id: '2', date: '2024-01-02', gap: 1, home: 0, actual: 1 }),
      row({ id: '3', date: '2024-01-03', gap: -1, home: -1, actual: 0 }),
      row({ id: '4', date: '2024-01-04', gap: -1, home: 0, actual: 0 }),
      row({ id: '5', date: '2024-06-01', gap: 1, home: 1, actual: 0 }),
      row({ id: '6', date: '2024-06-02', gap: -1, home: -1, actual: 1 }),
    ]
    const first = scoreStudy({
      sport: 'cricket',
      championId: 'cricket-0.2.0-draft',
      championVersion: '0.2.0-draft',
      rows,
      trainThrough: '2024-03-01',
      testFrom: '2024-06-01',
      features: 'gap and home',
    })
    const flipped = rows.map((entry) => (entry.date >= '2024-06-01' ? { ...entry, actual: entry.actual === 1 ? 0 : 1 } : entry))
    const second = scoreStudy({
      sport: 'cricket',
      championId: 'cricket-0.2.0-draft',
      championVersion: '0.2.0-draft',
      rows: flipped,
      trainThrough: '2024-03-01',
      testFrom: '2024-06-01',
      features: 'gap and home',
    })
    expect(first.model.fit.coefficients).toEqual(second.model.fit.coefficients)
    expect(first.study.testN).toBe(2)
    expect(first.study.trainN).toBe(4)
    expect(first.scored.map((entry) => entry.logistic)).toEqual(second.scored.map((entry) => entry.logistic))
    expect(first.study.models.map((model) => model.id)).toEqual([
      'cricket-0.2.0-draft',
      'logistic-rating-gap',
      'gbdt-softmax',
      'glicko-2',
      'ordered-logit',
      'mlp-hidden',
      'random-forest',
      'coin-flip',
    ])
    for (const id of ['gbdt-softmax', 'ordered-logit', 'mlp-hidden', 'random-forest'] as const) {
      expect(first.scored.map((entry) => entry.extras[id])).toEqual(second.scored.map((entry) => entry.extras[id]))
    }
  })

  it('keeps home only when earlier matches support it', () => {
    const supportive: FeatureRow[] = []
    for (let index = 0; index < 40; index += 1) {
      supportive.push(row({ id: `h${index}`, date: `2024-01-${String((index % 28) + 1).padStart(2, '0')}`, gap: 0, home: 1, actual: 0 }))
      supportive.push(row({ id: `a${index}`, date: `2024-02-${String((index % 28) + 1).padStart(2, '0')}`, gap: 0, home: -1, actual: 1 }))
    }
    expect(trainBinary(supportive).homeUsed).toBe(true)
    const neutral = supportive.map((entry) => ({ ...entry, home: 0 }))
    expect(trainBinary(neutral).homeUsed).toBe(false)
  })

  it('scores the coin flip at ln 2 on the same held-out rows as the champion', () => {
    const rows = [
      row({ id: '1', date: '2024-01-01', gap: 0.2, home: 0, actual: 1 }),
      row({ id: '2', date: '2024-01-02', gap: -0.2, home: 0, actual: 0 }),
      row({ id: '3', date: '2024-08-01', gap: 0.5, home: 1, actual: 1, format: 'odi' }),
      row({ id: '4', date: '2024-08-02', gap: -0.4, home: -1, actual: 0, format: 'test' }),
    ]
    const { study } = scoreStudy({
      sport: 'cricket',
      championId: 'cricket-0.2.0-draft',
      championVersion: '0.2.0-draft',
      rows,
      trainThrough: '2024-06-01',
      testFrom: '2024-08-01',
      features: 'gap',
    })
    const coin = study.models.find((model) => model.id === 'coin-flip')
    const champion = study.models.find((model) => model.role === 'champion')
    expect(coin?.overall.n).toBe(champion?.overall.n)
    expect(coin?.overall.logLoss).toBeCloseTo(logLoss([0.5, 0.5], 0), 10)
    expect(coin?.overall.brier).toBeCloseTo(0.5, 10)
    expect(coin?.overall.accuracy).toBe(0)
    expect(coin?.beatsChampionBy001).toBe(false)
    expect(study.models.every((model) => model.overall.n === 2)).toBe(true)
  })
})
