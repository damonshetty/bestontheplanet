import configPromise from '@payload-config'
import { getPayload, type Payload } from 'payload'

import type { PublicRow } from './recompute'
import { parseScoringConfig } from './scoring/config'
import type { ScoringConfig } from './scoring/types'

export async function db(): Promise<Payload> {
  const config = await configPromise
  return getPayload({ config })
}

export type ParentLink = { name: string; slug: string }

export type CategoryCard = {
  id: number
  name: string
  slug: string
  kind: 'hub' | 'ranking'
  summary: string
  objectivity: string | null
  status: string
  parent: ParentLink | null
  leader: string | null
  leaderScore: number | null
  movementLabel: string | null
  movement: number | null
  asOf: string | null
}

export type MethodLink = {
  name: string
  slug: string
  versionLabel: string
  status: string
}

export type CategoryDetail = CategoryCard & {
  windowMonths: number | null
  decayHalfLifeMonths: number | null
  minActivity: number | null
  ancestors: ParentLink[]
  method: MethodLink | null
  config: ScoringConfig | null
  children: CategoryCard[]
}

export type SnapshotView = {
  asOf: string
  computedAt: string
  kind: string
  versionLabel: string
  methodSlug: string | null
  methodName: string | null
  status: string | null
  ranked: PublicRow[]
  provisional: PublicRow[]
  inactive: PublicRow[]
}

export type PersonView = {
  id: number
  personCode: string
  name: string
  slug: string
  nationality: string | null
  status: string
  isDemo: boolean
  summary: string | null
  aliases: string[]
  wikidataQid: string | null
}

export type SearchHit = PersonView & { categorySlug: string | null }

export type ResultView = {
  id: number
  eventName: string
  eventDate: string
  tier: number | null
  outcome: string | null
  position: number | null
  score: number | null
  opponent: string | null
  sourceUrl: string
  secondSourceUrl: string | null
  checkedOn: string
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null
}

function isRow(value: unknown): value is PublicRow {
  if (!value || typeof value !== 'object') return false
  const row = value as Partial<PublicRow>
  return typeof row.personCode === 'string' && typeof row.name === 'string' && typeof row.slug === 'string'
}

export function readRows(value: unknown): PublicRow[] {
  if (!Array.isArray(value)) return []
  return value.filter(isRow)
}

function parentOf(value: unknown): ParentLink | null {
  if (!value || typeof value !== 'object') return null
  const record = value as { name?: unknown; slug?: unknown }
  if (typeof record.name !== 'string' || typeof record.slug !== 'string') return null
  return { name: record.name, slug: record.slug }
}

function ancestorsOf(category: { parent?: unknown }): ParentLink[] {
  const chain: ParentLink[] = []
  let current: unknown = category.parent
  let guard = 0
  while (current && typeof current === 'object' && guard < 5) {
    const link = parentOf(current)
    if (!link) break
    chain.unshift(link)
    current = (current as { parent?: unknown }).parent
    guard += 1
  }
  return chain
}

async function latestSnapshot(payload: Payload, categoryId: number): Promise<SnapshotView | null> {
  const found = await payload.find({
    collection: 'ranking-snapshots',
    where: { category: { equals: categoryId } },
    sort: '-asOf',
    limit: 1,
    depth: 1,
    overrideAccess: true,
  })
  const doc = found.docs[0]
  if (!doc) return null
  const method = doc.methodologyVersion
  const methodRecord = method && typeof method === 'object' ? method : null
  const configStatus = text((doc.summary as { status?: unknown } | null)?.status)
  return {
    asOf: text(doc.asOf)?.slice(0, 10) ?? '',
    computedAt: text(doc.computedAt) ?? '',
    kind: text(doc.kind) ?? 'recompute',
    versionLabel: text(doc.versionLabel) ?? '',
    methodSlug: methodRecord ? text(methodRecord.slug) : null,
    methodName: methodRecord ? text(methodRecord.name) : null,
    status: configStatus ?? (methodRecord ? text(methodRecord.status) : null),
    ranked: readRows(doc.ranked),
    provisional: readRows(doc.provisional),
    inactive: readRows(doc.inactive),
  }
}

