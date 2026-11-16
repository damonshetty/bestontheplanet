import { describe, expect, it } from 'vitest'

import { LAUNCH_SPORTS, enabledSportSlugs, isSportEnabled, visibleHubSlugs } from './sports'

describe('enabled sports', () => {
  it('defaults to the launch list of chess and cricket', () => {
    expect(enabledSportSlugs({})).toEqual([...LAUNCH_SPORTS])
    expect(isSportEnabled('chess', {})).toBe(true)
    expect(isSportEnabled('cricket', {})).toBe(true)
    expect(isSportEnabled('snooker', {})).toBe(false)
    expect(isSportEnabled('darts', {})).toBe(false)
    expect(isSportEnabled('formula-1', {})).toBe(false)
  })

  it('treats BOTP_ENABLED_SPORTS=all as every category', () => {
    const env = { BOTP_ENABLED_SPORTS: 'all' }
    expect(enabledSportSlugs(env)).toBe('all')
    expect(isSportEnabled('snooker', env)).toBe(true)
    expect(isSportEnabled('formula-1', env)).toBe(true)
  })

  it('honours a comma-separated list and ignores blanks', () => {
    const env = { BOTP_ENABLED_SPORTS: ' chess, Cricket , ' }
    expect(enabledSportSlugs(env)).toEqual(['chess', 'cricket'])
    expect(isSportEnabled('CRICKET', { BOTP_ENABLED_SPORTS: 'chess' })).toBe(false)
  })

  it('names only hubs that still have an enabled ranking child', () => {
    const hubs = visibleHubSlugs([
      { parent: { slug: 'sports' } },
      { parent: { slug: 'mind-sports' } },
      { parent: null },
    ])
    expect([...hubs].sort()).toEqual(['mind-sports', 'sports'])
  })
})
