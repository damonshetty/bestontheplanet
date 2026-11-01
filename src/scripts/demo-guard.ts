import { demoGuardProblems, isPublicBuild, type GuardRecord } from '../lib/guards/demo-guard'

/**
 * Runs before every build. If SITE_NOINDEX=false (a public build) and any demo
 * record is in the database, the build stops. If the database cannot be read
 * on a public build, it also stops: we fail closed.
 */
async function main() {
  if (!isPublicBuild(process.env)) {
    console.log('demo-guard: site is noindex, demo data allowed.')
    return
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
  const problems = demoGuardProblems(process.env, records)
  if (problems.length) {
    console.error(`demo-guard: ${problems.length} demo record(s) on a public build. Run npm run clear-demo first.`)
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
