import 'dotenv/config'
import { createHash, randomBytes } from 'node:crypto'
import { execFile } from 'node:child_process'
import { mkdir, readFile, readdir, rm, writeFile, copyFile } from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'

import { parseCricsheetMatch } from '../importers/cricsheet'
import { assertCollectionAllowed, CRICSHEET_CREDIT, LICHESS_CREDIT } from '../importers/policy'
import { fidePlayer, logNameOnlyFideMatches } from '../lib/official/fide'
import { lastCurlHeaders, SNAPSHOT_USER_AGENT, zipDownloadProblem } from '../lib/licensed/zip-download'
import { slugify } from '../lib/text'

import { enabled, flag } from './import-shared'


const execFileAsync = promisify(execFile)

const CHESS_FILE = path.resolve('data/backtests/chess.json')
const CRICSHEET_CACHE = path.resolve('data/backtests/cache/cricsheet')
const CRICSHEET_PIN = path.resolve('data/licensed/cricsheet')
const LICHESS_INDEX = 'https://lichess.org/api'
const CRICSHEET_INDEX = 'https://cricsheet.org/downloads/'

const PACKS = [
  { format: 'test' as const, name: 'tests_male_json.zip', url: 'https://cricsheet.org/downloads/tests_male_json.zip' },
  { format: 'odi' as const, name: 'odis_male_json.zip', url: 'https://cricsheet.org/downloads/odis_male_json.zip' },
  { format: 't20' as const, name: 't20s_male_json.zip', url: 'https://cricsheet.org/downloads/t20s_male_json.zip' },
]

const SINGLE_SOURCE_NOTE =
  'Single licensed open dataset. The second URL is the collection index, not an independent check.'

/**
 * Loads licensed open data into Payload tables as verified, non-demo results, then
 * leaves recompute to `npm run recompute`. Off unless --enable is passed.
 *
 * Chess is read from the committed Lichess CC0 file data/backtests/chess.json.
 * That step does not download from Lichess. Cricket downloads the Cricsheet
 * men's international packs (ODC-By) and falls back to data/licensed/cricsheet
 * when the response is not a zip.
 *
 * Results are marked verified so they can enter a ranking. A second source URL is
 * required by the schema; here it is the collection index for the same dataset.
 */
async function main() {
  if (!enabled('Licensed rankings import')) return
  const from = flag('--from') ?? '2025-11-01'
  const to = flag('--to') ?? new Date().toISOString().slice(0, 10)
  const chessFile = flag('--chess-file') ?? CHESS_FILE
  const commit = process.argv.includes('--commit')
  logNameOnlyFideMatches()
  const chessRecords = await loadChess(chessFile, from, to)
  const cricketRecords = await loadCricket(from, to)
  console.log(LICHESS_CREDIT)
  console.log(`Chess: ${chessRecords.people} players, ${chessRecords.results} games, ${chessRecords.from} to ${chessRecords.to}.`)
  console.log(CRICSHEET_CREDIT)
  console.log(
    `Cricket: ${cricketRecords.people} players, ${cricketRecords.results} batting innings, ${cricketRecords.from} to ${cricketRecords.to}.`,
  )
  if (!commit) {
    console.log('Dry run. Pass --commit to write them to the local database. Then run npm run recompute -- --category chess and --category cricket.')
    return
  }
  await insertAll(chessRecords, cricketRecords)
}

type Prepared = {
  sport: 'chess' | 'cricket'
  people: number
  results: number
  from: string | null
  to: string | null
  personRows: PersonRow[]
  eventRows: EventRow[]
  resultRows: ResultRow[]
}

type PersonRow = { key: string; name: string; slug: string; code: string; summary: string }
type EventRow = { key: string; name: string; slug: string; date: string; tier: number }
type ResultRow = {
  eventKey: string
  personKey: string
  opponentKey: string | null
  outcome: 'win' | 'loss' | 'draw' | null
  position: number | null
  score: number | null
  sourceUrl: string
  secondSourceUrl: string
  checkedOn: string
  format: 'test' | 'odi' | 't20' | null
  role: 'batting' | null
  timeControl: 'classical' | 'rapid' | 'blitz' | 'bullet' | null
  notes: string
  officialPercentile: number | null
}

