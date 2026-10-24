import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'

import { parseLichessGame } from '../importers/lichess'
import { assertCollectionAllowed, LICHESS_CREDIT } from '../importers/policy'

import { slugify } from '../lib/text'

import { enabled, flag } from './import-shared'
import { scriptPayload } from './payload'

/**
 * Optional Lichess importer. Off unless --enable is passed.
 * Accepts one game JSON file or a local ndjson export. CC0.
 * Results stay pending. Ratings are not copied in as an official ranking.
 */
async function main() {
  if (!enabled('Lichess import')) return
  const file = flag('--file')
  const source = flag('--source') ?? 'https://lichess.org/api'
  if (!file) throw new Error('Usage: npm run import:lichess -- --enable --file game.json [--source https://lichess.org/...]')
  assertCollectionAllowed(source)
  const raw = await readFile(file, 'utf8')
  const documents = raw
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line) as unknown)
  const drafts = documents.flatMap((document, index) => {
    const game = document as { id?: string }
    const gameSource = typeof game.id === 'string' ? `https://lichess.org/${game.id}` : source
    assertCollectionAllowed(gameSource)
    return parseLichessGame(document, gameSource).map((draft) => ({ ...draft, key: `${index}` }))
  })
  console.log(LICHESS_CREDIT)
  console.log(`${drafts.length} pending player drafts from ${documents.length} games.`)
  if (!process.argv.includes('--commit')) {
    console.log(JSON.stringify(drafts, null, 2))
    console.log('Dry run. Pass --commit to store them as pending.')
    return
  }
  const payload = await scriptPayload()
  const category = await requiredCategory(payload, flag('--category') ?? 'chess')
  const people = new Map<string, number>()
  for (const draft of drafts) {
    if (!people.has(draft.personName)) {
      people.set(draft.personName, await personId(payload, draft.personName, category))
    }
  }
  const seen = new Set<string>()
  for (const draft of drafts) {
    const eventKey = `${draft.eventName}|${draft.personName}`
    if (seen.has(eventKey)) continue
    seen.add(eventKey)
    const event = await eventId(payload, draft.eventName, draft.eventDate, category)
    const person = people.get(draft.personName)
    if (person == null) throw new Error(`Missing person ${draft.personName}.`)
    const opponent = draft.opponentName ? people.get(draft.opponentName) : undefined
    await payload.create({
      collection: 'results',
      overrideAccess: true,
      data: {
        category,
        event,
        person,
        opponent,
        outcome: draft.outcome,
        sourceUrl: draft.sourceUrl,
        checkedOn: new Date().toISOString(),
        status: 'pending',
        isDemo: false,
        notes: draft.credit,
      },
    })
  }
  console.log('Stored as pending. They do not count until a second source is added.')
}

async function requiredCategory(payload: Awaited<ReturnType<typeof scriptPayload>>, slug: string) {
  const found = await payload.find({
    collection: 'categories',
    where: { slug: { equals: slug } },
    limit: 1,
    overrideAccess: true,
  })
  if (!found.docs[0]) throw new Error(`No category "${slug}".`)
  return found.docs[0].id
}

async function personId(payload: Awaited<ReturnType<typeof scriptPayload>>, name: string, category: number) {
  const found = await payload.find({
    collection: 'people',
    where: { name: { equals: name } },
    limit: 1,
    overrideAccess: true,
  })
  if (found.docs[0]) return found.docs[0].id
  const created = await payload.create({
    collection: 'people',
    overrideAccess: true,
    data: {
      name,
      slug: `${slugify(name) || 'player'}-${randomBytes(3).toString('hex')}`,
      personCode: `BOTP-${randomBytes(6).toString('hex').toUpperCase()}`,
      status: 'active',
      categories: [category],
      isDemo: false,
      summary: 'Lichess lead. CC0. Not ranked until a result is verified against a second source.',
    },
  })
  return created.id
}

async function eventId(payload: Awaited<ReturnType<typeof scriptPayload>>, name: string, date: string, category: number) {
  const slug = `${name}-${date}`.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  const found = await payload.find({
    collection: 'events',
    where: { slug: { equals: slug } },
    limit: 1,
    overrideAccess: true,
  })
  if (found.docs[0]) return found.docs[0].id
  const created = await payload.create({
    collection: 'events',
    overrideAccess: true,
    data: { name, slug, startDate: date, tier: 2, category, isDemo: false },
  })
  return created.id
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