function cardFrom(doc: {
  id: number
  name: string
  slug: string
  kind: 'hub' | 'ranking'
  summary?: string | null
  objectivity?: 'high' | 'medium' | 'low' | null
  status: 'draft' | 'approved' | 'published' | 'retired'
  parent?: unknown
}, snapshot: SnapshotView | null): CategoryCard {
  const leader = snapshot?.ranked[0]
  return {
    id: doc.id,
    name: doc.name,
    slug: doc.slug,
    kind: doc.kind,
    summary: doc.summary ?? '',
    objectivity: doc.objectivity ?? null,
    status: doc.status,
    parent: parentOf(doc.parent),
    leader: leader?.name ?? null,
    leaderScore: leader?.score ?? null,
    movementLabel: leader?.movementLabel ?? null,
    movement: leader?.movement ?? null,
    asOf: snapshot?.asOf ?? null,
  }
}

export async function getHome(): Promise<{ rankings: CategoryCard[]; hubs: CategoryCard[] }> {
  const payload = await db()
  const found = await payload.find({
    collection: 'categories',
    limit: 100,
    depth: 1,
    sort: 'name',
    overrideAccess: true,
    pagination: false,
  })
  const cards = await Promise.all(
    found.docs.map(async (doc) => cardFrom(doc, doc.kind === 'ranking' ? await latestSnapshot(payload, doc.id) : null)),
  )
  return {
    rankings: cards.filter((card) => card.kind === 'ranking'),
    hubs: cards.filter((card) => card.kind === 'hub'),
  }
}

export async function getCategory(slug: string): Promise<{ category: CategoryDetail; snapshot: SnapshotView | null } | null> {
  const payload = await db()
  const found = await payload.find({
    collection: 'categories',
    where: { slug: { equals: slug } },
    limit: 1,
    depth: 2,
    overrideAccess: true,
  })
  const doc = found.docs[0]
  if (!doc) return null
  const childrenResult = await payload.find({
    collection: 'categories',
    where: { parent: { equals: doc.id } },
    sort: 'name',
    limit: 50,
    depth: 0,
    overrideAccess: true,
  })
  const snapshot = doc.kind === 'ranking' ? await latestSnapshot(payload, doc.id) : null
  const method = doc.methodologyVersion && typeof doc.methodologyVersion === 'object' ? doc.methodologyVersion : null
  let config: ScoringConfig | null = null
  if (method?.config) {
    try {
      config = parseScoringConfig(method.config)
    } catch {
      config = null
    }
  }
  const children = await Promise.all(
    childrenResult.docs.map(async (child) =>
      cardFrom(child, child.kind === 'ranking' ? await latestSnapshot(payload, child.id) : null),
    ),
  )
  return {
    category: {
      ...cardFrom(doc, snapshot),
      windowMonths: doc.windowMonths ?? null,
      decayHalfLifeMonths: doc.decayHalfLifeMonths ?? null,
      minActivity: doc.minActivity ?? null,
      ancestors: ancestorsOf(doc),
      method: method
        ? {
            name: method.name,
            slug: method.slug,
            versionLabel: method.versionLabel,
            status: method.status,
          }
        : null,
      config,
      children,
    },
    snapshot,
  }
}

