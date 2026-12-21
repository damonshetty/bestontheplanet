import { describe, expect, it } from 'vitest'

import { rankingProvenance, readSources } from './provenance'

const method = { name: 'Chess form', slug: 'chess-form-0-3-0', versionLabel: '0.3.0-draft' }
const sources = [
  { name: 'Cricsheet', url: 'https://cricsheet.org/', licence: 'Open Data Commons Attribution License (ODC-By)', role: 'primary' },
  { name: 'Lichess', url: 'https://lichess.org/', licence: 'CC0', role: 'licensed' },
  { name: 123, licence: 'CC0' },
]

describe('readSources', () => {
  it('drops the demonstration ledger and does not leave a separator', () => {
    const kept = readSources([
      {
        name: 'Demonstration ledger',
        url: 'https://example.com/demo',
        licence: 'Fictional. Not a real source.',
        role: 'demonstration',
      },
      {
        name: 'Cricsheet',
        url: 'https://cricsheet.org/',
        licence: 'Open Data Commons Attribution License (ODC-By)',
        role: 'lead',
      },
      {
        name: 'Wikidata',
        url: 'https://www.wikidata.org/',
        licence: 'CC0',
        role: 'lead',
      },
    ])
    const text = kept.map((source) => `${source.name} · ${source.licence}`).join('\n')
    expect(text).toBe('Cricsheet · Open Data Commons Attribution License (ODC-By)\nWikidata · CC0')
    expect(text).not.toContain('Demonstration ledger')
    expect(text).not.toContain('example.com/demo')
    expect(text).not.toContain('demonstration source')
    expect(kept.map((source) => source.url)).toEqual(['https://cricsheet.org/', 'https://www.wikidata.org/'])
  })

  it('drops a renamed row that still points at example.com/demo', () => {
    expect(
      readSources([
        { name: 'Match card', url: 'https://example.com/demo/cricket/demo-match', licence: 'Fictional.', role: 'lead' },
        { name: 'Lichess', url: 'https://lichess.org/api', licence: 'CC0', role: 'lead' },
      ]),
    ).toEqual([{ name: 'Lichess', url: 'https://lichess.org/api', licence: 'CC0', role: 'lead' }])
  })

  it('keeps named sources that have a licence, and drops incomplete rows', () => {
    expect(readSources(sources)).toEqual([
      { name: 'Cricsheet', url: 'https://cricsheet.org/', licence: 'Open Data Commons Attribution License (ODC-By)', role: 'primary' },
      { name: 'Lichess', url: 'https://lichess.org/', licence: 'CC0', role: 'licensed' },
    ])
    expect(readSources(null)).toEqual([])
    expect(readSources([{ name: 'No licence' }])).toEqual([])
  })
})

describe('rankingProvenance', () => {
  it('never invents a last-updated date when there is no snapshot', () => {
    const data = rankingProvenance({ method, sources, snapshot: null })
    expect(data.lastUpdated).toBeNull()
    expect(data.resultsThrough).toBeNull()
    expect(data.methodName).toBe('Chess form')
    expect(data.versionLabel).toBe('0.3.0-draft')
    expect(data.methodologyHref).toBe('/methodology/chess-form-0-3-0')
    expect(data.sources).toHaveLength(2)
  })

  it('uses the stored snapshot times, not the current time', () => {
    const data = rankingProvenance({
      method,
      sources,
      snapshot: {
        computedAt: '2026-10-24T18:00:00.000Z',
        asOf: '2026-10-24',
        versionLabel: '0.2.0-draft',
        methodName: 'Chess form (snapshot)',
        methodSlug: 'chess-form-0-2-0',
      },
    })
    expect(data.lastUpdated).toBe('2026-10-24T18:00:00.000Z')
    expect(data.resultsThrough).toBe('2026-10-24')
    expect(data.methodName).toBe('Chess form (snapshot)')
    expect(data.versionLabel).toBe('0.2.0-draft')
    expect(data.methodologyHref).toBe('/methodology/chess-form-0-2-0')
  })

  it('treats empty snapshot dates as missing rather than substituting a clock', () => {
    const data = rankingProvenance({
      method: null,
      sources: [],
      snapshot: { computedAt: '  ', asOf: '', versionLabel: '', methodName: '', methodSlug: '' },
    })
    expect(data.lastUpdated).toBeNull()
    expect(data.resultsThrough).toBeNull()
    expect(data.methodName).toBeNull()
    expect(data.methodologyHref).toBeNull()
  })
})
