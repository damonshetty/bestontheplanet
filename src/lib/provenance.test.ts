import { describe, expect, it } from 'vitest'

import { rankingProvenance, readSources } from './provenance'

const method = { name: 'Chess form', slug: 'chess-form-0-3-0', versionLabel: '0.3.0-draft' }
const sources = [
  { name: 'Cricsheet', url: 'https://cricsheet.org/', licence: 'Open Data Commons Attribution License (ODC-By)', role: 'primary' },
  { name: 'Lichess', url: 'https://lichess.org/', licence: 'CC0', role: 'licensed' },
  { name: 123, licence: 'CC0' },
]

describe('readSources', () => {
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
