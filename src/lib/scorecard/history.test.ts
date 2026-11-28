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
    expect(recordedRuns(history).map((run) => run.passed)).toEqual([48, 58, 59, 66, 68])
    const middle = history.runs.find((run) => run.id === 'container-final')!
    expect(middle.total).toBe(66)
    expect(failuresOf(middle)).toHaveLength(7)
    expect(middle.note).toMatch(/19:44:27Z/)
  })

  it('records the independent red-team as failed, with fixes pending', () => {
    const independent = history.runs.find((run) => run.id === 'independent-rt-20261128T221543Z')!
    expect(independent.runner).toBe('independent')
    expect(independent.status).toBe('recorded')
    expect(independent.passed).toBe(68)
    expect(independent.total).toBe(82)
    expect(independent.cases).toHaveLength(82)
    expect(failuresOf(independent)).toHaveLength(14)
    expect(independent.note).toMatch(/did not write the checker/)
    expect(independent.note).toMatch(/67 of 72/)
    expect(independent.note).toMatch(/1 of 10/)
    expect(independent.note).toMatch(/7 of 7/)
    expect(independent.note).toMatch(/failed, fixes pending/)
    const waiting = structuredClone(history)
    const row = waiting.runs.find((run) => run.id === 'independent-rt-20261128T221543Z')!
    row.status = 'waiting'
    expect(validateScorecard(waiting).some((error) => error.includes('waiting'))).toBe(true)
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
