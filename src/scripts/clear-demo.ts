import { scriptPayload } from './payload'

async function main() {
  const payload = await scriptPayload()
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

  console.log(
    `Removed ${people.docs.length} demo people, ${events.docs.length} demo events, ${results.docs.length} demo results and ${snapshots.docs.length} demo snapshots.`,
  )
  console.log('Category records and draft methods were kept. Run npm run seed to put the demonstration back.')
  process.exit(0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
