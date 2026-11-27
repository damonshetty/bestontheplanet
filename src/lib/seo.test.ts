import { describe, expect, it } from 'vitest'

import { pageMetadata, robotsMetaContent, siteRobots } from './seo'

describe('siteRobots', () => {
  it('keeps noindex when a page asks to be indexed and the site is not public', () => {
    const env = { SITE_NOINDEX: 'true' }
    expect(siteRobots(true, env)).toEqual({ index: false, follow: false })
    expect(pageMetadata({ title: 'Cricket', description: 'Board', path: '/cricket', indexable: true }, env).robots).toEqual({
      index: false,
      follow: false,
    })
    expect(robotsMetaContent(siteRobots(true, env))).toBe('noindex, nofollow')
  })

  it('treats an unset SITE_NOINDEX as noindex', () => {
    expect(siteRobots(true, {})).toEqual({ index: false, follow: false })
  })

  it('lets an indexable page be indexed only on a public build', () => {
    const env = { SITE_NOINDEX: 'false' }
    expect(siteRobots(true, env)).toEqual({ index: true, follow: true })
    expect(siteRobots(false, env)).toEqual({ index: false, follow: false })
    expect(siteRobots(undefined, env)).toEqual({ index: true, follow: true })
  })
})
