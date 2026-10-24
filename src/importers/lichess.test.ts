import { describe, expect, it } from 'vitest'

import { parseLichessGame } from './lichess'

describe('Lichess parser', () => {
  it('drafts both players as pending and does not treat the rating as an official input', () => {
    const drafts = parseLichessGame(
      {
        id: 'demo123',
        winner: 'white',
        createdAt: Date.UTC(2026, 9, 2),
        players: {
          white: { user: { name: 'Demo Chess White', id: 'white' }, rating: 2800 },
          black: { user: { name: 'Demo Chess Black', id: 'black' }, rating: 2700 },
        },
      },
      'https://lichess.org/demo123',
    )

    expect(drafts).toHaveLength(2)
    expect(drafts[0]).toMatchObject({
      personName: 'Demo Chess White',
      opponentName: 'Demo Chess Black',
      outcome: 'win',
      status: 'pending',
      eventDate: '2026-10-02',
    })
    expect(drafts[1].outcome).toBe('loss')
    expect(JSON.stringify(drafts)).not.toContain('2800')
  })
})
