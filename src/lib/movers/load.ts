import { db, readRows } from '@/lib/data'
import { pickFreshest } from '@/lib/snapshots'

import { diffSnapshots, risersAndFallers, type Mover } from './diff'
import { ukDay } from '../format'

export const MOVER_SPORTS = ['snooker', 'darts', 'cricket', 'formula-1', 'chess'] as const

export type SportMovers = {
  slug: string
  name: string
  asOf: string | null
  priorAsOf: string | null
  risers: Mover[]
  fallers: Mover[]
  entered: Mover[]
  left: Mover[]
  demo: boolean
}

export async function loadMovers(): Promise<SportMovers[]> {
  const payload = await db()
  const out: SportMovers[] = []
  for (const slug of MOVER_SPORTS) {
    const cat = await payload.find({ collection: 'categories', where: { slug: { equals: slug } }, limit: 1, depth: 0, overrideAccess: true })
    const category = cat.docs[0]
    if (!category) continue
    const found = await payload.find({
      collection: 'ranking-snapshots',
      where: { category: { equals: category.id } },
      sort: '-asOf',
      limit: 24,
      depth: 0,
      overrideAccess: true,
    })
    const stamped = found.docs.map((doc) => ({ doc, asOf: ukDay(doc.asOf) ?? '', computedAt: String(doc.computedAt ?? '') }))
    const current = pickFreshest(stamped)
    const prior = current ? pickFreshest(stamped.filter((s) => s.asOf !== '' && s.asOf < current.asOf)) : undefined
    const lists =
      current && prior ? risersAndFallers(diffSnapshots(readRows(prior.doc.ranked), readRows(current.doc.ranked))) : { risers: [], fallers: [], entered: [], left: [] }
    out.push({
      slug,
      name: String(category.name),
      asOf: current?.asOf ?? null,
      priorAsOf: prior?.asOf ?? null,
      ...lists,
      demo: Boolean(current?.doc.containsDemoData),
    })
  }
  return out
}
