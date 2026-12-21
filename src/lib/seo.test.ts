import { afterEach, describe, expect, it } from 'vitest'

import { pageMetadata, robotsMetaContent, siteRobots } from './seo'

afterEach(() => {
  delete process.env.SITE_URL
})

describe('siteRobots', () => {
  it('keeps noindex when the kill switch is on, even for the homepage', () => {
    const env = { SITE_NOINDEX: 'true' }
    expect(siteRobots(true, env)).toEqual({ index: false, follow: false })
    expect(siteRobots(true, env, '/')).toEqual({ index: false, follow: false })
    expect(pageMetadata({ title: 'Cricket', description: 'Board', path: '/cricket', indexable: true }, env).robots).toEqual({
      index: false,
      follow: false,
    })
    expect(robotsMetaContent(siteRobots(true, env, '/'))).toBe('noindex, nofollow')
  })

  it('indexes the default allowlist when SITE_NOINDEX is unset', () => {
    expect(siteRobots(true, {})).toEqual({ index: false, follow: false })
    expect(siteRobots(true, {}, '/')).toEqual({ index: true, follow: true })
    expect(siteRobots(true, {}, '/methodology')).toEqual({ index: true, follow: true })
    expect(siteRobots(true, {}, '/methodology/forecasting')).toEqual({ index: true, follow: true })
    expect(siteRobots(true, {}, '/methodology/backtests')).toEqual({ index: true, follow: true })
    expect(siteRobots(true, {}, '/about')).toEqual({ index: true, follow: true })
    expect(siteRobots(true, {}, '/cricket')).toEqual({ index: false, follow: false })
    expect(siteRobots(true, {}, '/cricket/demo-batter-a')).toEqual({ index: false, follow: false })
    expect(siteRobots(true, {}, '/chess')).toEqual({ index: false, follow: false })
    expect(siteRobots(true, {}, '/predictions')).toEqual({ index: false, follow: false })
    expect(siteRobots(true, {}, '/predictions/cricket')).toEqual({ index: false, follow: false })
    expect(siteRobots(true, {}, '/predictions/chess')).toEqual({ index: false, follow: false })
    expect(siteRobots(true, {}, '/privacy')).toEqual({ index: false, follow: false })
    expect(siteRobots(true, {}, '/terms')).toEqual({ index: false, follow: false })
    expect(siteRobots(false, {}, '/')).toEqual({ index: false, follow: false })
    expect(siteRobots(false, {}, '/methodology/backtests')).toEqual({ index: false, follow: false })
    expect(robotsMetaContent(siteRobots(true, {}, '/cricket'))).toBe('noindex, nofollow')
    expect(robotsMetaContent(siteRobots(true, {}, '/'))).toBe('index, follow')
    expect(robotsMetaContent(siteRobots(true, {}, '/about'))).toBe('index, follow')
  })

  it('does not index a page just because SITE_NOINDEX is false', () => {
    const env = { SITE_NOINDEX: 'false' }
    expect(siteRobots(true, env)).toEqual({ index: true, follow: true })
    expect(siteRobots(false, env)).toEqual({ index: false, follow: false })
    expect(siteRobots(undefined, env)).toEqual({ index: true, follow: true })
    expect(siteRobots(true, env, '/')).toEqual({ index: true, follow: true })
    expect(siteRobots(true, env, '/cricket')).toEqual({ index: false, follow: false })
    expect(siteRobots(true, { ...env, INDEXABLE_PATHS: '/,/cricket' }, '/cricket')).toEqual({ index: true, follow: true })
    expect(siteRobots(true, { ...env, INDEXABLE_PATHS: '/,/cricket' }, '/cricket/someone')).toEqual({
      index: true,
      follow: true,
    })
    expect(siteRobots(false, { ...env, INDEXABLE_PATHS: '/,/cricket' }, '/cricket/someone')).toEqual({
      index: false,
      follow: false,
    })
  })

  it('gives the homepage a title, description and canonical on the default allowlist', () => {
    process.env.SITE_URL = 'https://bestontheplanet.org'
    const meta = pageMetadata(
      {
        title: 'Best on the planet right now',
        description: 'Who is best on the planet right now, scored from verified results. Unofficial live form rankings.',
        path: '/',
      },
      {},
    )
    expect(meta.title).toBe('Best on the planet right now')
    expect(meta.description).toMatch(/verified results/)
    expect(meta.alternates).toEqual({ canonical: 'https://bestontheplanet.org' })
    expect(meta.openGraph).toMatchObject({ url: 'https://bestontheplanet.org' })
    expect(meta.robots).toEqual({ index: true, follow: true })
  })
})