async function loadChess(file: string, from: string, to: string): Promise<Prepared> {
  await assertLocalJson(file)
  const dataset = JSON.parse(await readFile(file, 'utf8')) as {
    records: Array<{
      eventDate: string
      eventName: string
      eventTier: number
      personId: string
      opponentId: string | null
      outcome: 'win' | 'loss' | 'draw'
      scoreable?: boolean
      timeControl?: 'classical' | 'rapid' | 'blitz' | 'bullet' | null
      sourceUrl: string
      checkedOn: string
      credit?: string
    }>
  }
  const people = new Map<string, PersonRow>()
  const events = new Map<string, EventRow>()
  const results: ResultRow[] = []
  let min: string | null = null
  let max: string | null = null
  for (const record of dataset.records) {
    if (record.scoreable === false) continue
    if (record.eventDate < from || record.eventDate > to) continue
    if (!record.personId || !record.sourceUrl) continue
    assertCollectionAllowed(record.sourceUrl)
    const person = upsertPerson(people, 'chess', record.personId, 'Lichess broadcast lead. CC0. https://lichess.org/')
    const opponent = record.opponentId
      ? upsertPerson(people, 'chess', record.opponentId, 'Lichess broadcast lead. CC0. https://lichess.org/')
      : null
    const event = upsertEvent(events, record.eventName, record.eventDate, record.eventTier, 'chess')
    results.push({
      eventKey: event.key,
      personKey: person.key,
      opponentKey: opponent?.key ?? null,
      outcome: record.outcome,
      position: null,
      score: null,
      sourceUrl: record.sourceUrl,
      secondSourceUrl: LICHESS_INDEX,
      checkedOn: record.checkedOn,
      format: null,
      role: null,
      timeControl: record.timeControl ?? 'classical',
      notes: `${record.credit ?? LICHESS_CREDIT} ${SINGLE_SOURCE_NOTE}`,
      officialPercentile: fidePlayer(record.personId)?.input ?? null,
    })
    min = earlier(min, record.eventDate)
    max = later(max, record.eventDate)
  }
  return {
    sport: 'chess',
    people: people.size,
    results: results.length,
    from: min,
    to: max,
    personRows: [...people.values()],
    eventRows: [...events.values()],
    resultRows: results,
  }
}

async function loadCricket(from: string, to: string): Promise<Prepared> {
  const people = new Map<string, PersonRow>()
  const events = new Map<string, EventRow>()
  const results: ResultRow[] = []
  let min: string | null = null
  let max: string | null = null
  await mkdir(CRICSHEET_CACHE, { recursive: true })
  for (const pack of PACKS) {
    assertCollectionAllowed(pack.url)
    const zip = await download(pack.url, path.join(CRICSHEET_CACHE, pack.name), pack.name)
    const dir = path.join(CRICSHEET_CACHE, `${pack.format}-import`)
    await rm(dir, { recursive: true, force: true })
    await execFileAsync('unzip', ['-q', '-o', zip, '-d', dir])
    const jsonFiles = (await readdir(dir)).filter((name) => name.endsWith('.json')).map((name) => path.join(dir, name))
    console.error(`${pack.format}: ${jsonFiles.length} files`)
    for (const file of jsonFiles) {
      const matchId = path.basename(file, '.json')
      const document = JSON.parse(await readFile(file, 'utf8')) as unknown
      const sourceUrl = `${pack.url}#${matchId}`
      let drafts
      try {
        drafts = parseCricsheetMatch(document, sourceUrl)
      } catch {
        continue
      }
      if (drafts.length === 0) continue
      const eventDate = drafts[0].eventDate
      if (eventDate < from || eventDate > to) continue
      const event = upsertEvent(events, drafts[0].eventName, eventDate, drafts[0].eventTier, 'cricket')
      for (const draft of drafts) {
        const person = upsertPerson(
          people,
          'cricket',
          draft.personName,
          'Imported from Cricsheet as a batting innings. ODC-By. https://cricsheet.org/',
        )
        results.push({
          eventKey: event.key,
          personKey: person.key,
          opponentKey: null,
          outcome: null,
          position: draft.position ?? null,
          score: draft.score ?? null,
          sourceUrl: draft.sourceUrl,
          secondSourceUrl: CRICSHEET_INDEX,
          checkedOn: to,
          format: pack.format,
          role: 'batting',
          timeControl: null,
          notes: `${draft.credit} ${SINGLE_SOURCE_NOTE}`,
          officialPercentile: null,
        })
      }
      min = earlier(min, eventDate)
      max = later(max, eventDate)
    }
    await rm(dir, { recursive: true, force: true })
  }
  return {
    sport: 'cricket',
    people: people.size,
    results: results.length,
    from: min,
    to: max,
    personRows: [...people.values()],
    eventRows: [...events.values()],
    resultRows: results,
  }
}

