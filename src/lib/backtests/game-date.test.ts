import { describe, expect, it } from 'vitest'

import { chooseGameDate } from './game-date'

describe('chooseGameDate', () => {
  it('keeps a per-game UTCDate when rounds do not share one stamp', () => {
    expect(
      chooseGameDate({
        dateTag: '2024-04-04',
        utcDateTag: '2024-04-04',
        roundStartsOn: '2024-04-04',
        tagSharedByDifferentRoundStarts: false,
        tagOutsideTour: false,
      }),
    ).toEqual({ eventDate: '2024-04-04', method: 'pgn-utc-date' })
  })

  it('replaces an event stamp with the broadcast round start', () => {
    expect(
      chooseGameDate({
        dateTag: '2026-05-24',
        utcDateTag: '2026-05-24',
        roundStartsOn: '2026-06-05',
        tagSharedByDifferentRoundStarts: true,
        tagOutsideTour: true,
      }),
    ).toEqual({ eventDate: '2026-06-05', method: 'broadcast-round-start' })
  })

  it('uses the round start when the PGN stamp is outside the broadcast dates', () => {
    expect(
      chooseGameDate({
        dateTag: '2026-08-04',
        utcDateTag: null,
        roundStartsOn: '2026-08-18',
        tagSharedByDifferentRoundStarts: false,
        tagOutsideTour: true,
      }).eventDate,
    ).toBe('2026-08-18')
  })
})
