import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { FICTIONAL_PUBLIC_SOURCE_MARKERS, fictionalSourceMarkersIn, readSources } from '@/lib/provenance'

import { rankingSourceUrls, sources } from './catalogue'

describe('public ranking sources', () => {
  it('does not seed the demonstration ledger or example.com/demo', () => {
    const published = JSON.stringify({ sources, rankingSourceUrls })
    for (const marker of FICTIONAL_PUBLIC_SOURCE_MARKERS) {
      expect(published, marker).not.toContain(marker)
    }
    expect(sources.map((source) => source.role)).not.toContain('demonstration')
  })

  it('lists only Cricsheet and Wikidata on a ranking category', () => {
    const attached = rankingSourceUrls.map((url) => sources.find((source) => source.url === url))
    const text = readSources(attached)
      .map((source) => `${source.name} · ${source.licence}`)
      .join('\n')
    expect(text).toBe(
      'Cricsheet · Open Data Commons Attribution License (ODC-By)\nWikidata · CC0',
    )
    expect(fictionalSourceMarkersIn(text)).toEqual([])
  })

  it('does not attach example.com/demo as an approved source', () => {
    const seed = readFileSync(new URL('../scripts/seed.ts', import.meta.url), 'utf8')
    expect(seed).not.toContain("sourceIds.get('https://example.com/demo')")
    expect(seed).toContain('rankingSourceUrls')
  })

  it('does not treat the forecast disclaimer as a fictional source', () => {
    expect(
      fictionalSourceMarkersIn('For demonstration only, not betting advice. 18+ if you gamble. https://www.begambleaware.org/'),
    ).toEqual([])
  })
})
