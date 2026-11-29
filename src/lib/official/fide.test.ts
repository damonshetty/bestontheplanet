import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { HeroCard } from '../../components/hero-card'
import type { BoardRow } from '../data'
import { toStudyResults, studyPeople } from '../backtests/dataset'
import { scoreCategory } from '../scoring/engine'
import type { BacktestRecord } from '../backtests/types'
import { officialSample, replayRatings } from '../scoring/replay'
import type { EngineResult } from '../scoring/types'
import { categoryCopy, methods } from '../../seed/methods'
import { chessLeaderKicker, chessLeaderOfficial, fideListLabel, fidePlayer, fideRatingInput, fideStandardList } from './fide'

const AS_OF = '2026-11-29'

function leader(name: string): BoardRow {
  return {
    personId: 1,
    personCode: 'BOTP-TEST',
    name,
    slug: 'magnus-carlsen',
    isDemo: false,
    rank: 1,
    score: 80,
    movement: null,
    movementLabel: 'new',
    resultCount: 10,
    coverage: 1,
    excludedInputs: [],
    elo: 1600,
    ratingDeviation: 80,
    ratingLow: 1440,
    ratingHigh: 1760,
    rankLow: 1,
    rankHigh: 1,
    lastResultDate: '2026-06-05',
    components: [],
    nationality: 'Norway',
    age: 35,
    form: [70, 75, 80],
  }
}

describe('FIDE standard list', () => {
  it('records the November 2026 list and Carlsen as 2823, rank 1', () => {
    const list = fideStandardList()
    expect(list.listMonth).toBe('2026-11')
    expect(list.publishedOn).toBe('2026-11-28')
    expect(list.ratingColumn).toBe('NOV26')
    expect(list.sourceUrl).toBe('https://ratings.fide.com/download/standard_rating_list.zip')
    expect(list.sourcePage).toBe('https://ratings.fide.com/download_lists.phtml')
    expect(list.unmatched).toEqual([])
    expect(fideListLabel(list.listMonth)).toBe('November 2026')
    const carlsen = fidePlayer('Carlsen, Magnus')
    expect(carlsen).toMatchObject({ fideId: '1503014', rating: 2823, rank: 1, input: 82.3, match: 'pgn-fide-id' })
    expect(fideRatingInput(2823)).toBe(82.3)
    expect(fideRatingInput(2000)).toBe(0)
  })

  it('fills the official-rating input for every ranked player, including the player who was Black', () => {
    const dataset = JSON.parse(readFileSync(path.resolve('data/backtests/chess.json'), 'utf8')) as { records: BacktestRecord[] }
    const people = studyPeople(dataset.records)
    const officialByPerson: Record<string, number> = {}
    for (const person of people) {
      const row = fidePlayer(person.id)
      if (row) officialByPerson[person.id] = row.input
    }
    const scored = scoreCategory(
      { config: methods.chess, people, results: toStudyResults(dataset.records), asOf: AS_OF, officialByPerson },
      { rankBands: false },
    )
    expect(scored.ranked.length).toBeGreaterThan(0)
    for (const row of scored.ranked) {
      const official = row.components.find((component) => component.key === 'official')
      expect(official?.raw, row.personId).not.toBeNull()
      expect(fidePlayer(row.personId)?.rating).toEqual(expect.any(Number))
      expect(row.excludedInputs).not.toContain('Current official classical rating')
    }
    const carlsen = scored.ranked.find((row) => row.personId === 'Carlsen, Magnus')
    expect(carlsen?.recentResultCount).toBeGreaterThan(0)

    const black: EngineResult = {
      id: 'g',
      personId: 'Carlsen, Magnus',
      opponentId: 'Firouzja, Alireza',
      eventId: 'round',
      eventDate: '2026-06-05',
      eventTier: 5,
      outcome: 'win',
      status: 'verified',
      secondSourceUrl: 'https://lichess.org/broadcast/example',
    }
    const replay = replayRatings(methods.chess, [black], AS_OF, {
      'Carlsen, Magnus': 82.3,
      'Firouzja, Alireza': 75.7,
    })
    expect(replay.byPerson.get('Firouzja, Alireza')?.[0].official).toBe(75.7)
    expect(officialSample('Firouzja, Alireza', undefined, { 'Firouzja, Alireza': 75.7 })).toBe(75.7)
  })
})

describe('chess number-one card', () => {
  it('shows the draft form rank beside the FIDE rank and drops the demonstration line', () => {
    expect(categoryCopy.chess.summary).not.toContain('Demonstration names only')
    expect(chessLeaderKicker(1, 1)).toBe('Draft form No. 1 · FIDE No. 1 · Chess')
    const official = chessLeaderOfficial('Carlsen, Magnus')
    expect(official?.rank).toBe(1)
    const html = renderToStaticMarkup(
      createElement(HeroCard, {
        leader: leader('Carlsen, Magnus'),
        categorySlug: 'chess',
        categoryName: 'Chess',
        official,
      }),
    )
    expect(html).toContain('Draft form No. 1 · FIDE No. 1 · Chess')
    expect(html).toContain('FIDE standard 2823')
    expect(html).toContain('November 2026')
    expect(html).toContain('https://ratings.fide.com/download_lists.phtml')
    expect(html).not.toContain('Demonstration names only')
  })
})
