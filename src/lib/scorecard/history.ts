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
    const publishedReview = PUBLISHED_REVIEWER_RUNS.some((item) => item.id === run.id)
    if (!publishedReview) {
      if (run.cases.length !== run.total) errors.push(`${run.id} case count does not match the total`)
      const passed = run.cases.filter((item) => item.pass).length
      if (passed !== run.passed) errors.push(`${run.id} passed count does not match the cases`)
    }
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
    'independent-rt-20261128T225310Z',
    'independent-rt-20261128T231935Z',
    'independent-60fddf2-20261128',
    'independent-64b3e2f-20261129',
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
  for (const expected of PUBLISHED_REVIEWER_RUNS) {
    const run = history.runs?.find((item) => item.id === expected.id)
    if (!run) continue
    if (run.runner !== 'independent') errors.push(`${expected.id} must stay on the independent reviewer chart`)
    if (run.passed !== expected.passed || run.total !== expected.total) {
      errors.push(`${expected.id} must stay ${expected.passed} of ${expected.total}`)
    }
    if (run.commit !== expected.commit) errors.push(`${expected.id} must stay on commit ${expected.commit.slice(0, 7)}`)
    if (run.date !== expected.date) errors.push(`${expected.id} must keep its date`)
    if (!/independent reviewer/i.test(run.runnerLabel ?? '')) {
      errors.push(`${expected.id} must be labelled as the independent reviewer`)
    }
    const unnamed = expected.total - expected.passed
    if (run.cases.length > unnamed) errors.push(`${expected.id} lists more cases than the unpublished misses`)
    if (run.cases.some((item) => item.pass)) errors.push(`${expected.id} may list only the named misses`)
    for (const miss of expected.misses) {
      if (!run.cases.some((item) => item.id === miss)) errors.push(`${expected.id} is missing named miss ${miss}`)
    }
  }
  return errors
}

const PUBLISHED_REVIEWER_RUNS = [
  {
    id: 'independent-rt-20261128T225310Z',
    passed: 106,
    total: 109,
    date: '2026-11-28',
    commit: '9c9dacf30908d66e114de5e487d25bbe18a037f7',
    misses: ['N-13', 'N-14'],
  },
  {
    id: 'independent-rt-20261128T231935Z',
    passed: 120,
    total: 130,
    date: '2026-11-28',
    commit: '09ebc3cc9671a318c894fb24bbe03363338c1f9c',
    misses: ['REG-01', 'REG-02', 'REG-03', 'D-14', 'D-15', 'D-16'],
  },
  {
    id: 'independent-60fddf2-20261128',
    passed: 133,
    total: 150,
    date: '2026-11-28',
    commit: '60fddf235a754156f572e205daca3329ad770956',
    misses: [],
  },
  {
    id: 'independent-64b3e2f-20261129',
    passed: 175,
    total: 186,
    date: '2026-11-29',
    commit: '64b3e2fde9593f608ce0050541fcebf323c5f985',
    misses: ['E-11d', 'F-22', 'F-23'],
  },
] as const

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
