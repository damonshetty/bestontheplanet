/**
 * Opens or updates one GitHub issue when the committed monitor file says a
 * threshold is crossed. Dry-run prints the body and does not call GitHub.
 *
 *   MONITOR_DRY_RUN=true  node scripts/calibration-alert.mjs
 *   MONITOR_DRY_RUN=false GITHUB_TOKEN=... node scripts/calibration-alert.mjs
 *
 * The workflow sets GITHUB_TOKEN from its own token and issues: write.
 * No other secret is read.
 */

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const TITLE = 'Calibration drift monitor'
const FILE = 'src/lib/monitoring/calibration.json'

export function planIssue({ alert, title, body, open }) {
  if (!alert) return { action: 'skip', reason: 'No threshold is crossed.' }
  const matches = open.filter((issue) => issue.title === title).sort((left, right) => left.number - right.number)
  const current = matches[0]
  if (!current) return { action: 'create', title, body }
  if (current.body === body) return { action: 'unchanged', number: current.number, title, body }
  return { action: 'update', number: current.number, title, body }
}

export async function runAlert({ dryRun, report, listOpen, github }) {
  const title = report.issue?.title ?? TITLE
  const body = report.issue?.body ?? ''
  if (!body) throw new Error('The monitor file has no issue body.')
  if (dryRun) {
    return { dryRun: true, sent: false, action: report.alert ? 'would-send' : 'skip', title, body }
  }
  if (!report.alert) return { dryRun: false, sent: false, action: 'skip', title, body }
  const open = await listOpen()
  const plan = planIssue({ alert: true, title, body, open })
  if (plan.action === 'create') {
    await github.create({ title: plan.title, body: plan.body })
    return { ...plan, dryRun: false, sent: true }
  }
  if (plan.action === 'update') {
    await github.update({ number: plan.number, body: plan.body })
    return { ...plan, dryRun: false, sent: true }
  }
  return { ...plan, dryRun: false, sent: false }
}

async function githubRequest(pathname, init = {}) {
  const token = process.env.GITHUB_TOKEN
  if (!token) throw new Error('GITHUB_TOKEN is missing. The workflow provides it. A dry run does not need it.')
  const response = await fetch(`https://api.github.com${pathname}`, {
    ...init,
    headers: {
      authorization: `Bearer ${token}`,
      accept: 'application/vnd.github+json',
      'user-agent': 'bestontheplanet-calibration',
      'x-github-api-version': '2022-11-28',
      ...(init.body ? { 'content-type': 'application/json' } : {}),
    },
  })
  const text = await response.text()
  if (!response.ok) throw new Error(`GitHub ${response.status} ${text.slice(0, 400)}`)
  return text ? JSON.parse(text) : null
}

async function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const report = JSON.parse(readFileSync(path.join(root, FILE), 'utf8'))
  const dryRun = process.env.MONITOR_DRY_RUN !== 'false'
  const repository = process.env.GITHUB_REPOSITORY || 'damonshetty/bestontheplanet'
  const [owner, repo] = repository.split('/')
  if (!owner || !repo) throw new Error('GITHUB_REPOSITORY must look like owner/name.')
  const result = await runAlert({
    dryRun,
    report,
    listOpen: async () => {
      const found = await githubRequest(
        `/search/issues?q=${encodeURIComponent(`repo:${owner}/${repo} is:issue is:open in:title "${TITLE}"`)}&per_page=20`,
      )
      return (found.items ?? [])
        .filter((item) => !item.pull_request && item.title === TITLE)
        .map((item) => ({ number: item.number, title: item.title, body: item.body ?? '' }))
    },
    github: {
      create: (input) => githubRequest(`/repos/${owner}/${repo}/issues`, { method: 'POST', body: JSON.stringify(input) }),
      update: (input) =>
        githubRequest(`/repos/${owner}/${repo}/issues/${input.number}`, {
          method: 'PATCH',
          body: JSON.stringify({ body: input.body }),
        }),
    },
  })
  if (dryRun) {
    console.log(JSON.stringify({ dryRun: true, alert: report.alert, action: result.action, title: result.title }))
    console.log(result.body)
    return
  }
  console.log(JSON.stringify({ dryRun: false, action: result.action, sent: result.sent, number: result.number ?? null }))
}

const invoked = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (invoked) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
  })
}
