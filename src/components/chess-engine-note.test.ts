import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { describe, expect, it } from 'vitest'

import { ChessEngineNote } from '@/components/chess-engine-note'

describe('chess engine note', () => {
  it('explains Lichess ratings, recency decay, and the three chess probabilities', () => {
    const html = renderToStaticMarkup(createElement(ChessEngineNote))
    const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
    expect(html).toContain('forecast-engine-note')
    expect(text).toContain('How the chess ratings work')
    expect(text).toContain('classical Lichess game history')
    expect(text).toContain('FIDE Elo is kept only as a separate benchmark')
    expect(text).toContain('Elo-style core with recency decay')
    expect(text).toContain('6-month half-life, K=24')
    expect(text).toContain('recent form weighs more heavily')
    expect(text).toContain('White win, draw, and Black win probabilities')
    expect(text).toContain('Davidson draw curve')
    expect(text).toContain('White first-move adjustment')
  })
})
