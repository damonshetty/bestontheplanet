import configPromise from '@payload-config'
import { getPayload, type Payload } from 'payload'

import { ageOn } from './age'
import { collapseHistory, finiteNumber, type HistoryPoint } from './compare/history'
import { formSeries } from './form'
import { ukDay, ukToday } from './format'
import type { PublicRow } from './recompute'
import { shownReviews } from './methods/reviews'
import { reviewerCreditEnabled } from './settings'
import { isSportEnabled, visibleHubSlugs } from './sports'
import { pickFreshest } from './snapshots'
import type { CatalogueEntry } from './search/rank'
import { readSources, type ProvenanceSource } from './provenance'
import { parseScoringConfig } from './scoring/config'
import type { ScoringConfig } from './scoring/types'
import type { Category } from '../payload-types'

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
  leaderIsDemo: boolean
  /** False when only one snapshot exists, so every movement would read New. */
  hasPrior: boolean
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
  sources: ProvenanceSource[]
  children: CategoryCard[]
}

export type BoardRow = PublicRow & {
  nationality: string | null
  age: number | null
  form: number[]
}

export type { HistoryPoint }

export type ListedEvent = {
  name: string
  slug: string
  date: string
  tier: number
  isDemo: boolean
}

export type SnapshotView = {
  asOf: string
  computedAt: string
  kind: string
  versionLabel: string
  methodSlug: string | null
  methodName: string | null
  status: string | null
  ranked: BoardRow[]
  provisional: BoardRow[]
  inactive: BoardRow[]
  prior: { kind: string; asOf: string } | null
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
  bornOn: string | null
  age: number | null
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

async function categoryExtras(payload: Payload, categoryId: number) {
  const [people, results, events] = await Promise.all([
    payload.find({
      collection: 'people',
      where: { categories: { equals: categoryId } },
      limit: 500,
      depth: 0,
      pagination: false,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'results',
      where: { and: [{ category: { equals: categoryId } }, { status: { equals: 'verified' } }] },
      limit: 1000,
      depth: 1,
      pagination: false,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'events',
      where: { category: { equals: categoryId } },
      sort: '-startDate',
      limit: 12,
      depth: 0,
      overrideAccess: true,
    }),
  ])
  const profiles = new Map<string, { nationality: string | null; bornOn: string | null }>()
  for (const person of people.docs) {
    profiles.set(person.personCode, {
      nationality: person.nationality ?? null,
      bornOn: text(person.bornOn),
    })
  }
  const grouped = new Map<string, { eventDate: string; outcome: string | null; position: number | null }[]>()
  for (const result of results.docs) {
    const person = people.docs.find((candidate) => candidate.id === asId(result.person))
    if (!person) continue
    const event = result.event && typeof result.event === 'object' ? result.event : null
    const series = grouped.get(person.personCode) ?? []
    series.push({
      eventDate: ukDay(text(event?.startDate)) ?? '',
      outcome: result.outcome ?? null,
      position: result.position ?? null,
    })
    grouped.set(person.personCode, series)
  }
  const form = new Map<string, number[]>()
  for (const [code, series] of grouped) form.set(code, formSeries(series))
  return {
    profiles,
    form,
    events: events.docs.map((event) => ({
      name: event.name,
      slug: event.slug,
      date: ukDay(text(event.startDate)) ?? '',
      tier: event.tier,
      isDemo: Boolean(event.isDemo),
    })),
  }
}

function asId(value: unknown): number | string | null {
  if (typeof value === 'number' || typeof value === 'string') return value
  if (value && typeof value === 'object' && 'id' in value) {
    const id = (value as { id?: unknown }).id
    if (typeof id === 'number' || typeof id === 'string') return id
  }
  return null
}

async function latestSnapshot(payload: Payload, categoryId: number): Promise<SnapshotView | null> {
  const found = await payload.find({
    collection: 'ranking-snapshots',
    where: { category: { equals: categoryId } },
    sort: '-asOf',
    limit: 24,
    depth: 1,
    overrideAccess: true,
  })
  const stamped = found.docs.map((doc) => ({
    doc,
    asOf: ukDay(text(doc.asOf)) ?? '',
    computedAt: text(doc.computedAt) ?? '',
  }))
  const current = pickFreshest(stamped)
  if (!current) return null
  const doc = current.doc
  const prior = pickFreshest(stamped.filter((item) => item.asOf !== '' && item.asOf < current.asOf))
  const priorDoc = prior?.doc
  const method = doc.methodologyVersion
  const methodRecord = method && typeof method === 'object' ? method : null
  const configStatus = text((doc.summary as { status?: unknown } | null)?.status)
  return {
    asOf: ukDay(text(doc.asOf)) ?? '',
    computedAt: text(doc.computedAt) ?? '',
    kind: text(doc.kind) ?? 'recompute',
    versionLabel: text(doc.versionLabel) ?? '',
    methodSlug: methodRecord ? text(methodRecord.slug) : null,
    methodName: methodRecord ? text(methodRecord.name) : null,
    status: configStatus ?? (methodRecord ? text(methodRecord.status) : null),
    ranked: readRows(doc.ranked).map((row) => ({ ...row, nationality: null, age: null, form: [] })),
    provisional: readRows(doc.provisional).map((row) => ({ ...row, nationality: null, age: null, form: [] })),
    inactive: readRows(doc.inactive).map((row) => ({ ...row, nationality: null, age: null, form: [] })),
    prior: priorDoc
      ? { kind: text(priorDoc.kind) ?? 'recompute', asOf: ukDay(text(priorDoc.asOf)) ?? '' }
      : null,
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
    leaderIsDemo: Boolean(leader?.isDemo),
    hasPrior: Boolean(snapshot?.prior),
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
  const rankings = cards.filter((card) => card.kind === 'ranking' && isSportEnabled(card.slug))
  const hubsAllowed = visibleHubSlugs(rankings)
  return {
    rankings,
    hubs: cards.filter((card) => card.kind === 'hub' && hubsAllowed.has(card.slug)),
  }
}


/**
 * While the static copy is being rendered (BOTP_STATIC_EXPORT=on) the data
 * does not change, but every one of several thousand pages asks for the same
 * category snapshot and catalogue. Keep each answer for ten minutes in that
 * mode only. A normal server always reads fresh.
 */
const exportMemo = new Map<string, { at: number; value: Promise<unknown> }>()
const EXPORT_MEMO_MS = 10 * 60 * 1000

export function memoForExport<T>(key: string, load: () => Promise<T>): Promise<T> {
  if (process.env.BOTP_STATIC_EXPORT !== 'on') return load()
  const now = Date.now()
  const hit = exportMemo.get(key)
  if (hit && now - hit.at < EXPORT_MEMO_MS) return hit.value as Promise<T>
  const value = load()
  exportMemo.set(key, { at: now, value })
  value.catch(() => exportMemo.delete(key))
  return value
}

export function getCategory(slug: string): ReturnType<typeof loadCategory> {
  return memoForExport(`category:${slug}`, () => loadCategory(slug))
}

async function loadCategory(slug: string): Promise<{
  category: CategoryDetail
  snapshot: SnapshotView | null
  events: ListedEvent[]
} | null> {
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
  if (doc.kind === 'ranking' && !isSportEnabled(doc.slug)) return null
  const childrenResult = await payload.find({
    collection: 'categories',
    where: { parent: { equals: doc.id } },
    sort: 'name',
    limit: 50,
    depth: 0,
    overrideAccess: true,
  })
  const snapshot = doc.kind === 'ranking' ? await latestSnapshot(payload, doc.id) : null
  const extras = doc.kind === 'ranking' ? await categoryExtras(payload, doc.id) : null
  if (snapshot && extras) {
    const enrich = (rows: BoardRow[]) =>
      rows.map((row) => {
        const profile = extras.profiles.get(row.personCode)
        return {
          ...row,
          nationality: profile?.nationality ?? null,
          age: ageOn(profile?.bornOn, snapshot.asOf),
          form: extras.form.get(row.personCode) ?? [],
        }
      })
    snapshot.ranked = enrich(snapshot.ranked)
    snapshot.provisional = enrich(snapshot.provisional)
    snapshot.inactive = enrich(snapshot.inactive)
  }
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
  const { rankings: homeRankings } = await getHome()
  const hubsAllowed = visibleHubSlugs(homeRankings)
  if (doc.kind === 'hub' && !hubsAllowed.has(doc.slug)) return null
  const publicChildren = children.filter((child) =>
    child.kind === 'ranking' ? isSportEnabled(child.slug) : hubsAllowed.has(child.slug),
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
      sources: readSources(doc.approvedSources),
      children: publicChildren,
    },
    snapshot,
    events: extras?.events ?? [],
  }
}

export async function getPerson(categorySlug: string, personSlug: string): Promise<{
  category: CategoryDetail
  snapshot: SnapshotView | null
  person: PersonView
  row: PublicRow | null
  history: HistoryPoint[]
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
      bornOn: text(person.bornOn),
      age: ageOn(text(person.bornOn), loaded.snapshot?.asOf || ukToday()),
    },
    row,
    history: await personHistory(payload, loaded.category.id, person.personCode),
    results: results.docs.map((result) => {
      const event = result.event && typeof result.event === 'object' ? result.event : null
      const opponent = result.opponent && typeof result.opponent === 'object' ? result.opponent : null
      return {
        id: result.id,
        eventName: event?.name ?? 'Event',
        eventDate: ukDay(text(event?.startDate)) ?? '',
        tier: event?.tier ?? null,
        outcome: result.outcome ?? null,
        position: result.position ?? null,
        score: result.score ?? null,
        opponent: opponent?.name ?? null,
        sourceUrl: result.sourceUrl,
        secondSourceUrl: result.secondSourceUrl ?? null,
        checkedOn: ukDay(text(result.checkedOn)) ?? '',
      }
    }).sort((a, b) => b.eventDate.localeCompare(a.eventDate) || b.id - a.id),
  }
}

