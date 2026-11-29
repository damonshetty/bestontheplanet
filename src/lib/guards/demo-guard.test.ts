import { describe, expect, it } from 'vitest'

import { people } from '@/seed/catalogue'

import { demoGuardProblems, testRankProblems } from './demo-guard'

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
    expect(demoGuardProblems({ SITE_NOINDEX: 'false' }, [{ collection: 'people', name: 'Demo Chess Player A', isDemo: false }])).toHaveLength(1)
    expect(demoGuardProblems({ SITE_NOINDEX: 'false' }, [{ collection: 'people', name: 'Judd Trump', isDemo: false }])).toEqual([])
  })
})

describe('testRankProblems', () => {
  const pub = { SITE_NOINDEX: 'false' }
  it('allows anything while the site is noindex', () => {
    expect(testRankProblems({ SITE_NOINDEX: 'true' }, [{ path: 'data/official-ranks/test-data.json', json: {} }])).toEqual([])
    expect(testRankProblems({}, [{ path: 'data/official-ranks/x.json', json: { a: { isTest: true } } }])).toEqual([])
  })
  it('fails a public build when test-data.json is present', () => {
    expect(testRankProblems(pub, [{ path: 'data/official-ranks/test-data.json', json: {} }])).toHaveLength(1)
  })
  it('fails a public build when any rank set is marked isTest, even in another file', () => {
    const out = testRankProblems(pub, [{ path: 'data/official-ranks/real.json', json: { snooker: { isTest: true }, darts: { isTest: false } } }])
    expect(out).toEqual(['data/official-ranks/real.json: snooker is marked isTest'])
  })
  it('treats a truthy non-boolean isTest as test data (fail closed)', () => {
    expect(testRankProblems(pub, [{ path: 'r.json', json: { f1: { isTest: 'yes' } } }])).toHaveLength(1)
  })
  it('passes real files on a public build', () => {
    expect(testRankProblems(pub, [{ path: 'data/official-ranks/real.json', json: { chess: { asOf: '2026-10-01' } } }])).toEqual([])
  })
})

describe('demo reviewers never ship', () => {
  const pub = { SITE_NOINDEX: 'false' }
  it('blocks a public build with a reviewer labelled test data', () => {
    const records = [{ collection: 'methodology-versions snooker configReviews', name: 'A. Reviewer (test data) · County coach' }]
    expect(demoGuardProblems(pub, records)).toHaveLength(1)
    expect(demoGuardProblems({ SITE_NOINDEX: 'true' }, records)).toHaveLength(0)
  })
  it('blocks a reviewer row flagged as demo even with a real-looking name', () => {
    expect(demoGuardProblems(pub, [{ collection: 'methodology-versions snooker configReviews', name: 'Jane Smith', isDemo: true }])).toHaveLength(1)
  })
  it('lets a real reviewer through', () => {
    expect(demoGuardProblems(pub, [{ collection: 'methodology-versions snooker configReviews', name: 'Jane Smith · Referee' }])).toHaveLength(0)
  })
})