function upsertPerson(people: Map<string, PersonRow>, sport: string, name: string, summary: string): PersonRow {
  const key = `${sport}:${name}`
  const existing = people.get(key)
  if (existing) return existing
  const base = slugify(name) || 'player'
  const hash = createHash('sha256').update(key).digest('hex').slice(0, 8)
  const row: PersonRow = {
    key,
    name,
    slug: `${base}-${hash}`,
    code: `BOTP-${hash.toUpperCase()}`,
    summary,
  }
  people.set(key, row)
  return row
}

function upsertEvent(events: Map<string, EventRow>, name: string, date: string, tier: number, sport: 'chess' | 'cricket'): EventRow {
  const key = `${sport}|${name}|${date}`
  const existing = events.get(key)
  if (existing) return existing
  const slug = `${sport}-${name}-${date}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  const row: EventRow = { key, name, slug: slug.slice(0, 180) || `${sport}-${randomBytes(3).toString('hex')}`, date, tier }
  events.set(key, row)
  return row
}

function earlier(current: string | null, value: string): string {
  return !current || value < current ? value : current
}

function later(current: string | null, value: string): string {
  return !current || value > current ? value : current
}

async function assertLocalJson(file: string): Promise<void> {
  let body: Buffer
  try {
    body = await readFile(file)
  } catch {
    throw new Error(`Chess file ${file} is missing. The Lichess extract is committed at data/backtests/chess.json and is not downloaded.`)
  }
  const start = body.subarray(0, 64).toString('utf8').trimStart().toLowerCase()
  if (start.startsWith('<') || start.startsWith('<!doctype')) {
    throw new Error(`Chess file ${file} looks like HTML, not the CC0 Lichess extract. First bytes ${JSON.stringify(start.slice(0, 48))}`)
  }
  if (!start.startsWith('{') && !start.startsWith('[')) {
    throw new Error(`Chess file ${file} is not JSON. First bytes ${JSON.stringify(start.slice(0, 48))}`)
  }
}

async function fileIsZip(file: string): Promise<boolean> {
  try {
    const body = await readFile(file)
    return zipDownloadProblem({ status: 200, contentType: 'application/zip', body }) == null
  } catch {
    return false
  }
}

async function pinnedZip(name: string): Promise<string | null> {
  const file = path.join(CRICSHEET_PIN, name)
  const sumsPath = path.join(CRICSHEET_PIN, 'SHA256SUMS')
  let sums = ''
  try {
    sums = await readFile(sumsPath, 'utf8')
  } catch {
    return null
  }
  const line = sums.split('\n').find((entry) => entry.trim().endsWith(`  ${name}`) || entry.trim().endsWith(` ${name}`))
  if (!line) return null
  const expected = line.trim().split(/\s+/)[0]
  let body: Buffer
  try {
    body = await readFile(file)
  } catch {
    return null
  }
  const actual = createHash('sha256').update(body).digest('hex')
  if (actual !== expected) {
    throw new Error(`Pinned Cricsheet file ${name} does not match SHA256SUMS. Expected ${expected}, got ${actual}.`)
  }
  if (zipDownloadProblem({ status: 200, contentType: 'application/zip', body })) {
    throw new Error(`Pinned Cricsheet file ${name} is not a zip.`)
  }
  return file
}

async function download(url: string, dest: string, packName: string): Promise<string> {
  if (await fileIsZip(dest)) {
    console.error(`using cached ${path.basename(dest)}`)
    return dest
  }
  await rm(dest, { force: true })
  await mkdir(path.dirname(dest), { recursive: true })
  const partial = `${dest}.partial`
  const headerPath = `${dest}.headers`
  await rm(partial, { force: true })
  console.error(`downloading ${url}`)
  let curlError = ''
  let status = 0
  let contentType = ''
  let body = Buffer.alloc(0)
  try {
    const result = await execFileAsync('curl', [
      '--retry', '5',
      '--retry-all-errors',
      '--retry-delay', '2',
      '--connect-timeout', '20',
      '--max-time', '180',
      '-L',
      '-A', SNAPSHOT_USER_AGENT,
      '-D', headerPath,
      '-o', partial,
      '-w', '%{http_code}',
      url,
    ])
    status = Number(result.stdout.trim() || 0)
    const headers = await readFile(headerPath, 'utf8').catch(() => '')
    const parsed = lastCurlHeaders(headers)
    if (!status) status = parsed.status
    contentType = parsed.contentType
    body = await readFile(partial).catch(() => Buffer.alloc(0))
  } catch (error) {
    curlError = error instanceof Error ? error.message.split('\n')[0] : String(error)
    body = await readFile(partial).catch(() => Buffer.alloc(0))
    const headers = await readFile(headerPath, 'utf8').catch(() => '')
    const parsed = lastCurlHeaders(headers)
    status = parsed.status || status
    contentType = parsed.contentType
  } finally {
    await rm(headerPath, { force: true })
  }
  const problem = curlError
    ? `curl failed (${curlError}). ${zipDownloadProblem({ status: status || 0, contentType, body }) ?? `first bytes ${body.subarray(0, 48).toString('utf8').replace(/[^\x20-\x7e]/g, '.')}`}`
    : zipDownloadProblem({ status, contentType, body })
  if (!problem) {
    await copyFile(partial, dest)
    await rm(partial, { force: true })
    return dest
  }
  await rm(partial, { force: true })
  const pinned = await pinnedZip(packName).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error)
    throw new Error(`Download of ${url} is not a zip. ${problem} Pinned copy could not be used: ${message}`)
  })
  if (!pinned) {
    throw new Error(`Download of ${url} is not a zip. ${problem} No pinned copy is available.`)
  }
  console.error(`live download of ${url} is not a zip (${problem}). Using the pinned ODC-By extract ${path.basename(pinned)}.`)
  return pinned
}

async function insertAll(chess: Prepared, cricket: Prepared) {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL is not set.')
  const work = path.resolve('data/backtests/cache/import-sql')
  await mkdir(work, { recursive: true })
  const sqlPath = path.join(work, 'load.sql')
  const sql: string[] = []
  sql.push('BEGIN;')
  const categories = await categoryIds()
  const now = new Date().toISOString()
  const next = await nextIds()
  const personId = new Map<string, number>()
  const eventId = new Map<string, number>()

  const addPeople = (rows: PersonRow[], categoryId: number) => {
    for (const row of rows) {
      const id = next.people++
      personId.set(row.key, id)
      sql.push(
        `INSERT INTO people (id, person_code, name, slug, status, summary, is_demo, search_text, updated_at, created_at) VALUES (${id}, ${lit(row.code)}, ${lit(row.name)}, ${lit(row.slug)}, 'active', ${lit(row.summary)}, false, ${lit(row.name.toLowerCase())}, ${lit(now)}::timestamptz, ${lit(now)}::timestamptz);`,
      )
      const relId = next.peopleRels++
      sql.push(
        `INSERT INTO people_rels (id, "order", parent_id, path, categories_id) VALUES (${relId}, 1, ${id}, 'categories', ${categoryId});`,
      )
    }
  }
  const addEvents = (rows: EventRow[], categoryId: number) => {
    for (const row of rows) {
      const id = next.events++
      eventId.set(row.key, id)
      sql.push(
        `INSERT INTO events (id, name, slug, category_id, start_date, tier, is_demo, updated_at, created_at) VALUES (${id}, ${lit(row.name)}, ${lit(row.slug)}, ${categoryId}, ${lit(row.date)}::timestamptz, ${row.tier}, false, ${lit(now)}::timestamptz, ${lit(now)}::timestamptz);`,
      )
    }
  }
  const addResults = (rows: ResultRow[], categoryId: number) => {
    for (const row of rows) {
      const id = next.results++
      const person = personId.get(row.personKey)
      const event = eventId.get(row.eventKey)
      const opponent = row.opponentKey ? (personId.get(row.opponentKey) ?? null) : null
      if (person == null || event == null) throw new Error(`Missing person or event for result ${id}`)
      const label = lit('imported licensed result')
      sql.push(
        `INSERT INTO results (id, label, category_id, event_id, person_id, opponent_id, outcome, position, score, official_percentile, source_url, second_source_url, checked_on, status, cricket_format, cricket_role, time_control, is_demo, notes, updated_at, created_at) VALUES (${id}, ${label}, ${categoryId}, ${event}, ${person}, ${opponent ?? 'NULL'}, ${row.outcome ? lit(row.outcome) : 'NULL'}, ${row.position ?? 'NULL'}, ${row.score ?? 'NULL'}, ${row.officialPercentile ?? 'NULL'}, ${lit(row.sourceUrl)}, ${lit(row.secondSourceUrl)}, ${lit(row.checkedOn)}::timestamptz, 'verified', ${row.format ? lit(row.format) : 'NULL'}, ${row.role ? lit(row.role) : 'NULL'}, ${row.timeControl ? lit(row.timeControl) : 'NULL'}, false, ${lit(row.notes)}, ${lit(now)}::timestamptz, ${lit(now)}::timestamptz);`,
      )
    }
  }

  addPeople(chess.personRows, categories.chess)
  addEvents(chess.eventRows, categories.chess)
  addResults(chess.resultRows, categories.chess)
  addPeople(cricket.personRows, categories.cricket)
  addEvents(cricket.eventRows, categories.cricket)
  addResults(cricket.resultRows, categories.cricket)
  sql.push(`SELECT setval('people_id_seq', (SELECT COALESCE(MAX(id), 1) FROM people));`)
  sql.push(`SELECT setval('events_id_seq', (SELECT COALESCE(MAX(id), 1) FROM events));`)
  sql.push(`SELECT setval('results_id_seq', (SELECT COALESCE(MAX(id), 1) FROM results));`)
  sql.push(`SELECT setval('people_rels_id_seq', (SELECT COALESCE(MAX(id), 1) FROM people_rels));`)
  sql.push('COMMIT;')
  await writeFile(sqlPath, sql.join('\n'))
  console.log(`Writing ${chess.resultRows.length + cricket.resultRows.length} results…`)
  await runPsql(url, ['-v', 'ON_ERROR_STOP=1', '-f', sqlPath])
  await rm(sqlPath, { force: true })
  console.log('Stored as verified, non-demo results. Run npm run recompute -- --category chess and --category cricket.')
}

function lit(value: string): string {
  return `'${value.replace(/'/g, "''")}'`
}