async function personHistory(payload: Payload, categoryId: number, personCode: string): Promise<HistoryPoint[]> {
  const snaps = await payload.find({
    collection: 'ranking-snapshots',
    where: { category: { equals: categoryId } },
    sort: 'asOf',
    limit: 24,
    depth: 0,
    overrideAccess: true,
  })
  return collapseHistory(
    snaps.docs.map((doc) => {
      const lists = [...readRows(doc.ranked), ...readRows(doc.provisional), ...readRows(doc.inactive)]
      const row = lists.find((entry) => entry.personCode === personCode)
      return {
        id: doc.id,
        asOf: ukDay(text(doc.asOf)) ?? '',
        computedAt: text(doc.computedAt) ?? '',
        row: row
          ? {
              rank: row.rank,
              score: row.score,
              elo: finiteNumber(row.elo),
              ratingLow: finiteNumber(row.ratingLow),
              ratingHigh: finiteNumber(row.ratingHigh),
              ratingDeviation: finiteNumber(row.ratingDeviation),
            }
          : null,
      }
    }),
  )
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
    bornOn: text(person.bornOn),
    age: ageOn(text(person.bornOn), ukToday()),
    categorySlug:
      Array.isArray(person.categories) && person.categories[0] && typeof person.categories[0] === 'object'
        ? person.categories[0].slug
        : null,
  }))
}

