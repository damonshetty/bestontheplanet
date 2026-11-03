import { describe, expect, it } from 'vitest'

import { compareHref, compareOgPath, parseCompareSearch, parsePlayerRef } from './refs'

describe('compare refs', () => {
  it('reads repeated p values, drops duplicates and stops at four', () => {
    const parsed = parseCompareSearch({
      p: ['snooker/demo-player-a', 'snooker/demo-player-a', 'snooker/demo-player-b', 'not a ref', 'darts/demo-arrow-a', 'chess/demo-player-c', 'f1/too-many'],
    })
    expect(parsed.source).toBe('p')
    expect(parsed.refs.map((ref) => ref.key)).toEqual([
      'snooker/demo-player-a',
      'snooker/demo-player-b',
      'darts/demo-arrow-a',
      'chess/demo-player-c',
    ])
    expect(parsed.invalid).toEqual(['not a ref'])
    expect(parsed.overflow).toBe(true)
  })

  it('keeps legacy a and b links and ignores them once p is set', () => {
    const legacy = parseCompareSearch({ a: 'snooker/demo-player-a', b: 'snooker/demo-player-b', c: 'snooker/demo-player-c' })
    expect(legacy.source).toBe('legacy')
    expect(legacy.refs.map((ref) => ref.person)).toEqual(['demo-player-a', 'demo-player-b', 'demo-player-c'])
    const preferred = parseCompareSearch({ p: 'darts/demo-arrow-a', a: 'snooker/demo-player-a', b: 'snooker/demo-player-b' })
    expect(preferred.refs.map((ref) => ref.key)).toEqual(['darts/demo-arrow-a'])
  })

  it('round-trips a share path, including the image path', () => {
    const href = compareHref([
      { category: 'formula-1', person: 'demo-driver-a' },
      { category: 'formula-1', person: 'demo-driver-b' },
    ])
    const params = new URLSearchParams(href.slice(href.indexOf('?')))
    const parsed = parseCompareSearch({ p: params.getAll('p') })
    expect(parsed.refs.map((ref) => ref.key)).toEqual(['formula-1/demo-driver-a', 'formula-1/demo-driver-b'])
    expect(compareOgPath(parsed.refs)).toBe('/compare/og?p=formula-1%2Fdemo-driver-a&p=formula-1%2Fdemo-driver-b')
    expect(parsePlayerRef('Snooker/Demo')).toBeNull()
    expect(compareHref([])).toBe('/compare')
  })
})
