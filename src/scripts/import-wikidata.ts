import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'

import { assertCollectionAllowed, WIKIDATA_CREDIT } from '../importers/policy'
import { parseWikidataPeople } from '../importers/wikidata'

import { slugify } from '../lib/text'

import { enabled, flag } from './import-shared'
import { scriptPayload } from './payload'

/**
 * Optional Wikidata lead importer. Off unless --enable is passed.
 * CC0 identifiers only. Does not create results. A QID is not confirmation.
 */
async function main() {
  if (!enabled('Wikidata import')) return
  const file = flag('--file')
  const source = flag('--source') ?? 'https://query.wikidata.org/sparql'
  if (!file) {
    throw new Error('Usage: npm run import:wikidata -- --enable --file sparql.json [--category chess] [--commit]')
  }
  assertCollectionAllowed(source)
  const leads = parseWikidataPeople(JSON.parse(await readFile(file, 'utf8')) as unknown)
  console.log(WIKIDATA_CREDIT)
  console.log(`${leads.length} person leads. No results are created.`)
  if (!process.argv.includes('--commit')) {
    console.log(JSON.stringify(leads, null, 2))
    console.log('Dry run. Pass --commit to store the leads. They stay unranked without verified results.')
    return
  }
  const payload = await scriptPayload()
  const slug = flag('--category') ?? 'chess'
  const category = await payload.find({
    collection: 'categories',
    where: { slug: { equals: slug } },
    limit: 1,
    overrideAccess: true,
  })
  if (!category.docs[0]) throw new Error(`No category "${slug}".`)
  for (const lead of leads) {
    assertCollectionAllowed(lead.sourceUrl)
    const found = await payload.find({
      collection: 'people',
      where: { wikidataQid: { equals: lead.wikidataQid } },
      limit: 1,
      overrideAccess: true,
    })
    if (found.docs[0]) {
      console.log(`Already stored ${lead.wikidataQid}.`)
      continue
    }
    await payload.create({
      collection: 'people',
      overrideAccess: true,
      data: {
        name: lead.name,
        slug: `${slugify(lead.name) || 'person'}-${randomBytes(3).toString('hex')}`,
        personCode: `BOTP-${randomBytes(6).toString('hex').toUpperCase()}`,
        wikidataQid: lead.wikidataQid,
        status: 'active',
        categories: [category.docs[0].id],
        isDemo: false,
        summary: `${lead.credit} Lead only. Not a verified result.`,
      },
    })
  }
  console.log('Leads stored. They will not appear in a ranking until verified results exist.')
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})