export function getCatalogue(): Promise<CatalogueEntry[]> {
  return memoForExport('catalogue', loadCatalogue)
}

async function loadCatalogue(): Promise<CatalogueEntry[]> {
  const payload = await db()
  const [categories, people, events] = await Promise.all([
    payload.find({
      collection: 'categories',
      limit: 200,
      depth: 0,
      pagination: false,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'people',
      limit: 500,
      depth: 1,
      pagination: false,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'events',
      sort: '-startDate',
      limit: 400,
      depth: 1,
      pagination: false,
      overrideAccess: true,
    }),
  ])
  const entries: CatalogueEntry[] = [
    {
      id: 'page:quizzes',
      kind: 'page',
      title: 'Quizzes',
      href: '/quizzes',
      aliases: ['quiz', 'easy', 'medium', 'hard'],
      nationality: null,
      sport: null,
      isDemo: false,
      detail: 'Easy, medium and hard',
    },
    {
      id: 'page:games',
      kind: 'page',
      title: 'Daily games',
      href: '/games',
      aliases: ['games', 'higher or lower', 'order these five', 'who is number one'],
      nationality: null,
      sport: null,
      isDemo: false,
      detail: 'Same puzzle on the UK date',
    },
    {
      id: 'page:compare',
      kind: 'page',
      title: 'Compare two players',
      href: '/compare',
      aliases: ['compare', 'head to head', 'versus'],
      nationality: null,
      sport: null,
      isDemo: false,
      detail: 'Head to head',
    },
    {
      id: 'page:method',
      kind: 'page',
      title: 'Methodology',
      href: '/methodology',
      aliases: ['method', 'how we score', 'scoring'],
      nationality: null,
      sport: null,
      isDemo: false,
      detail: 'Published draft method',
    },
    {
      id: 'page:forecasting',
      kind: 'page',
      title: 'Forecasting',
      href: '/methodology/forecasting',
      aliases: ['glicko', 'rating deviation', 'confidence'],
      nationality: null,
      sport: null,
      isDemo: false,
      detail: 'Rating deviation and forecasts',
    },
    {
      id: 'page:about',
      kind: 'page',
      title: 'About',
      href: '/about',
      aliases: ['corrections', 'contact'],
      nationality: null,
      sport: null,
      isDemo: false,
      detail: 'About and corrections',
    },
    {
      id: 'page:privacy',
      kind: 'page',
      title: 'Privacy',
      href: '/privacy',
      aliases: ['privacy policy', 'data'],
      nationality: null,
      sport: null,
      isDemo: false,
      detail: 'Privacy notice',
    },
    {
      id: 'page:terms',
      kind: 'page',
      title: 'Terms',
      href: '/terms',
      aliases: ['terms of use', 'legal'],
      nationality: null,
      sport: null,
      isDemo: false,
      detail: 'Terms of use',
    },
  ]
  const { rankings, hubs } = await getHome()
  const publicCategorySlugs = new Set([...rankings, ...hubs].map((card) => card.slug))
  for (const category of categories.docs) {
    if (!publicCategorySlugs.has(category.slug)) continue
    entries.push({
      id: `${category.kind}:${category.slug}`,
      kind: 'sport',
      title: category.name,
      href: `/${category.slug}`,
      aliases: [],
      nationality: null,
      sport: category.name,
      isDemo: false,
      detail: category.kind === 'hub' ? 'Hub' : 'Ranking',
    })
  }
  for (const person of people.docs) {
    const aliases = (person.aliases ?? []).map((alias) => alias.alias).filter((alias): alias is string => Boolean(alias))
    const cats = (person.categories ?? []).filter((category): category is Category => typeof category === 'object' && category !== null)
    const targets = cats.filter((category) => publicCategorySlugs.has(category.slug))
    if (targets.length === 0) continue
    for (const category of targets) {
      entries.push({
        id: `player:${person.personCode}:${category?.slug ?? 'none'}`,
        kind: 'player',
        title: person.name,
        href: category ? `/${category.slug}/${person.slug}` : `/search?q=${encodeURIComponent(person.name)}`,
        aliases,
        nationality: person.nationality ?? null,
        sport: category?.name ?? null,
        isDemo: Boolean(person.isDemo),
        detail: person.status,
      })
    }
  }
  for (const event of events.docs) {
    const category = event.category && typeof event.category === 'object' ? event.category : null
    if (!category || !publicCategorySlugs.has(category.slug)) continue
    entries.push({
      id: `event:${event.slug}`,
      kind: 'event',
      title: event.name,
      href: `/${category.slug}#event-${event.slug}`,
      aliases: [],
      nationality: null,
      sport: category.name,
      isDemo: Boolean(event.isDemo),
      detail: ukDay(text(event.startDate)) ?? '',
    })
  }
  return entries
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
  return found.docs.filter((doc) => {
    const categorySlug = doc.category && typeof doc.category === 'object' ? doc.category.slug : null
    return !categorySlug || isSportEnabled(categorySlug)
  }).map((doc) => ({
    name: doc.name,
    slug: doc.slug,
    versionLabel: doc.versionLabel,
    status: doc.status,
    summary: doc.summary,
    categorySlug: doc.category && typeof doc.category === 'object' ? doc.category.slug : null,
    categoryName: doc.category && typeof doc.category === 'object' ? doc.category.name : null,
    config: safeConfig(doc.config),
    // Reviewer names are only read at all when the reviewer credit switch is on.
    reviews: reviewerCreditEnabled()
      ? shownReviews(
          (doc.configReviews ?? []).map((r) => ({ ...r, reviewedOn: text(r.reviewedOn) })),
          doc.versionLabel,
        )
      : [],
    changelog: (doc.changelog ?? []).map((entry) => ({
      date: ukDay(text(entry.date)) ?? '',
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

/** Every verified result for one person, oldest first, for the form history page. Only logged results; nothing is estimated. */
export async function getPersonFormResults(categorySlug: string, personSlug: string) {
  const loaded = await getPerson(categorySlug, personSlug)
  if (!loaded) return null
  const payload = await db()
  const found = await payload.find({
    collection: 'results',
    where: { and: [{ person: { equals: loaded.person.id } }, { status: { equals: 'verified' } }] },
    limit: 2000,
    depth: 1,
    overrideAccess: true,
  })
  const results = found.docs.map((result) => {
    const event = result.event && typeof result.event === 'object' ? result.event : null
    const opponent = result.opponent && typeof result.opponent === 'object' ? result.opponent : null
    return {
      id: result.id,
      eventName: event?.name ?? 'Event',
      eventDate: ukDay(event?.startDate) ?? '',
      outcome: result.outcome ?? null,
      position: result.position ?? null,
      opponent: opponent?.name ?? null,
      sourceUrl: text(result.sourceUrl),
    }
  })
  return { category: loaded.category, person: loaded.person, results }
}
