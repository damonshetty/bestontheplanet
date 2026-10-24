import { describe, expect, it } from 'vitest'

import { parseCricsheetMatch } from './cricsheet'
import { CRICSHEET_CREDIT } from './policy'

describe('Cricsheet parser', () => {
  it('turns batting deliveries into pending drafts and keeps the ODC-By credit', () => {
    const drafts = parseCricsheetMatch(
      {
        info: {
          dates: ['2026-08-01'],
          event: { name: 'Demo Series' },
          teams: ['Demo XI', 'Sample XI'],
        },
        innings: [
          {
            team: 'Demo XI',
            overs: [
              {
                over: 0,
                deliveries: [
                  { batter: 'Demo Batter A', bowler: 'Demo Bowler C', runs: { batter: 4, extras: 0, total: 4 } },
                  { batter: 'Demo Batter A', bowler: 'Demo Bowler C', runs: { batter: 1, extras: 0, total: 1 } },
                  { batter: 'Demo Batter B', bowler: 'Demo Bowler C', runs: { batter: 6, extras: 0, total: 6 } },
                ],
              },
            ],
          },
        ],
      },
      'https://cricsheet.org/downloads/demo.json',
    )

    expect(drafts.map((draft) => [draft.personName, draft.score, draft.position, draft.status])).toEqual([
      ['Demo Batter B', 6, 1, 'pending'],
      ['Demo Batter A', 5, 2, 'pending'],
    ])
    expect(drafts[0].credit).toBe(CRICSHEET_CREDIT)
    expect(drafts.every((draft) => draft.status === 'pending')).toBe(true)
  })
})
