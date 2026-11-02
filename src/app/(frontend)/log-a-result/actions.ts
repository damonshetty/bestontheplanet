'use server'

import { db } from '@/lib/data'
import { clientIp, contributorKey, intakeSecret } from '@/lib/intake/server'
import { ipHash, parseSubmission, rateLimited, spamReason, type FieldErrors } from '@/lib/intake/validate'
import { publicResultsEnabled } from '@/lib/settings'

export type SendState = { ok: boolean; errors: FieldErrors; values: Record<string, string | string[]> }

export async function sendResult(_prev: SendState, form: FormData): Promise<SendState> {
  const values = {
    category: String(form.get('category') ?? ''),
    eventName: String(form.get('eventName') ?? ''),
    eventDate: String(form.get('eventDate') ?? ''),
    player: form.getAll('player').map(String),
    score: String(form.get('score') ?? ''),
    sourceUrl: String(form.get('sourceUrl') ?? ''),
    contributorName: String(form.get('contributorName') ?? ''),
    contributorEmail: String(form.get('contributorEmail') ?? ''),
  }
  if (!publicResultsEnabled()) return { ok: false, errors: { form: 'Result logging is not open yet.' }, values }
  const now = Date.now()
  const secret = intakeSecret()
  // Spam: answer like a success so bots learn nothing, but store nothing.
  const spam = spamReason(form, secret, now)
  if (spam) {
    if (spam === 'too-fast' || spam === 'expired')
      return { ok: false, errors: { form: 'Please check the details and send again.' }, values }
    return { ok: true, errors: {}, values: {} }
  }
  const payload = await db()
  const cats = await payload.find({ collection: 'categories', where: { kind: { equals: 'ranking' }, status: { not_equals: 'retired' } }, limit: 200, depth: 0, overrideAccess: true })
  const bySlug = new Map(cats.docs.map((c) => [c.slug as string, c.id]))
  const today = new Date(now).toISOString().slice(0, 10)
  const { input, errors } = parseSubmission(form, today, [...bySlug.keys()])
  if (!input) return { ok: false, errors, values }

  const hash = ipHash(secret, await clientIp(), today)
  const recent = await payload.find({ collection: 'result-submissions', where: { ipHash: { equals: hash } }, limit: 50, depth: 0, overrideAccess: true, sort: '-createdAt' })
  if (rateLimited(recent.docs as { createdAt: string }[], now))
    return { ok: false, errors: { form: 'You have sent a lot of results today. Please try again tomorrow.' }, values }

  await payload.create({
    collection: 'result-submissions',
    overrideAccess: true,
    data: {
      category: bySlug.get(input.category)!,
      eventName: input.eventName,
      eventDate: input.eventDate,
      players: input.players,
      score: input.score,
      sourceUrl: input.sourceUrl,
      status: 'queued',
      contributorName: input.contributorName,
      contributorKey: contributorKey(input.contributorEmail),
      adultConfirmed: true,
      ipHash: hash,
    },
  })
  return { ok: true, errors: {}, values: {} }
}
