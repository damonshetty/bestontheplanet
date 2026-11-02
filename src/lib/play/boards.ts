import type { Payload } from 'payload'

import { db, readRows } from '../data'
import type { PlayBoard, PlayPerson } from './types'
import { ukDay } from '../format'

function dateOnly(value: unknown): string {
  if (value instanceof Date) return ukDay(value) ?? ''
  if (typeof value === 'string') return ukDay(value) ?? ''
  return ''
}

/** Latest ranking snapshot for each ranking category, shaped for quizzes and daily puzzles. */
export async function loadPlayBoards(payload?: Payload): Promise<PlayBoard[]> {
  const client = payload ?? (await db())
  const [categories, people] = await Promise.all([
    client.find({
      collection: 'categories',
      where: { kind: { equals: 'ranking' } },
      limit: 50,
      depth: 0,
      pagination: false,
      overrideAccess: true,
    }),
    client.find({
      collection: 'people',
      limit: 1000,
      depth: 0,
      pagination: false,
      overrideAccess: true,
    }),
  ])
  const profiles = new Map(
    people.docs.map((person) => [
      person.personCode,
      { nationality: person.nationality ?? null, isDemo: Boolean(person.isDemo) },
    ]),
  )
  const boards: PlayBoard[] = []
  for (const category of categories.docs) {
    const found = await client.find({
      collection: 'ranking-snapshots',
      where: { category: { equals: category.id } },
      sort: '-asOf',
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    const snapshot = found.docs[0]
    if (!snapshot) continue
    const rows = readRows(snapshot.ranked).filter((row) => typeof row.rank === 'number')
    const boardPeople: PlayPerson[] = rows.map((row) => {
      const profile = profiles.get(row.personCode)
      return {
        personCode: row.personCode,
        name: row.name,
        slug: row.slug,
        nationality: profile?.nationality ?? null,
        rank: row.rank as number,
        score: row.score,
        elo: row.elo,
        movement: row.movement,
        movementLabel: row.movementLabel,
        resultCount: row.resultCount,
        ratingLow: row.ratingLow,
        ratingHigh: row.ratingHigh,
        isDemo: row.isDemo || Boolean(profile?.isDemo),
      }
    })
    if (boardPeople.length === 0) continue
    boards.push({
      category: category.name,
      categorySlug: category.slug,
      asOf: dateOnly(snapshot.asOf),
      sourcePath: `/${category.slug}`,
      demo: Boolean(snapshot.containsDemoData) || boardPeople.some((person) => person.isDemo),
      people: boardPeople,
    })
  }
  return boards.sort((left, right) => left.categorySlug.localeCompare(right.categorySlug))
}
