import { describe, expect, it } from 'vitest'

import { FORECASTS } from './public'
import { toResultRows, unscoredDrawIds, type LockedForecast } from './results-table'
import { trackCopy, type TrackLock } from './track-copy'
import { loadTestDrawRecords } from './unscored-draws'

function lock(partial: Partial<TrackLock> & Pick<TrackLock, 'id' | 'startsAt'>): TrackLock {
  return {
    sport: 'cricket',
    lockedAt: '2026-10-25T10:00:00.000Z',
    model: 'cricket-0.2.0-draft',
    fixtureCredit: 'Wikipedia, CC BY-SA 4.0.',
    fixtureCheckedOn: '2026-10-25',
    evaluation: null,
    ...partial,
  }
}

describe('track record copy', () => {
  it('counts a month from the rows and does not say it is unscored when some are scored', () => {
    const copy = trackCopy(
      [
        lock({ id: 'a', startsAt: '2026-12-01T00:00:00.000Z', evaluation: { correct: true } }),
        lock({ id: 'b', startsAt: '2026-12-02T00:00:00.000Z' }),
        lock({ id: 'draw', startsAt: '2026-11-05T00:00:00.000Z' }),
      ],
      new Set(['draw']),
      null,
    )
    expect(copy.locked).toBe(3)
    expect(copy.scored).toBe(1)
    expect(copy.months).toContain('December 2026, 2 locked and 1 scored')
    expect(copy.months).not.toMatch(/not been scored yet/i)
    expect(copy.months).not.toMatch(/have not been scored/i)
    expect(copy.draws).toBe('1 drawn Test is not scored, because this model has no draw term.')
    expect(copy.inventory).toContain('all cricket')
    expect(copy.inventory).not.toMatch(/men’s international/)
    expect(copy.chess).toBeNull()
  })

  it('reports locked chess from the rows instead of a fixed “none locked” line', () => {
    const copy = trackCopy(
      [
        lock({
          id: 'game',
          sport: 'chess',
          startsAt: '2026-12-07T14:00:00.000Z',
          lockedAt: '2026-12-07T05:00:00.000Z',
          model: 'chess-0.3.0-draft',
          fixtureCredit: 'Lichess data, CC0.',
          fixtureCheckedOn: '2026-12-07',
        }),
      ],
      new Set(),
      { id: 'chess-0.3.0-draft', promotedAt: '2026-11-01T03:18:55.962Z' },
    )
    expect(copy.chess).toContain('chess-0.3.0-draft')
    expect(copy.chess).toContain('1 chess game is locked')
    expect(copy.chess).toContain('None has been scored')
    expect(copy.chess).not.toMatch(/No chess game has been locked/)
    expect(copy.inventory).toContain('There is 1 locked forecast, all chess')
    expect(copy.sources).toContain('Lichess data, CC0.')
    expect(copy.sources).not.toContain('..')
  })

  it('follows the published track, including December scores and locked chess', () => {
    const locked = FORECASTS.locked
    const forecasts = locked as unknown as LockedForecast[]
    const drawn = unscoredDrawIds(forecasts, loadTestDrawRecords())
    const champion = FORECASTS.models.find((model) => model.sport === 'chess' && model.role === 'champion')
    const copy = trackCopy(
      locked,
      drawn,
      champion ? { id: champion.id, promotedAt: champion.promotedAt } : null,
    )
    const rows = toResultRows(forecasts, drawn)
    const december = locked.filter((item) => item.startsAt.slice(0, 7) === '2026-12' || item.startsAt.slice(0, 10).startsWith('2026-12'))
    const decemberScored = december.filter((item) => item.evaluation != null).length
    expect(decemberScored).toBeGreaterThan(0)
    expect(copy.months).toContain(`December 2026, ${december.length.toLocaleString('en-GB')} locked and ${decemberScored.toLocaleString('en-GB')} scored`)
    expect(copy.months).not.toMatch(/December fixtures have not been scored/)
    expect(copy.inventory).not.toMatch(/all men’s international cricket/)
    expect(copy.chess).not.toMatch(/No chess game has been locked/)
    expect(copy.chess).not.toMatch(/no pairing was pre-registered/i)
    const chess = locked.filter((item) => item.sport === 'chess')
    expect(chess.length).toBeGreaterThan(0)
    expect(copy.chess).toContain(`${chess.length.toLocaleString('en-GB')} chess games are locked`)
    expect(copy.scored).toBe(rows.filter((row) => row.correct != null).length)
    expect(copy.draws).toContain(`${drawn.size.toLocaleString('en-GB')} drawn Tests`)
    const text = `${copy.inventory} ${copy.sources} ${copy.months} ${copy.draws} ${copy.chess}`
    expect(text).not.toMatch(/1 Dec 2026 Cricsheet file/)
    expect(text).not.toMatch(/two New Zealand/)
  })
})
