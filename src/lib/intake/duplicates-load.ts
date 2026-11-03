import type { Payload } from 'payload'

import type { Existing } from './duplicates'
import { ukDay } from '../format'

/** Events store a start date only. Treat a logged event as covering this many days (placeholder). */
export const EVENT_SPAN_DAYS = 14

const iso = (d: Date) => ukDay(d) ?? ''
const nameOf = (v: unknown) => (v && typeof v === 'object' && 'name' in v ? String((v as { name: unknown }).name) : null)

/** Logged results and live submissions (queued or accepted) near a date, in one category. */
export async function existingNear(payload: Payload, categoryId: number, date: string): Promise<Existing[]> {
  const at = new Date(`${date}T00:00:00Z`)
  const from = new Date(at.getTime() - (EVENT_SPAN_DAYS + 1) * 86_400_000)
  const to = new Date(at.getTime() + 2 * 86_400_000)
  const out: Existing[] = []

  const events = await payload.find({
    collection: 'events',
    where: { and: [{ category: { equals: categoryId } }, { startDate: { greater_than_equal: iso(from) } }, { startDate: { less_than: iso(to) } }] },
    limit: 200,
    depth: 0,
    overrideAccess: true,
  })
  for (const ev of events.docs) {
    const start = (ukDay(ev.startDate) ?? '')
    const end = iso(new Date(Date.parse(`${start}T00:00:00Z`) + EVENT_SPAN_DAYS * 86_400_000))
    const results = await payload.find({ collection: 'results', where: { event: { equals: ev.id } }, limit: 500, depth: 1, overrideAccess: true })
    const field = new Set<string>()
    for (const r of results.docs) {
      const a = nameOf(r.person)
      const b = nameOf(r.opponent)
      if (a && b) out.push({ kind: 'result', ref: `result:${r.id}`, eventName: ev.name, date: start, dateTo: end, players: [a, b] })
      else if (a) field.add(a)
    }
    if (field.size >= 2) out.push({ kind: 'result', ref: `event:${ev.id}`, eventName: ev.name, date: start, dateTo: end, players: [...field] })
  }

  const subs = await payload.find({
    collection: 'result-submissions',
    where: {
      and: [
        { category: { equals: categoryId } },
        { status: { not_equals: 'rejected' } },
        { eventDate: { greater_than_equal: iso(new Date(at.getTime() - 2 * 86_400_000)) } },
        { eventDate: { less_than: iso(to) } },
      ],
    },
    limit: 200,
    depth: 0,
    overrideAccess: true,
  })
  for (const s of subs.docs)
    out.push({ kind: 'queued', ref: `submission:${s.id}`, eventName: s.eventName, date: ukDay(s.eventDate) ?? '', players: (s.players as string[]) ?? [] })
  return out
}
