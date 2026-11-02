import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { adminFixturesToLive, type AdminFixture, type AdminFixtureFile } from '../lib/live/admin'

import { flag } from './import-shared'
import { ukToday } from '../lib/format'

const FILE = path.resolve('data/live/admin-fixtures.json')

/**
 * Appends one upcoming fixture to the private admin file.
 * The next `npm run live` locks it if the start time is still ahead.
 */
async function main() {
  const sport = flag('--sport')
  const id = flag('--id')
  const name = flag('--name')
  const startsAt = flag('--starts')
  const sideA = flag('--a')
  const sideB = flag('--b')
  const sourceUrl = flag('--source')
  if (!sport || !id || !name || !startsAt || !sideA || !sideB || !sourceUrl) {
    throw new Error('Required: --sport cricket|chess --id --name --starts ISO --a --b --source URL')
  }
  if (sport !== 'cricket' && sport !== 'chess') throw new Error('--sport must be cricket or chess.')
  const home = flag('--home')
  const file = JSON.parse(await readFile(FILE, 'utf8')) as AdminFixtureFile
  if (file.fixtures.some((fixture) => fixture.id === id)) throw new Error(`Fixture ${id} is already in ${FILE}.`)
  const fixture: AdminFixture = {
    id,
    sport,
    name,
    eventName: flag('--event') ?? name,
    startsAt,
    entrants: [
      { personId: sideA, side: 'a' },
      { personId: sideB, side: 'b' },
    ],
    cricketFormat: sport === 'cricket' ? (flag('--format') as AdminFixture['cricketFormat']) : undefined,
    timeControl: sport === 'chess' ? 'classical' : undefined,
    homeId: home ?? null,
    sourceUrl,
    checkedOn: flag('--checked-on') ?? ukToday(),
    credit: flag('--credit') ?? file.credit,
    venue: flag('--venue') ?? null,
    city: flag('--city') ?? null,
  }
  adminFixturesToLive({ schema: file.schema, credit: file.credit, fixtures: [...file.fixtures, fixture] })
  file.fixtures.push(fixture)
  file.fixtures.sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.id.localeCompare(b.id))
  await writeFile(FILE, `${JSON.stringify(file, null, 2)}\n`)
  console.log(`Added ${id}. It stays in the private track until the next live run locks it.`)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
