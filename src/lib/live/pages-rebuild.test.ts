import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

const lockWorkflow = readFileSync('.github/workflows/chess-lock-check.yml', 'utf8')
const pagesWorkflow = readFileSync('.github/workflows/pages-deploy.yml', 'utf8')

describe('chess lock Pages rebuild', () => {
  it('calls Pages only after a real main-branch push, and keeps manual deploys', () => {
    expect(lockWorkflow).toContain('changed: ${{ steps.lock.outputs.changed }}')
    expect(lockWorkflow).toContain("needs.lock.outputs.changed == 'true'")
    expect(lockWorkflow).toContain("github.ref == 'refs/heads/main'")
    expect(lockWorkflow).toContain('inputs.dry_run == false')
    expect(lockWorkflow).toContain('uses: ./.github/workflows/pages-deploy.yml')
    expect(lockWorkflow).toContain('deploy: true')
    expect(lockWorkflow).toContain('site_url: https://bestontheplanet.org')
    expect(lockWorkflow).toContain('ref: ${{ needs.lock.outputs.commit }}')
    expect(lockWorkflow).toContain('secrets: inherit')
    expect(lockWorkflow).toContain('group: chess-lock-check')
    expect(lockWorkflow).toMatch(/jobs:\n {2}lock:[\s\S]*concurrency:\n {6}group: chess-lock-check/)
    expect(lockWorkflow).toContain('timeout-minutes: 55')
    expect(lockWorkflow).not.toMatch(/^concurrency:/m)
    const lockScript = readFileSync('src/scripts/chess-lock-check.ts', 'utf8')
    expect(lockScript).not.toContain('writeChallengerPublic')
    expect(lockScript).toContain('reuseDiscover')
    expect(lockScript).toContain('skipPrestartRetry: true')

    expect(pagesWorkflow).toContain('workflow_call:')
    expect(pagesWorkflow).toContain('workflow_dispatch:')
    expect(pagesWorkflow).toContain('group: pages-deploy')
    expect(pagesWorkflow).toContain('cancel-in-progress: false')
    expect(pagesWorkflow).toContain("github.event_name == 'workflow_call' && inputs.ref != '' && inputs.ref || github.sha")
    expect(pagesWorkflow).toContain('"$EVENT_NAME" = "workflow_call"')
    expect(pagesWorkflow).not.toMatch(/on:\n {2}push:\n {4}branches:\n {6}- main\n {4}paths:\n(?: {6}- .+\n)+ {2}pull_request:/)
    expect(pagesWorkflow).not.toContain('src/**')
  })

  it('does not treat a dry-run or a missing commit as a Pages rebuild', () => {
    expect(lockWorkflow).toContain("report.dryRun !== true && report.pushed === true")
    expect(lockWorkflow).toContain("/^[0-9a-f]{40}$/.test(commit)")
    expect(lockWorkflow).toContain("changed ? 'true' : 'false'")
  })
})
