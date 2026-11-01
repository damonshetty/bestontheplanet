import { describe, expect, it } from 'vitest'

import { whyRanked, type WhyInput } from './why-ranked'

function input(overrides: Partial<WhyInput> = {}): WhyInput {
  return {
    movement: 0,
    movementLabel: 'unchanged',
    coverage: 1,
    excludedInputs: [],
    resultCount: 8,
    ratingDeviation: 140,
    ratingLow: 1400,
    ratingHigh: 1675,
    rankLow: 1,
    rankHigh: 1,
    components: [],
    results: [],
    ...overrides,
  }
}

describe('whyRanked', () => {
  it('puts strong inputs on the for side and weak inputs on the against side', () => {
    const caseFile = whyRanked(
      input({
        components: [
          { label: 'Site rating', normalised: 82.4 },
          { label: 'Official ranking', normalised: 31 },
          { label: 'Centuries', normalised: null },
        ],
        coverage: 0.8,
        excludedInputs: ['Centuries'],
      }),
    )
    expect(caseFile.forPoints[0]).toContain('Site rating is 82.4')
    expect(caseFile.againstPoints.some((line) => line.includes('Official ranking is 31.0'))).toBe(true)
    expect(caseFile.againstPoints.some((line) => line.includes('Centuries') && line.includes('Nothing was stored as zero'))).toBe(true)
  })

  it('uses wins, losses, movement and a wide deviation without inventing a middle case', () => {
    const climbing = whyRanked(
      input({
        movement: 2,
        movementLabel: 'up',
        ratingDeviation: 40,
        ratingLow: 1600,
        ratingHigh: 1678,
        results: [{ outcome: 'win' }, { outcome: 'win' }, { outcome: 'loss' }],
      }),
    )
    expect(climbing.forPoints.join(' ')).toContain('Up 2 places')
    expect(climbing.forPoints.join(' ')).toContain('2 wins and 1 loss')
    expect(climbing.forPoints.join(' ')).toContain('confidence is high')
    expect(climbing.againstPoints).toEqual(['No listed input is clearly weak against the rest of this pool.'])

    const slipping = whyRanked(
      input({
        movement: -1,
        movementLabel: 'down',
        ratingDeviation: 320,
        resultCount: 2,
        rankLow: 4,
        rankHigh: 7,
        results: [{ outcome: 'loss' }, { outcome: 'loss' }, { outcome: 'win' }],
      }),
    )
    const against = slipping.againstPoints.join(' ')
    expect(against).toContain('Down 1 place')
    expect(against).toContain('1 win and 2 losses')
    expect(against).toContain('short record')
    expect(against).toContain('confidence is low')
    expect(against).toContain('4–7')
    expect(slipping.forPoints).toEqual(['No listed input is clearly strong against the rest of this pool.'])
  })

  it('leaves a fair deviation out of both columns', () => {
    const even = whyRanked(input({ ratingDeviation: 140, results: [{ outcome: 'win' }, { outcome: 'loss' }] }))
    const text = [...even.forPoints, ...even.againstPoints].join(' ')
    expect(text).not.toContain('confidence')
    expect(text).not.toContain('win')
  })
})
