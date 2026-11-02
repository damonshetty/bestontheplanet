import 'dotenv/config'

import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { draftPost } from '../lib/movers/diff'
import { loadMovers } from '../lib/movers/load'
import { siteUrl } from '../lib/site'
import { ukToday } from '../lib/format'

/** Writes draft social posts to data/drafts/. It never posts anything. Damon reads and decides. */
async function main() {
  const sports = await loadMovers()
  const dir = path.resolve('data/drafts')
  await mkdir(dir, { recursive: true })
  const stamp = ukToday()
  const body = sports
    .filter((s) => s.priorAsOf)
    .map((s) => `${s.demo ? '[DEMO DATA, DO NOT POST]\n' : ''}${draftPost(s.name, s.asOf ?? stamp, s, `${siteUrl()}/${s.slug}`)}`)
    .join('\n\n---\n\n')
  const file = path.join(dir, `movers-${stamp}.md`)
  await writeFile(file, `# DRAFT ONLY. Not posted. Needs Damon's yes.\n\n${body}\n`)
  console.log(file)
  process.exit(0)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
