import 'dotenv/config'

import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { freshnessIssues, freshnessReport, staleDaysFrom, type LinkCheck, type ScheduledEvent } from '../lib/freshness/check'

import { scriptPayload } from './payload'
import { ukToday } from '../lib/format'

/**
 * Writes data/reports/freshness-YYYY-MM-DD.md and exits 2 when something needs attention.
 * It sends nothing. --links also checks source links (one HEAD each, max 60, polite user agent);
 * demo results' example.com links are skipped unless --include-demo is given.
 */
function idOf(value: unknown): string {
  if (value && typeof value === 'object' && 'id' in value) return String((value as { id: unknown }).id)
  return String(value)
}
function slugOf(value: unknown): string {
  if (value && typeof value === 'object' && 'slug' in value) return String((value as { slug: unknown }).slug)
  return String(value)
}

async function checkLink(url: string): Promise<LinkCheck> {
  try {
    const res = await fetch(url, { method: 'HEAD', redirect: 'follow', signal: AbortSignal.timeout(10_000), headers: { 'user-agent': 'BOTP-freshness-bot/1.0 (+bestontheplanet.org)' } })
    return { url, status: res.status }
  } catch (error) {
    return { url, status: null, error: error instanceof Error ? error.message : 'request failed' }
  }
}

async function main() {
  const payload = await scriptPayload()
  const today = ukToday()
  const staleDays = staleDaysFrom(process.env)
  const [eventDocs, resultDocs, fixtureDocs] = await Promise.all([
    payload.find({ collection: 'events', limit: 5000, depth: 1, overrideAccess: true, pagination: false }),
    payload.find({ collection: 'results', limit: 20000, depth: 0, overrideAccess: true, pagination: false }),
    payload.find({ collection: 'fixtures', limit: 5000, depth: 1, overrideAccess: true, pagination: false }),
  ])
  const events: ScheduledEvent[] = eventDocs.docs
    .filter((doc) => doc.startDate)
    .map((doc) => ({ id: String(doc.id), name: String(doc.name), category: slugOf(doc.category), date: String(doc.startDate), isDemo: Boolean(doc.isDemo) }))
  // A fixture still marked scheduled after its date is a scheduled event; it counts as logged once its event has results.
  for (const doc of fixtureDocs.docs) {
    if (doc.status !== 'scheduled' || !doc.startsOn) continue
    events.push({ id: doc.event ? idOf(doc.event) : `fixture-${doc.id}`, name: `${doc.name} (fixture)`, category: slugOf(doc.category), date: String(doc.startsOn), isDemo: Boolean(doc.isDemo) })
  }
  const results = resultDocs.docs.map((doc) => ({ eventId: idOf(doc.event), category: idOf(doc.category) }))
  let links: LinkCheck[] = []
  if (process.argv.includes('--links')) {
    const includeDemo = process.argv.includes('--include-demo')
    const urls = [...new Set(resultDocs.docs.filter((doc) => includeDemo || !doc.isDemo).flatMap((doc) => [doc.sourceUrl, doc.secondSourceUrl]).filter((u): u is string => typeof u === 'string' && u.startsWith('http')))].slice(0, 60)
    links = []
    for (const url of urls) links.push(await checkLink(url))
  }
  const issues = freshnessIssues({ today, staleDays, events, results, links })
  const dir = path.resolve('data/reports')
  await mkdir(dir, { recursive: true })
  const file = path.join(dir, `freshness-${today}.md`)
  await writeFile(file, `${freshnessReport(today, staleDays, issues)}\n`)
  console.log(`${issues.length} issue(s). Report: ${file}`)
  process.exit(issues.length ? 2 : 0)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
