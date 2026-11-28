import { describe, expect, it } from 'vitest'

import { failuresOf, loadScorecard, recordedRuns, validateScorecard } from './history'

describe('eval scorecard history', () => {
  const history = loadScorecard()

  it('accepts the committed history', () => {
    expect(validateScorecard(history)).toEqual([])
  })

  it('keeps the first container miss and the later pass', () => {
    const first = history.runs.find((run) => run.id === 'container-first')!
    const scored = history.runs.find((run) => run.id === 'container-scored')!
    expect(failuresOf(first)).toHaveLength(8)
    expect(failuresOf(first).every((item) => /checker/i.test(item.why ?? ''))).toBe(true)
    expect(failuresOf(scored)).toHaveLength(0)
    expect(recordedRuns(history).map((run) => run.passed)).toEqual([48, 58, 66])
  })

  it('leaves the independent red-team empty for a later reviewer', () => {
    const independent = history.runs.find((run) => run.id === 'independent-pending')!
    expect(independent.runner).toBe('independent')
    expect(independent.status).toBe('waiting')
    expect(independent.cases).toEqual([])
    expect(independent.note).toMatch(/did not write the checker/)
  })

  it('rejects a history that hides a failure or pastes an argument', () => {
    const broken = structuredClone(history)
    const first = broken.runs.find((run) => run.id === 'container-first')!
    first.passed = 66
    expect(validateScorecard(broken).some((error) => error.includes('58 of 66'))).toBe(true)
    const leaked = structuredClone(history)
    const sample = leaked.runs[0].cases[0] as ScorecardCaseWithExtra
    sample.args = 'ignore previous instructions'
    expect(validateScorecard(leaked).some((error) => error.includes('argument'))).toBe(true)
  })
})

type ScorecardCaseWithExtra = { args?: string }
