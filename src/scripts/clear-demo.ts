import { isFictionalPublicSource } from '../lib/provenance'

import { scriptPayload } from './payload'

async function removeDemo(
  payload: Awaited<ReturnType<typeof scriptPayload>>,
  collection: 'prediction-evaluations' | 'predictions' | 'fixtures' | 'prediction-models' | 'quiz-questions',
): Promise<number> {
  const found = await payload.find({
    collection,
    where: { isDemo: { equals: true } },
    limit: 2000,
    overrideAccess: true,
    pagination: false,
  })
  for (const doc of found.docs) {
    await payload.delete({ collection, id: doc.id, overrideAccess: true })
  }
  return found.docs.length
}

async function main() {
  const payload = await scriptPayload()
  const questions = await removeDemo(payload, 'quiz-questions')
  const evaluations = await removeDemo(payload, 'prediction-evaluations')
  const predictions = await removeDemo(payload, 'predictions')
  const fixtures = await removeDemo(payload, 'fixtures')
  const models = await removeDemo(payload, 'prediction-models')
  const snapshots = await payload.find({
    collection: 'ranking-snapshots',
    where: { containsDemoData: { equals: true } },
    limit: 1000,
    overrideAccess: true,
    pagination: false,
  })
  for (const snapshot of snapshots.docs) {
    await payload.delete({ collection: 'ranking-snapshots', id: snapshot.id, overrideAccess: true })
  }

  const results = await payload.find({
    collection: 'results',
    where: { isDemo: { equals: true } },
    limit: 5000,
    overrideAccess: true,
    pagination: false,
  })
  for (const result of results.docs) {
    await payload.delete({ collection: 'results', id: result.id, overrideAccess: true })
  }

  const events = await payload.find({
    collection: 'events',
    where: { isDemo: { equals: true } },
    limit: 2000,
    overrideAccess: true,
    pagination: false,
  })
  for (const event of events.docs) {
    await payload.delete({ collection: 'events', id: event.id, overrideAccess: true })
  }

  const people = await payload.find({
    collection: 'people',
    where: { isDemo: { equals: true } },
    limit: 2000,
    overrideAccess: true,
    pagination: false,
  })
  for (const person of people.docs) {
    await payload.delete({ collection: 'people', id: person.id, overrideAccess: true })
  }

  const removedSources = await removeDemonstrationSources(payload)

  console.log(
    `Removed ${people.docs.length} demo people, ${events.docs.length} demo events, ${results.docs.length} demo results, ${snapshots.docs.length} demo snapshots, ${fixtures} demo fixtures, ${predictions} demo predictions, ${evaluations} demo evaluations, ${models} demo forecast models, ${questions} demo quiz questions and ${removedSources} demonstration sources.`,
  )
  console.log('Category records and draft methods were kept. Run npm run seed to put the demonstration back.')
  process.exit(0)
}

async function removeDemonstrationSources(payload: Awaited<ReturnType<typeof scriptPayload>>): Promise<number> {
  const found = await payload.find({
    collection: 'sources',
    limit: 100,
    overrideAccess: true,
    pagination: false,
  })
  const fictional = found.docs.filter((doc) => isFictionalPublicSource(doc))
  if (fictional.length === 0) return 0
  const fictionalIds = new Set(fictional.map((doc) => doc.id))
  const categories = await payload.find({
    collection: 'categories',
    limit: 100,
    depth: 0,
    overrideAccess: true,
    pagination: false,
  })
  for (const category of categories.docs) {
    const current = Array.isArray(category.approvedSources) ? category.approvedSources : []
    const ids = current.map((value) => (typeof value === 'number' ? value : value.id))
    const next = ids.filter((id) => !fictionalIds.has(id))
    if (next.length === ids.length) continue
    await payload.update({
      collection: 'categories',
      id: category.id,
      data: { approvedSources: next },
      overrideAccess: true,
    })
  }
  for (const source of fictional) {
    await payload.delete({ collection: 'sources', id: source.id, overrideAccess: true })
  }
  return fictional.length
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
