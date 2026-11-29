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
import { people } from '../../seed/catalogue'
import { categoryCopy, methods } from '../../seed/methods'
import {
  chessLeaderOfficial,
  chessRankLabels,
  fideListLabel,
  fidePlayer,
  fideRatingInput,
  fideStandardList,
  logNameOnlyFideMatches,
  nameTokens,
  resolveFideMatch,
  type FideListRow,
} from './fide'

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
    expect(list.nameOnly).toHaveLength(11)
    expect(fideListLabel(list.listMonth)).toBe('November 2026')
    const carlsen = fidePlayer('Carlsen, Magnus')
    expect(carlsen).toMatchObject({ fideId: '1503014', rating: 2823, rank: 1, input: 82.3, match: 'pgn-fide-id' })
    expect(list.pgnIds['Carlsen, Magnus']).toBe('1503014')
    expect(list.byId['1503014']?.fideName).toBe('Carlsen, Magnus')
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

  it('uses the PGN FIDE ID, including an inactive variant spelling, and never a namesake', () => {
    const byId: Record<string, FideListRow> = {
      '35042025': { fideId: '35042025', fideName: 'Aditya Mittal', federation: 'IND', rating: 2616, rank: 140, inactive: false, input: 61.6 },
      '45061807': { fideId: '45061807', fideName: 'Aditya Mittal', federation: 'IND', rating: 1695, rank: null, inactive: true, input: 0 },
      '25002767': { fideId: '25002767', fideName: 'Iniyan, Pa', federation: 'IND', rating: 2581, rank: 200, inactive: true, input: 58.1 },
      '429075181': { fideId: '429075181', fideName: 'Iniyan P', federation: 'IND', rating: 1440, rank: null, inactive: false, input: 0 },
    }
    const idsByToken: Record<string, string[]> = {
      [nameTokens('Aditya Mittal')]: ['35042025', '45061807'],
      [nameTokens('Iniyan, P')]: ['429075181'],
    }
    const byIdMatch = resolveFideMatch({ name: 'Aditya Mittal', fideId: '35042025', byId, idsByToken })
    expect(byIdMatch.ok && byIdMatch.player.rating).toBe(2616)
    const inactiveVariant = resolveFideMatch({ name: 'Iniyan, P', fideId: '25002767', byId, idsByToken })
    expect(inactiveVariant.ok && inactiveVariant.player).toMatchObject({ fideName: 'Iniyan, Pa', rating: 2581, inactive: true })
    const stored = fidePlayer('Aditya Mittal')
    expect(stored).toMatchObject({ fideId: '35042025', rating: 2616, match: 'pgn-fide-id' })
    expect(fidePlayer('Jones, Gawain C B')).toMatchObject({ fideId: '409561', fideName: 'Maroroa Jones, Gawain C B', match: 'pgn-fide-id' })
    expect(fidePlayer('Svidler, Peter')?.inactive).toBe(true)
  })

  it('logs the eleven names that had no PGN ID and refuses demonstration names', () => {
    const lines = logNameOnlyFideMatches(() => undefined)
    expect(lines).toHaveLength(11)
    expect(lines.join('\n')).toContain('Hans Moke Niemann')
    expect(lines.join('\n')).toContain('D Gukesh')
    expect(lines.join('\n')).not.toContain('Carlsen, Magnus')
    for (const person of people) {
      expect(fidePlayer(person.name), person.name).toBeNull()
      expect(JSON.stringify(fideStandardList())).not.toContain(person.name)
    }
  })
})

describe('chess number-one card', () => {
  it('labels Praggnanandhaa as this site\'s draft form 1 and FIDE world rank 7', () => {
    expect(categoryCopy.chess.summary).not.toContain('Demonstration names only')
    const official = chessLeaderOfficial('Praggnanandhaa R')
    expect(official).toMatchObject({ rank: 7, rating: 2763, listLabel: 'November 2026' })
    expect(chessRankLabels(1, 7, 'November 2026')).toEqual({
      form: "This site's draft form rank: 1",
      official: 'Official FIDE world rank: 7 (November 2026 standard list)',
    })
    const row = leader('Praggnanandhaa R')
    row.slug = 'praggnanandhaa-r'
    row.nationality = 'India'
    row.score = 93.11
    const html = renderToStaticMarkup(
      createElement(HeroCard, {
        leader: row,
        categorySlug: 'chess',
        categoryName: 'Chess',
        official,
      }),
    )
    expect(html).toContain('draft form rank: 1')
    expect(html).toContain('Official FIDE world rank: 7 (November 2026 standard list)')
    expect(html).toContain('class="form-rank"')
    expect(html).toContain('class="official-rank"')
    expect(html).not.toContain('>No. 7<')
    expect(html).not.toContain('FIDE No.')
    expect(html).toContain('<figcaption>Initials of Praggnanandhaa R</figcaption>')
    expect(html).not.toContain('Plate')
    expect(html).toContain('https://ratings.fide.com/download_lists.phtml')
    expect(html).not.toContain('Demonstration names only')
  })
})
