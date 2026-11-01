import { describe, expect, it } from 'vitest'

import { people } from '@/seed/catalogue'

import { demoGuardProblems } from './demo-guard'

const seed = people.map((person) => ({ collection: 'people', name: person.name, isDemo: true }))

describe('demo guard', () => {
  it('passes while the site is noindex, even with the demo seed', () => {
    expect(demoGuardProblems({}, seed)).toEqual([])
    expect(demoGuardProblems({ SITE_NOINDEX: 'true' }, seed)).toEqual([])
  })
  it('fails when noindex is switched off and the demo seed is present', () => {
    const problems = demoGuardProblems({ SITE_NOINDEX: 'false' }, seed)
    expect(problems.length).toBe(seed.length)
    expect(problems[0]).toMatch(/^people: /)
  })
  it('catches demo names even if the flag was lost', () => {
    expect(demoGuardProblems({ SITE_NOINDEX: 'false' }, [{ collection: 'people', name: 'Demo Player A', isDemo: false }])).toHaveLength(1)
    expect(demoGuardProblems({ SITE_NOINDEX: 'false' }, [{ collection: 'people', name: 'Judd Trump', isDemo: false }])).toEqual([])
  })
})
