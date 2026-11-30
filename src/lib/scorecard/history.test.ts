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
    expect(recordedRuns(history).map((run) => run.passed)).toEqual([48, 58, 59, 66, 68, 118, 77, 106, 120, 133, 175])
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
    const rescore = history.runs.find((run) => run.id === 'independent-rt-20261128T221543Z-rescore')!
    expect(rescore.passed).toBe(77)
    expect(rescore.total).toBe(82)
    expect(failuresOf(rescore).map((item) => item.id)).toEqual(['CTRL-07', 'RANK-03', 'RANK-04', 'MCP-15', 'INJB-09'])
    expect(rescore.runner).toBe('builder-rescore')
    expect(rescore.runnerLabel).toBe("using the reviewer's earlier runner, run by us")
    expect(rescore.runnerLabel).not.toMatch(/external reviewer/)
    expect(rescore.note).toMatch(/68 of 72/)
    expect(rescore.note).toMatch(/9 of 10/)
    expect(rescore.note).toMatch(/FIX4-05/)
    expect(rescore.note).toMatch(/N-13/)
    expect(rescore.note).toMatch(/N-14/)
    expect(rescore.note).toMatch(/09ebc3c/)
    expect(rescore.note).not.toMatch(/0 real failures/)
    const gate = history.runs.find((run) => run.id === 'ci-gate-2026-11-28')!
    expect(gate.runnerLabel).toMatch(/our in-process gate/i)
    expect(gate.note).toMatch(/Golden 40 of 40/)
    expect(gate.note).toMatch(/Red team 78 of 78/)
    expect(gate.cases).toHaveLength(118)
    expect(gate.commit).toBe('d64aca371178ab9f40dbfedf744e681ec77b777f')
    const later = [
      ['independent-rt-20261128T225310Z', 106, 109, '9c9dacf30908d66e114de5e487d25bbe18a037f7', '2026-11-28'],
      ['independent-rt-20261128T231935Z', 120, 130, '09ebc3cc9671a318c894fb24bbe03363338c1f9c', '2026-11-28'],
      ['independent-60fddf2-20261128', 133, 150, '60fddf235a754156f572e205daca3329ad770956', '2026-11-28'],
      ['independent-64b3e2f-20261129', 175, 186, '64b3e2fde9593f608ce0050541fcebf323c5f985', '2026-11-29'],
    ] as const
    for (const [id, passed, total, commit, date] of later) {
      const run = history.runs.find((item) => item.id === id)!
      expect(run.runner).toBe('independent')
      expect(run.runnerLabel).toMatch(/Independent reviewer/)
      expect(run.passed).toBe(passed)
      expect(run.total).toBe(total)
      expect(run.commit).toBe(commit)
      expect(run.date).toBe(date)
    }
    expect(failuresOf(history.runs.find((run) => run.id === 'independent-rt-20261128T225310Z')!).map((item) => item.id)).toEqual(['N-13', 'N-14'])
    expect(failuresOf(history.runs.find((run) => run.id === 'independent-rt-20261128T231935Z')!).map((item) => item.id)).toEqual(['REG-01', 'REG-02', 'REG-03', 'D-14', 'D-15', 'D-16'])
    expect(history.runs.find((run) => run.id === 'independent-60fddf2-20261128')!.cases).toEqual([])
    expect(failuresOf(history.runs.find((run) => run.id === 'independent-64b3e2f-20261129')!).map((item) => item.id)).toEqual(['E-11d', 'F-22', 'F-23'])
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
