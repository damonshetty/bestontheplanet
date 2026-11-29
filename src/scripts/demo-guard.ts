import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { demoGuardProblems, isPublicBuild, testRankProblems, type GuardRecord, type RankFile } from '../lib/guards/demo-guard'
import { loadNextBuildEnv } from '../lib/guards/load-env'
import { operatorGuardProblems } from '../lib/operator'

function rankFiles(): RankFile[] {
  const dir = path.join(process.cwd(), 'data', 'official-ranks')
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .map((name) => {
      const rel = `data/official-ranks/${name}`
      try {
        return { path: rel, json: JSON.parse(readFileSync(path.join(dir, name), 'utf8')) as unknown }
      } catch {
        // Unreadable file on a public build: report it as a problem rather than skip it.
        return { path: rel, json: { unreadable: { isTest: 'unreadable' } } }
      }
    })
}

/**
 * Runs before every build. If SITE_NOINDEX=false (a public build) and any demo
 * record is in the database, the build stops. If the database cannot be read
 * on a public build, it also stops: we fail closed.
 */
async function main() {
  // `next build` reads .env itself. This process does not, unless we load the
  // same files. Otherwise SITE_NOINDEX=false only in .env would publish demo data.
  loadNextBuildEnv()
  if (!isPublicBuild(process.env)) {
    console.log('demo-guard: site is noindex, demo data allowed.')
    return
  }
  const operatorProblems = operatorGuardProblems(process.env)
  if (operatorProblems.length) {
    console.error('demo-guard: operator identity is missing on a public build. Set OPERATOR_NAME and OPERATOR_EMAIL to real values first.')
    for (const line of operatorProblems) console.error(`  ${line}`)
    process.exit(1)
  }
  const fileProblems = testRankProblems(process.env, rankFiles())
  if (fileProblems.length) {
    console.error(`demo-guard: test official ranks on a public build. Remove or replace them first.`)
    for (const line of fileProblems) console.error(`  ${line}`)
    process.exit(1)
  }
  const { scriptPayload } = await import('./payload')
  const payload = await scriptPayload()
  const collections = ['people', 'events', 'results', 'fixtures', 'quiz-questions', 'predictions'] as const
  const records: GuardRecord[] = []
  for (const collection of collections) {
    const found = await payload.find({ collection, limit: 5000, depth: 0, overrideAccess: true, pagination: false })
    for (const doc of found.docs as unknown as Array<Record<string, unknown>>) {
      records.push({
        collection,
        name: String(doc.name ?? doc.question ?? doc.title ?? doc.id),
        isDemo: doc.isDemo === true,
      })
    }
  }
  // Outside reviewers named on method pages: a demo reviewer must never ship.
  const methods = await payload.find({ collection: 'methodology-versions', limit: 1000, depth: 0, overrideAccess: true, pagination: false })
  for (const doc of methods.docs)
    for (const review of doc.configReviews ?? [])
      records.push({ collection: `methodology-versions ${doc.slug} configReviews`, name: [review.reviewerName, review.role, review.note].filter(Boolean).join(' · '), isDemo: review.isDemo === true })
  const problems = demoGuardProblems(process.env, records)
  if (problems.length) {
    console.error(`demo-guard: ${problems.length} demo record(s) on a public build. Run npm run clear-demo first.`)
    const byCollection = new Map<string, number>()
    for (const line of problems) byCollection.set(line.split(': ')[0], (byCollection.get(line.split(': ')[0]) ?? 0) + 1)
    for (const [collection, count] of byCollection) console.error(`  ${collection}: ${count}`)
    for (const line of problems.slice(0, 20)) console.error(`  ${line}`)
    process.exit(1)
  }
  console.log('demo-guard: no demo data, public build allowed.')
  process.exit(0)
}

main().catch((error) => {
  console.error('demo-guard: could not check the database on a public build, so the build stops.')
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
