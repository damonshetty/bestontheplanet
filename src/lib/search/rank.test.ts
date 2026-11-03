import { describe, expect, it } from 'vitest'

import { damerauLevenshtein, normaliseSearch, rankSearch, type CatalogueEntry } from './rank'

function entry(partial: Partial<CatalogueEntry> & Pick<CatalogueEntry, 'title'>): CatalogueEntry {
  return {
    id: partial.id ?? partial.title,
    kind: partial.kind ?? 'player',
    title: partial.title,
    href: partial.href ?? '/snooker/someone',
    aliases: partial.aliases ?? [],
    nationality: partial.nationality ?? null,
    sport: partial.sport ?? 'Snooker',
    isDemo: partial.isDemo ?? true,
    detail: partial.detail ?? 'active',
  }
}

describe('normaliseSearch', () => {
  it('folds accents and drops apostrophes', () => {
    expect(normaliseSearch("Démo O'Sullivan")).toBe('demo osullivan')
    expect(normaliseSearch('  CRICKET  ')).toBe('cricket')
  })
})

describe('damerauLevenshtein', () => {
  it('counts an adjacent transposition as one edit', () => {
    expect(damerauLevenshtein('crikcet', 'cricket')).toBe(1)
    expect(damerauLevenshtein('osullvan', 'osullivan')).toBe(1)
  })
})

describe('rankSearch', () => {
  const ronnie = entry({
    title: "Ronnie O'Sullivan",
    aliases: ['The Rocket'],
    nationality: 'England',
    sport: 'Snooker',
    isDemo: false,
  })
  const judd = entry({
    title: 'Judd Trump',
    nationality: 'England',
    sport: 'Snooker',
    isDemo: false,
  })
  const snooker = entry({
    id: 'ranking:snooker',
    kind: 'sport',
    title: 'Snooker',
    href: '/snooker',
    sport: 'Snooker',
    detail: 'Ranking',
    aliases: [],
    nationality: null,
  })
  const masters = entry({
    id: 'event:demo-masters',
    kind: 'event',
    title: 'Demo Masters',
    href: '/snooker#event-demo-masters',
    sport: 'Snooker',
    detail: '2026-09-12',
  })
  const playerA = entry({ title: 'Demo Player A', aliases: ['Démo Player A', 'The Baize'], nationality: 'England' })
  const chessA = entry({
    title: 'Demo Chess Player A',
    href: '/chess/demo-chess-player-a',
    sport: 'Chess',
    aliases: ['The Exchange'],
    nationality: 'Norway',
  })
  const wales = entry({ title: 'Demo Player C', nationality: 'Wales', aliases: [] })
  const arrow = entry({
    title: 'Demo Arrow A',
    href: '/darts/demo-arrow-a',
    sport: 'Darts',
    aliases: ['Double Top'],
    nationality: 'England',
  })

  it('matches a one-letter typo in Ronnie O’Sullvan and ignores a different player', () => {
    const hits = rankSearch("Ronnie O'Sullvan", [judd, ronnie])
    expect(hits[0]?.entry.title).toBe("Ronnie O'Sullivan")
    expect(hits.map((hit) => hit.entry.title)).not.toContain('Judd Trump')
  })

  it('matches the nickname and an accented alias', () => {
    expect(rankSearch('the rocket', [ronnie, judd])[0]?.entry.title).toBe("Ronnie O'Sullivan")
    expect(rankSearch('demo', [playerA])[0]?.entry.title).toBe('Demo Player A')
    expect(rankSearch('Démo Player', [playerA])[0]?.entry.title).toBe('Demo Player A')
    expect(rankSearch('double top', [arrow, playerA])[0]?.entry.title).toBe('Demo Arrow A')
    expect(rankSearch('Doubel Top', [arrow, playerA])[0]?.matchedOn).toBe('nickname')
  })

  it('ranks a tighter name above a longer title that only shares some tokens', () => {
    const hits = rankSearch('Demmo Plyer', [chessA, playerA])
    expect(hits[0]?.entry.title).toBe('Demo Player A')
    expect(hits.map((hit) => hit.entry.title)).toContain('Demo Chess Player A')
  })

  it('puts the sport page ahead of players and events in that sport', () => {
    const hits = rankSearch('snooker', [playerA, masters, snooker])
    expect(hits[0]?.entry.kind).toBe('sport')
    expect(hits[0]?.entry.href).toBe('/snooker')
  })

  it('searches nationality and sport on the player', () => {
    const byCountry = rankSearch('wales', [wales, playerA, snooker])
    expect(byCountry.map((hit) => hit.entry.title)).toContain('Demo Player C')
    expect(byCountry.find((hit) => hit.entry.title === 'Demo Player C')?.matchedOn).toBe('country')
    expect(byCountry.map((hit) => hit.entry.title)).not.toContain('Demo Player A')
    const bySport = rankSearch('chess', [chessA, playerA])
    expect(bySport[0]?.entry.title).toBe('Demo Chess Player A')
  })

  it('finds a site page by its name and an alias', () => {
    const quizzes = entry({
      id: 'page:quizzes',
      kind: 'page',
      title: 'Quizzes',
      href: '/quizzes',
      sport: null,
      nationality: null,
      aliases: ['quiz'],
      detail: 'Easy, medium and hard',
    })
    expect(rankSearch('quizzes', [playerA, quizzes])[0]?.entry.href).toBe('/quizzes')
    expect(rankSearch('quiz', [playerA, quizzes])[0]?.entry.kind).toBe('page')
  })

  it('returns nothing for a blank or unrelated query', () => {
    expect(rankSearch('', [playerA])).toEqual([])
    expect(rankSearch('a', [playerA])).toEqual([])
    expect(rankSearch('zzzzqq', [playerA, snooker, ronnie])).toEqual([])
  })

  it('ranks a nearer typo above a more distant one', () => {
    const near = entry({ title: 'Cricket', kind: 'sport', href: '/cricket', sport: 'Cricket', detail: 'Ranking' })
    const far = entry({ title: 'Croquet Club', kind: 'sport', href: '/croquet', sport: 'Croquet', detail: 'Ranking' })
    const hits = rankSearch('crikcet', [far, near])
    expect(hits[0]?.entry.title).toBe('Cricket')
  })
})
