import { db, readRows } from '../data'
import type { LoggedFigure } from './sport'
import { raceFrames, type RaceFrame, type RaceSnapshot } from './race'
import { ukDay } from '../format'

function idOf(value: unknown): number | null {
  if (typeof value === 'number') return value
  if (value && typeof value === 'object' && 'id' in value && typeof (value as { id?: unknown }).id === 'number') {
    return (value as { id: number }).id
  }
  return null
}

function dateOnly(value: unknown): string {
  if (value instanceof Date) return ukDay(value) ?? ''
  if (typeof value === 'string') return ukDay(value) ?? ''
  return ''
}

export async function loadRankRace(categoryId: number): Promise<RaceFrame[]> {
  const payload = await db()
  const snaps = await payload.find({
    collection: 'ranking-snapshots',
    where: { category: { equals: categoryId } },
    sort: 'asOf',
    limit: 36,
    depth: 0,
    overrideAccess: true,
  })
  const snapshots: RaceSnapshot[] = snaps.docs.map((doc) => ({
    asOf: dateOnly(doc.asOf),
    computedAt: typeof doc.computedAt === 'string' ? doc.computedAt : '',
    kind: typeof doc.kind === 'string' ? doc.kind : 'snapshot',
    rows: readRows(doc.ranked).map((row) => ({
      personCode: row.personCode,
      name: row.name,
      rank: row.rank,
      score: row.score,
      isDemo: Boolean(row.isDemo),
    })),
  }))
  return raceFrames(snapshots)
}

export async function loadSportFigures(categoryId: number): Promise<LoggedFigure[]> {
  const payload = await db()
  const [results, people, events] = await Promise.all([
    payload.find({
      collection: 'results',
      where: { and: [{ category: { equals: categoryId } }, { status: { equals: 'verified' } }] },
      limit: 500,
      depth: 0,
      pagination: false,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'people',
      where: { categories: { equals: categoryId } },
      limit: 200,
      depth: 0,
      pagination: false,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'events',
      where: { category: { equals: categoryId } },
      limit: 200,
      depth: 0,
      pagination: false,
      overrideAccess: true,
    }),
  ])
  const names = new Map(people.docs.map((person) => [person.id, person.name]))
  const eventOf = new Map(events.docs.map((event) => [event.id, event]))
  return results.docs.flatMap((result) => {
    const personId = idOf(result.person)
    const eventId = idOf(result.event)
    const event = eventId == null ? null : eventOf.get(eventId)
    if (personId == null || !event?.startDate) return []
    return [
      {
        person: names.get(personId) ?? 'Player',
        event: event.name,
        date: dateOnly(event.startDate),
        score: result.score ?? null,
        position: result.position ?? null,
        qualifying: null,
        centuries: null,
        frames: null,
        isDemo: Boolean(result.isDemo),
      },
    ]
  })
}
