import { describe, expect, it } from 'vitest'

import { pngCaption, pngFilename } from './png'

describe('chart png', () => {
  it('brands a fictional chart and a logged chart differently', () => {
    expect(pngCaption({ title: 'Top 10 rank race', demo: true })).toEqual([
      'Best on the Planet',
      'Top 10 rank race',
      'Fictional demonstration',
      'bestontheplanet.org',
    ])
    expect(pngCaption({ title: 'Calibration', demo: false })[2]).toBe('From logged results')
    expect(pngFilename('Form calendar')).toBe('best-on-the-planet-form-calendar.png')
    expect(pngFilename('A & B')).toBe('best-on-the-planet-a-b.png')
  })
})
