import { describe, expect, it } from 'vitest'

import { EXAMPLE_CONFIG_TEMPLATE, officialSourceProblem, parseProposal, sourceKind } from './proposal'

function form(over: Record<string, string | string[]> = {}): FormData {
  const f = new FormData()
  const base: Record<string, string | string[]> = {
    name: 'Squash (PSA)',
    whyRankable: 'Head-to-head matches with published scores; the PSA posts every tour result and a world ranking.',
    officialSource: ['https://www.psasquashtour.com/rankings/'],
    exampleConfig: JSON.stringify(EXAMPLE_CONFIG_TEMPLATE),
    contributorName: 'Dee',
    contributorEmail: 'Dee@Example.org',
    adultConfirmed: 'yes',
    ...over,
  }
  for (const [k, v] of Object.entries(base)) for (const one of Array.isArray(v) ? v : [v]) f.append(k, one)
  return f
}

describe('propose a category', () => {
  it('accepts a proposal with an official source and a valid config, forced to draft', () => {
    const { input, errors } = parseProposal(form({ exampleConfig: JSON.stringify({ ...EXAMPLE_CONFIG_TEMPLATE, status: 'published' }) }))
    expect(errors).toEqual({})
    expect(input?.exampleConfig.status).toBe('draft')
    expect(input?.contributorEmail).toBe('dee@example.org')
  })
  it('requires at least one official https source', () => {
    expect(parseProposal(form({ officialSource: [] })).errors.officialSources).toMatch(/official source is required/)
    expect(parseProposal(form({ officialSource: ['http://psa.com/x'] })).errors.officialSources).toMatch(/https/)
  })
  it('rejects wikis and social sites as official sources', () => {
    expect(officialSourceProblem('https://en.wikipedia.org/wiki/Squash')).toMatch(/not an official source/)
    expect(officialSourceProblem('https://www.reddit.com/r/squash')).toMatch(/not an official source/)
    expect(officialSourceProblem('https://www.psasquashtour.com/')).toBeNull()
  })
  it('requires an example config that the scoring engine can parse', () => {
    expect(parseProposal(form({ exampleConfig: '' })).errors.exampleConfig).toMatch(/Example config/)
    expect(parseProposal(form({ exampleConfig: '{"version":"x"}' })).errors.exampleConfig).toMatch(/input/)
    expect(parseProposal(form({ exampleConfig: '[1]' })).errors.exampleConfig).toMatch(/JSON object/)
  })
  it('requires 18+', () => {
    expect(parseProposal(form({ adultConfirmed: '' })).errors.adultConfirmed).toBeTruthy()
  })
})

describe('source rules (review round 2)', () => {
  it('blocks aggregators, list sites and SEO farms', () => {
    expect(officialSourceProblem('https://www.flashscore.co.uk/squash/')).toMatch(/collects results/)
    expect(officialSourceProblem('https://www.sofascore.com/x')).toMatch(/collects results/)
    expect(officialSourceProblem('https://www.ranker.com/list/best-squash-players')).toMatch(/opinion lists/)
    expect(officialSourceProblem('https://www.sportskeeda.com/squash')).toMatch(/opinion lists/)
    expect(officialSourceProblem('https://someblog.example/top-10-squash-players-ever')).toMatch(/top N/)
    expect(officialSourceProblem('https://squash.fandom.com/wiki/PSA')).toMatch(/not an official/)
  })
  it('allows official bodies, federations and record keepers, even on list-like paths', () => {
    expect(officialSourceProblem('https://www.worldsquash.org/rankings/')).toBeNull()
    expect(officialSourceProblem('https://worldathletics.org/records/toplists/sprints/100-metres')).toBeNull()
    expect(officialSourceProblem('https://www.guinnessworldrecords.com/world-records/top-10-fastest')).toBeNull()
    expect(officialSourceProblem('https://www.sport.gov.uk/results')).toBeNull()
    expect(sourceKind('https://www.fide.com/ratings')).toBe('known-official')
  })
  it("allows the subject's own site, marked for a moderator check", () => {
    expect(officialSourceProblem('https://www.examplechampion.com/results')).toBeNull()
    expect(sourceKind('https://www.examplechampion.com/results')).toBe('other-check')
  })
})
