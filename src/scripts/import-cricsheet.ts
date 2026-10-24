import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'

import { parseCricsheetMatch } from '../importers/cricsheet'
import { assertCollectionAllowed, CRICSHEET_CREDIT } from '../importers/policy'

import { slugify } from '../lib/text'

import { enabled, flag } from './import-shared'
import { scriptPayload } from './payload'

/**
 * Optional Cricsheet importer. Off unless --enable is passed.
 * Writes pending results only. A second source is still required before they count.
 * Credit: Cricsheet, ODC-By.
 */
async function main() {
  if (!enabled('Cricsheet import')) return
  const file = flag('--file')
  const source = flag('--source')
  if (!file || !source) {
    throw new Error('Usage: npm run import:cricsheet -- --enable --file match.json --source https://cricsheet.org/...')
  }
  assertCollectionAllowed(source)
  const document = JSON.parse(await readFile(file, 'utf8')) as unknown
  const drafts = parseCricsheetMatch(document, source)
  console.log(CRICSHEET_CREDIT)
  console.log(`${drafts.length} pending batting drafts.`)
  if (!process.argv.includes('--commit')) {
    console.log(JSON.stringify(drafts, null, 2))
    console.log('Dry run. Pass --commit to store them as pending. They will not be verified.')
    return
  }
  const payload = await scriptPayload()
  const category = await findCategory(payload, flag('--category') ?? 'cricket')
  for (const draft of drafts) {
    const person = await findOrCreatePerson(payload, draft.personName, category)
    const event = await findOrCreateEvent(payload, draft.eventName, draft.eventDate, draft.eventTier, category)
    await payload.create({
      collection: 'results',
      overrideAccess: true,
      data: {
        category,
        event,
        person,
        position: draft.position,
        score: draft.score,
        sourceUrl: draft.sourceUrl,
        checkedOn: new Date().toISOString(),
        status: 'pending',
        isDemo: false,
        notes: draft.credit,
      },
    })
  }
  console.log('Stored as pending. They do not affect a ranking until a second source is added and they are verified.')
}

async function findCategory(payload: Awaited<ReturnType<typeof scriptPayload>>, slug: string) {
  const found = await payload.find({
    collection: 'categories',
    where: { slug: { equals: slug } },
    limit: 1,
    overrideAccess: true,
  })
  if (!found.docs[0]) throw new Error(`No category "${slug}".`)
  return found.docs[0].id
}

async function findOrCreatePerson(payload: Awaited<ReturnType<typeof scriptPayload>>, name: string, category: number) {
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
      slug: uniqueSlug(name),
      personCode: newPersonCode(),
      nationality: '',
      status: 'active',
      categories: [category],
      isDemo: false,
      summary: 'Imported as a lead. Not confirmed, and not ranked until verified results exist.',
    },
  })
  return created.id
}

async function findOrCreateEvent(
  payload: Awaited<ReturnType<typeof scriptPayload>>,
  name: string,
  date: string,
  tier: number,
  category: number,
) {
  const slug = `${name}-${date}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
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
    data: { name, slug, category, startDate: date, tier, isDemo: false },
  })
  return created.id
}

function newPersonCode(): string {
  return `BOTP-${randomBytes(6).toString('hex').toUpperCase()}`
}

function uniqueSlug(name: string): string {
  return `${slugify(name) || 'person'}-${randomBytes(3).toString('hex')}`
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
