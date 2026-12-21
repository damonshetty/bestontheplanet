import { describe, expect, it } from 'vitest'

import { parseClosingCsv, parseCsv } from './parse'

describe('closing-price CSV', () => {
  it('keeps quoted commas inside a field', () => {
    expect(parseCsv('a,"b,c",d\n')).toEqual([['a', 'b,c', 'd']])
  })

  it('reads one men’s ODI and rejects a short book and a blank probability', () => {
    const csv = [
      'date_utc,week,home_team,away_team,home_no_vig_close_prob,home_won,home_score,away_score,n_books,format,gender,toss_winner',
      '2024-01-02,1,India,England,0.6000,1,,,5,One-day internationals (ODI),Men,India',
      '2024-01-03,1,India,England,0.6000,1,,,2,One-day internationals (ODI),Men,India',
      '2024-01-04,1,India,England,,1,,,5,One-day internationals (ODI),Men,India',
      '2024-06-01,1,Oval Invincibles,Manchester Originals,0.5400,0,,,8,The Hundred (men),Men,',
    ].join('\n')
    const parsed = parseClosingCsv(csv)
    expect(parsed.tallies.dataRows).toBe(4)
    expect(parsed.tallies.rejected).toEqual({ 'books-below-3': 1, 'bad-probability': 1 })
    expect(parsed.rows).toHaveLength(2)
    expect(parsed.rows[0]).toMatchObject({
      date: '2024-01-02',
      listedTeam: 'India',
      otherTeam: 'England',
      listedProbability: 0.6,
      listedWon: true,
      books: 5,
      format: 'odi',
      gender: 'Men',
    })
    expect(parsed.rows[1].format).toBeNull()
    expect(parsed.rows[1].formatLabel).toBe('The Hundred (men)')
  })
})
