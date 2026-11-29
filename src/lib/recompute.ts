import type { Payload } from 'payload'

import { fidePlayer, logNameOnlyFideMatches } from './official/fide'
import { pickFreshest } from './snapshots'
import { fingerprint } from './scoring/fingerprint'
import { parseScoringConfig } from './scoring/config'
import { scoreCategory } from './scoring/engine'
import type { CricketFormat, CricketRole, ChessTimeControl, EnginePerson, EngineResult, EngineRow, PersonStatus, ResultStatus } from './scoring/types'
import { ukDay } from './format'

export type PublicRow = {
  personId: number
  personCode: string
  name: string
  slug: string
  isDemo: boolean
  rank: number | null
  score: number | null
  movement: number | null
  movementLabel: string
  resultCount: number
  coverage: number
  excludedInputs: string[]
  elo: number | null
  ratingDeviation: number | null
  ratingLow: number | null
  ratingHigh: number | null
  rankLow: number | null
  rankHigh: number | null
  lastResultDate: string | null
  components: { key: string; label: string; normalised: number | null }[]
}

type Id = number | string

function asId(value: unknown): Id | null {
  if (typeof value === 'number' || typeof value === 'string') return value
  if (value && typeof value === 'object' && 'id' in value) {
    const id = (value as { id?: unknown }).id
    if (typeof id === 'number' || typeof id === 'string') return id
  }
  return null
}

function dateOnly(value: unknown): string {
  const day = ukDay(value)
  if (day) return day
  throw new Error('A result is missing an event date.')
}

function previousRanks(ranked: unknown): Record<string, number> {
  if (!Array.isArray(ranked)) return {}
  const ranks: Record<string, number> = {}
  for (const row of ranked) {
    if (!row || typeof row !== 'object') continue
    const code = (row as { personCode?: unknown }).personCode
    const rank = (row as { rank?: unknown }).rank
    if (typeof code === 'string' && typeof rank === 'number') ranks[code] = rank
  }
  return ranks
}

function toPublic(row: EngineRow, person: { id: number; name: string; slug: string; isDemo?: boolean | null }): PublicRow {
  return {
    personId: person.id,
    personCode: row.personId,
    name: person.name,
    slug: person.slug,
    isDemo: Boolean(person.isDemo),
    rank: row.rank,
    score: row.score,
    movement: row.movement,
    movementLabel: row.movementLabel,
    resultCount: row.resultCount,
    coverage: row.coverage,
    excludedInputs: row.excludedInputs,
    elo: row.elo == null ? null : Math.round(row.elo),
    ratingDeviation: row.ratingDeviation,
    ratingLow: row.ratingLow,
    ratingHigh: row.ratingHigh,
    rankLow: row.rankLow,
    rankHigh: row.rankHigh,
    lastResultDate: row.lastResultDate,
    components: row.components.map((component) => ({
      key: component.key,
      label: component.label,
      normalised: component.normalised == null ? null : Math.round(component.normalised * 10) / 10,
    })),
  }
}

/**
 * `pagination: false` still honours `limit`, so a category with more than a few
 * thousand results was only partly scored, and which rows were kept depended on
 * insert order. Page until the collection is exhausted.
 */
async function findAll(payload: Payload, args: Parameters<Payload['find']>[0]): Promise<any[]> {
  const docs: any[] = []
  let page = 1
  while (page <= 200) {
    const found = await payload.find({ ...args, limit: 1000, page, pagination: true })
    docs.push(...found.docs)
    if (!found.hasNextPage) return docs
    page += 1
  }
  throw new Error(`Too many ${String(args.collection)} rows to recompute in one pass.`)
}

function chessOfficialRatings(people: { personCode: string; name: string }[]): Record<string, number> {
  logNameOnlyFideMatches()
  const ratings: Record<string, number> = {}
  for (const person of people) {
    const row = fidePlayer(person.name)
    if (row) ratings[person.personCode] = row.input
  }
  return ratings
}