async function categoryIds(): Promise<{ chess: number; cricket: number }> {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL is not set.')
  const out = await runPsql(url, ['-tAc', "SELECT slug || ':' || id FROM categories WHERE slug IN ('chess','cricket');"])
  const map = new Map<string, number>()
  for (const line of out.split('\n').map((row) => row.trim()).filter(Boolean)) {
    const [slug, id] = line.split(':')
    map.set(slug, Number(id))
  }
  const chess = map.get('chess')
  const cricket = map.get('cricket')
  if (!chess || !cricket) throw new Error('Chess and cricket categories must already exist. Run the seed first.')
  return { chess, cricket }
}

async function nextIds(): Promise<{ people: number; events: number; results: number; peopleRels: number }> {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL is not set.')
  const out = await runPsql(
    url,
    [
      '-tAc',
      "SELECT 'people:' || COALESCE(MAX(id),0)+1 FROM people UNION ALL SELECT 'events:' || COALESCE(MAX(id),0)+1 FROM events UNION ALL SELECT 'results:' || COALESCE(MAX(id),0)+1 FROM results UNION ALL SELECT 'rels:' || COALESCE(MAX(id),0)+1 FROM people_rels;",
    ],
  )
  const map = new Map<string, number>()
  for (const line of out.split('\n').map((row) => row.trim()).filter(Boolean)) {
    const [key, id] = line.split(':')
    map.set(key, Number(id))
  }
  return {
    people: map.get('people') ?? 1,
    events: map.get('events') ?? 1,
    results: map.get('results') ?? 1,
    peopleRels: map.get('rels') ?? 1,
  }
}

async function runPsql(url: string, args: string[]): Promise<string> {
  const parsed = new URL(url)
  const env = { ...process.env, PGPASSWORD: decodeURIComponent(parsed.password || '') }
  const result = await execFileAsync(
    'psql',
    ['-h', parsed.hostname, '-p', parsed.port || '5432', '-U', decodeURIComponent(parsed.username || ''), '-d', parsed.pathname.replace(/^\//, ''), ...args],
    { env, maxBuffer: 32 * 1024 * 1024 },
  )
  return result.stdout
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
