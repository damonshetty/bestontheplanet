import { describe, expect, it } from 'vitest'

import { fold, slugify } from './text'

describe('names', () => {
  it('folds accents so an alias can be searched without them', () => {
    expect(fold('Démo Player A')).toBe('demo player a')
    expect(slugify('Formula 1')).toBe('formula-1')
  })
})