export async function recomputeCategory(
  payload: Payload,
  options: { categorySlug: string; asOf: string; kind?: 'recompute' | 'weekly' },
): Promise<{ id: Id; fingerprint: string; ranked: number; provisional: number }> {
  const kind = options.kind ?? 'recompute'
  const categoryResult = await payload.find({
    collection: 'categories',
    where: { slug: { equals: options.categorySlug } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const category = categoryResult.docs[0]
  if (!category) throw new Error(`No category with slug "${options.categorySlug}".`)
  if (category.kind === 'hub') throw new Error(`${category.name} is a hub and is not scored.`)

  const versionId = asId(category.methodologyVersion)
  if (versionId == null) throw new Error(`${category.name} has no methodology version.`)
  const version = await payload.findByID({
    collection: 'methodology-versions',
    id: versionId,
    depth: 0,
    overrideAccess: true,
  })
  const config = parseScoringConfig(version.config)

  const people = await findAll(payload, {
    collection: 'people',
    where: { categories: { equals: category.id } },
    depth: 0,
    overrideAccess: true,
  })
  const byCode = new Map(people.map((person) => [String(person.personCode), person]))

  const eventDocs = await findAll(payload, {
    collection: 'events',
    where: { category: { equals: category.id } },
    depth: 0,
    overrideAccess: true,
  })
  const events = new Map(eventDocs.map((event) => [String(event.id), event]))

  const resultDocs = await findAll(payload, {
    collection: 'results',
    where: { category: { equals: category.id } },
    depth: 0,
    overrideAccess: true,
  })

  const enginePeople: EnginePerson[] = people.map((person) => ({
    id: person.personCode,
    status: person.status as PersonStatus,
  }))

  const engineResults: EngineResult[] = []
  for (const result of resultDocs) {
    const person = byCode.get(
      people.find((candidate) => candidate.id === asId(result.person))?.personCode ?? '',
    )
    const personDoc = people.find((candidate) => candidate.id === asId(result.person))
    const event = events.get(String(asId(result.event)))
    if (!personDoc || !event) continue
    const opponentDoc = people.find((candidate) => candidate.id === asId(result.opponent))
    const detail = result as typeof result & {
      margin?: number | null
      cricketFormat?: CricketFormat | null
      cricketRole?: CricketRole | null
      timeControl?: ChessTimeControl | null
    }
    engineResults.push({
      id: String(result.id),
      personId: personDoc.personCode,
      opponentId: opponentDoc?.personCode ?? null,
      eventId: String(event.id),
      eventDate: dateOnly(event.startDate),
      eventTier: event.tier,
      position: result.position,
      score: result.score,
      outcome: result.outcome,
      officialPercentile: result.officialPercentile,
      margin: detail.margin,
      cricketFormat: detail.cricketFormat,
      cricketRole: detail.cricketRole,
      timeControl: detail.timeControl,
      status: result.status as ResultStatus,
      secondSourceUrl: result.secondSourceUrl,
    })
    void person
  }

  const prior = await payload.find({
    collection: 'ranking-snapshots',
    where: {
      and: [{ category: { equals: category.id } }, { asOf: { less_than: options.asOf } }],
    },
    sort: '-asOf',
    limit: 12,
    depth: 0,
    overrideAccess: true,
  })
  const priorDoc = pickFreshest(
    prior.docs.map((doc) => ({
      doc,
      asOf: ukDay(doc.asOf) ?? '',
      computedAt: typeof doc.computedAt === 'string' ? doc.computedAt : '',
    })),
  )?.doc

  const officialByPerson =
    options.categorySlug === 'chess' ? chessOfficialRatings(people.map((person) => ({ personCode: String(person.personCode), name: String(person.name) }))) : undefined
  const output = scoreCategory({
    config,
    people: enginePeople,
    results: engineResults,
    asOf: options.asOf,
    previousRanks: previousRanks(priorDoc?.ranked),
    officialByPerson,
  })

  const publicOf = (rows: EngineRow[]) =>
    rows.flatMap((row) => {
      const person = byCode.get(row.personId)
      if (!person) return []
      return [toPublic(row, person)]
    })

  const ranked = publicOf(output.ranked)
  const provisional = publicOf(output.provisional)
  const inactive = publicOf(output.inactive)
  const digest = fingerprint({
    methodologyVersionId: version.id,
    versionLabel: version.versionLabel,
    config,
    asOf: options.asOf,
    officialByPerson: officialByPerson ?? {},
    people: enginePeople.map((person) => ({ id: person.id, status: person.status })).sort((a, b) => a.id.localeCompare(b.id)),
    results: engineResults
      .map((result) => ({
        id: result.id,
        personId: result.personId,
        opponentId: result.opponentId ?? null,
        eventId: result.eventId,
        eventDate: result.eventDate,
        eventTier: result.eventTier,
        position: result.position ?? null,
        score: result.score ?? null,
        outcome: result.outcome ?? null,
        officialPercentile: result.officialPercentile ?? null,
        margin: result.margin ?? null,
        cricketFormat: result.cricketFormat ?? null,
        cricketRole: result.cricketRole ?? null,
        timeControl: result.timeControl ?? null,
        status: result.status,
        hasSecondSource: Boolean(result.secondSourceUrl && result.secondSourceUrl.trim()),
      }))
      .sort((a, b) => a.id.localeCompare(b.id)),
  })

  const created = await payload.create({
    collection: 'ranking-snapshots',
    overrideAccess: true,
    data: {
      title: `${category.name} ${kind} ${options.asOf}`,
      category: category.id,
      methodologyVersion: version.id,
      versionLabel: version.versionLabel,
      kind,
      asOf: options.asOf,
      computedAt: new Date().toISOString(),
      fingerprint: digest,
      containsDemoData: people.some((person) => person.isDemo) || resultDocs.some((result) => result.isDemo),
      configSnapshot: config,
      ranked,
      provisional,
      inactive,
      summary: {
        leader: ranked[0]?.name ?? null,
        leaderScore: ranked[0]?.score ?? null,
        ranked: ranked.length,
        provisional: provisional.length,
        inactive: inactive.length,
        status: config.status,
        version: config.version,
      },
    },
  })

  return { id: created.id, fingerprint: digest, ranked: ranked.length, provisional: provisional.length }
}
