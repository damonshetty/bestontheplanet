import { describe, expect, it } from 'vitest'

import {
  forcesAllNoindex,
  indexablePaths,
  pathIsAllowlisted,
  pathIsIndexable,
} from './indexing-policy'

describe('indexable paths', () => {
  it('defaults to the homepage, methodology and about', () => {
    expect(indexablePaths({})).toEqual(['/', '/methodology', '/about'])
    expect(indexablePaths({ INDEXABLE_PATHS: '  ' })).toEqual(['/', '/methodology', '/about'])
    expect(pathIsAllowlisted('/', {})).toBe(true)
    expect(pathIsAllowlisted('/methodology', {})).toBe(true)
    expect(pathIsAllowlisted('/methodology/forecasting', {})).toBe(true)
    expect(pathIsAllowlisted('/methodology/backtests', {})).toBe(true)
    expect(pathIsAllowlisted('/methodology/chess-form-v0-2-0-draft', {})).toBe(true)
    expect(pathIsAllowlisted('/about', {})).toBe(true)
    expect(pathIsAllowlisted('/cricket', {})).toBe(false)
    expect(pathIsAllowlisted('/cricket/demo-batter-a', {})).toBe(false)
    expect(pathIsAllowlisted('/chess', {})).toBe(false)
    expect(pathIsAllowlisted('/predictions', {})).toBe(false)
    expect(pathIsAllowlisted('/predictions/cricket', {})).toBe(false)
    expect(pathIsAllowlisted('/predictions/chess', {})).toBe(false)
    expect(pathIsAllowlisted('/predictions/model-card', {})).toBe(false)
    expect(pathIsAllowlisted('/privacy', {})).toBe(false)
    expect(pathIsAllowlisted('/terms', {})).toBe(false)
    expect(pathIsAllowlisted('/sports', {})).toBe(false)
    expect(pathIsIndexable('/methodology/backtests', {}, false)).toBe(false)
  })

  it('treats / as the homepage and a section as that path plus its children', () => {
    const env = { INDEXABLE_PATHS: '/, /cricket, /chess/' }
    expect(pathIsAllowlisted('/', env)).toBe(true)
    expect(pathIsAllowlisted('/cricket', env)).toBe(true)
    expect(pathIsAllowlisted('/cricket/demo-batter-a', env)).toBe(true)
    expect(pathIsAllowlisted('/chess', env)).toBe(true)
    expect(pathIsAllowlisted('/chess/demo-chess-player-a', env)).toBe(true)
    expect(pathIsAllowlisted('/cricketer', env)).toBe(false)
    expect(pathIsAllowlisted('/predictions', env)).toBe(false)
    expect(pathIsIndexable('/cricket/demo-batter-a', env, false)).toBe(false)
  })

  it('can leave the homepage off the list', () => {
    const env = { INDEXABLE_PATHS: '/cricket' }
    expect(pathIsAllowlisted('/', env)).toBe(false)
    expect(pathIsAllowlisted('/cricket', env)).toBe(true)
  })
})

describe('SITE_NOINDEX kill switch', () => {
  it('forces every path noindex for the documented values', () => {
    for (const value of ['all', 'force', 'force-all', 'true', 'on', '1', 'yes', 'TRUE']) {
      const env = { SITE_NOINDEX: value, INDEXABLE_PATHS: '/,/cricket' }
      expect(forcesAllNoindex(env), value).toBe(true)
      expect(pathIsIndexable('/', env), value).toBe(false)
      expect(pathIsIndexable('/cricket', env), value).toBe(false)
    }
  })

  it('leaves the allowlist in charge when unset, blank, allowlist, or false', () => {
    for (const value of [undefined, '', 'allowlist', 'false']) {
      const env = { SITE_NOINDEX: value }
      expect(forcesAllNoindex(env)).toBe(false)
      expect(pathIsIndexable('/', env)).toBe(true)
      expect(pathIsIndexable('/methodology', env)).toBe(true)
      expect(pathIsIndexable('/methodology/forecasting', env)).toBe(true)
      expect(pathIsIndexable('/about', env)).toBe(true)
      expect(pathIsIndexable('/cricket', env)).toBe(false)
      expect(pathIsIndexable('/predictions', env)).toBe(false)
    }
  })

  it('hides methodology and about when the kill switch is on', () => {
    const env = { SITE_NOINDEX: 'all' }
    expect(pathIsIndexable('/', env)).toBe(false)
    expect(pathIsIndexable('/methodology', env)).toBe(false)
    expect(pathIsIndexable('/methodology/backtests', env)).toBe(false)
    expect(pathIsIndexable('/about', env)).toBe(false)
  })
})
