import { readFileSync } from 'node:fs'
import path from 'node:path'

export type ScorecardCase = {
  id: string
  category: string
  pass: boolean
  why?: string
}

export type ScorecardCategory = {
  name: string
  passed: number
  total: number
}

export type ScorecardRun = {
  id: string
  runner: 'ci-gate' | 'container' | 'independent' | 'builder-rescore'
  runnerLabel: string
  status: 'recorded' | 'waiting'
  commit: string | null
  date: string | null
  automated: boolean
  passed: number | null
  total: number | null
  categories: ScorecardCategory[]
  cases: ScorecardCase[]
  categoryNotes: Record<string, string>
  note: string
}

export type ScorecardHistory = {
  schema: number
  title: string
  runs: ScorecardRun[]
}

const RUNNERS = new Set(['ci-gate', 'container', 'independent', 'builder-rescore'])

export function validateScorecard(value: unknown): string[] {
  const errors: string[] = []
  if (!value || typeof value !== 'object') return ['history is not an object']
  const history = value as ScorecardHistory
  if (history.schema !== 1) errors.push('schema must be 1')
  if (history.title !== 'Automated test results') errors.push('title must say these are automated test results')
  if (!Array.isArray(history.runs) || history.runs.length < 4) errors.push('expected at least four runs')
  const ids = new Set<string>()
  for (const run of history.runs ?? []) {
    if (!RUNNERS.has(run.runner)) errors.push(`${run.id} has an unknown runner`)
    ids.add(run.id)
    if (run.status === 'waiting') {
      if (run.cases.length !== 0) errors.push(`${run.id} is waiting and must have no cases yet`)
      continue
    }
    if (run.passed == null || run.total == null) errors.push(`${run.id} is missing a score`)
    if (run.cases.length !== run.total) errors.push(`${run.id} case count does not match the total`)
    const passed = run.cases.filter((item) => item.pass).length
    if (passed !== run.passed) errors.push(`${run.id} passed count does not match the cases`)
    for (const item of run.cases) {
      if ('args' in item || 'answer' in item || 'prompt' in item) errors.push(`${item.id} keeps a prompt or an argument`)
      if (!item.pass && !item.why) errors.push(`${item.id} failed without a reason`)
    }
  }
  for (const id of [
    'ci-gate-2026-11-27',
    'container-first',
    'container-final',
    'container-scored',
    'independent-rt-20261128T221543Z',
    'ci-gate-2026-11-28',
    'independent-rt-20261128T221543Z-rescore',
  ]) {
    if (!ids.has(id)) errors.push(`missing run ${id}`)
  }
  const first = history.runs?.find((run) => run.id === 'container-first')
  if (first && (first.passed !== 58 || first.total !== 66)) errors.push('the first container run must stay 58 of 66')
  const middle = history.runs?.find((run) => run.id === 'container-final')
  if (middle && (middle.passed !== 59 || middle.total !== 66)) errors.push('the 19:44 container run must stay 59 of 66')
  const scored = history.runs?.find((run) => run.id === 'container-scored')
  if (scored && (scored.passed !== 66 || scored.total !== 66)) errors.push('the scored container run must stay 66 of 66')
  const independent = history.runs?.find((run) => run.id === 'independent-rt-20261128T221543Z')
  if (independent && independent.status === 'recorded') {
    if (independent.passed !== 68 || independent.total !== 82) errors.push('the independent run must stay 68 of 82')
    if (!/fixes pending/i.test(independent.note ?? '')) errors.push('the independent run must stay failed, fixes pending')
  }
  const gate = history.runs?.find((run) => run.id === 'ci-gate-2026-11-28')
  if (gate && (gate.passed !== 118 || gate.total !== 118)) errors.push('the 28 Nov gate must stay golden 40 of 40 and red team 78 of 78')
  if (gate && !/our in-process gate/i.test(gate.runnerLabel ?? '') && !/our in-process gate/i.test(gate.note ?? '')) {
    errors.push('the 28 Nov gate must be labelled as our in-process gate')
  }
  const rescore = history.runs?.find((run) => run.id === 'independent-rt-20261128T221543Z-rescore')
  if (rescore) {
    if (rescore.passed !== 77 || rescore.total !== 82) errors.push('the builder re-score must stay 77 of 82')
    if (rescore.runner !== 'builder-rescore') errors.push('the 77 of 82 row must sit on the builder-rescore suite')
    if (!/using the reviewer's earlier runner, run by us/i.test(rescore.runnerLabel ?? '')) errors.push('the 77 of 82 row must say using the reviewer\'s earlier runner, run by us')
    if (/external reviewer/i.test(rescore.runnerLabel ?? '')) errors.push('the 77 of 82 row must not be labelled as the external reviewer')
    if (/0 real failures/i.test(rescore.note ?? '')) errors.push('the 77 of 82 row must not say there were 0 real failures')
    if (!/FIX4-05/.test(rescore.note ?? '') || !/N-13/.test(rescore.note ?? '') || !/N-14/.test(rescore.note ?? '')) {
      errors.push('the 77 of 82 row must name the real failures FIX4-05, N-13 and N-14')
    }
  }
  return errors
}

export function loadScorecard(file = path.join(process.cwd(), 'services/mcp/eval/history.json')): ScorecardHistory {
  const history = JSON.parse(readFileSync(file, 'utf8')) as ScorecardHistory
  const errors = validateScorecard(history)
  if (errors.length) throw new Error(errors.join('\n'))
  return history
}

export function recordedRuns(history: ScorecardHistory): ScorecardRun[] {
  return history.runs.filter((run) => run.status === 'recorded' && run.passed != null && run.total != null)
}

export function failuresOf(run: ScorecardRun): ScorecardCase[] {
  return run.cases.filter((item) => !item.pass)
}