export async function getPerson(categorySlug: string, personSlug: string): Promise<{
  category: CategoryDetail
  snapshot: SnapshotView | null
  person: PersonView
  row: PublicRow | null
  results: ResultView[]
} | null> {
  const loaded = await getCategory(categorySlug)
  if (!loaded || loaded.category.kind !== 'ranking') return null
  const payload = await db()
  const found = await payload.find({
    collection: 'people',
    where: {
      and: [{ slug: { equals: personSlug } }, { categories: { equals: loaded.category.id } }],
    },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const person = found.docs[0]
  if (!person) return null
  const lists = [
    ...(loaded.snapshot?.ranked ?? []),
    ...(loaded.snapshot?.provisional ?? []),
    ...(loaded.snapshot?.inactive ?? []),
  ]
  const row = lists.find((entry) => entry.personCode === person.personCode) ?? null
  const results = await payload.find({
    collection: 'results',
    where: {
      and: [{ person: { equals: person.id } }, { status: { equals: 'verified' } }],
    },
    sort: '-checkedOn',
    limit: 50,
    depth: 1,
    overrideAccess: true,
  })
  return {
    category: loaded.category,
    snapshot: loaded.snapshot,
    person: {
      id: person.id,
      personCode: person.personCode,
      name: person.name,
      slug: person.slug,
      nationality: person.nationality ?? null,
      status: person.status,
      isDemo: Boolean(person.isDemo),
      summary: person.summary ?? null,
      aliases: (person.aliases ?? []).map((alias) => alias.alias).filter((alias): alias is string => Boolean(alias)),
      wikidataQid: person.wikidataQid ?? null,
    },
    row,
    results: results.docs.map((result) => {
      const event = result.event && typeof result.event === 'object' ? result.event : null
      const opponent = result.opponent && typeof result.opponent === 'object' ? result.opponent : null
      return {
        id: result.id,
        eventName: event?.name ?? 'Event',
        eventDate: text(event?.startDate)?.slice(0, 10) ?? '',
        tier: event?.tier ?? null,
        outcome: result.outcome ?? null,
        position: result.position ?? null,
        score: result.score ?? null,
        opponent: opponent?.name ?? null,
        sourceUrl: result.sourceUrl,
        secondSourceUrl: result.secondSourceUrl ?? null,
        checkedOn: text(result.checkedOn)?.slice(0, 10) ?? '',
      }
    }),
  }
}

export async function searchPeople(query: string): Promise<SearchHit[]> {
  const payload = await db()
  const found = await payload.find({
    collection: 'people',
    where: { searchText: { contains: query } },
    limit: 30,
    depth: 1,
    overrideAccess: true,
  })
  return found.docs.map((person) => ({
    id: person.id,
    personCode: person.personCode,
    name: person.name,
    slug: person.slug,
    nationality: person.nationality ?? null,
    status: person.status,
    isDemo: Boolean(person.isDemo),
    summary: person.summary ?? null,
    aliases: (person.aliases ?? []).map((alias) => alias.alias).filter((alias): alias is string => Boolean(alias)),
    wikidataQid: person.wikidataQid ?? null,
    categorySlug:
      Array.isArray(person.categories) && person.categories[0] && typeof person.categories[0] === 'object'
        ? person.categories[0].slug
        : null,
  }))
}

export async function getMethods() {
  const payload = await db()
  const found = await payload.find({
    collection: 'methodology-versions',
    limit: 50,
    sort: 'name',
    depth: 1,
    overrideAccess: true,
  })
  return found.docs.map((doc) => ({
    name: doc.name,
    slug: doc.slug,
    versionLabel: doc.versionLabel,
    status: doc.status,
    summary: doc.summary,
    categorySlug: doc.category && typeof doc.category === 'object' ? doc.category.slug : null,
    categoryName: doc.category && typeof doc.category === 'object' ? doc.category.name : null,
    config: safeConfig(doc.config),
    changelog: (doc.changelog ?? []).map((entry) => ({
      date: text(entry.date)?.slice(0, 10) ?? '',
      note: entry.note,
    })),
  }))
}

export async function getMethod(slug: string) {
  const methods = await getMethods()
  return methods.find((method) => method.slug === slug) ?? null
}

function safeConfig(value: unknown): ScoringConfig | null {
  try {
    return parseScoringConfig(value)
  } catch {
    return null
  }
}
