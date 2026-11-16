'use server'

import { db } from '@/lib/data'
import { findDuplicates, nearMatchPrompt } from '@/lib/intake/duplicates'
import { existingNear } from '@/lib/intake/duplicates-load'
import { clientIp, contributorKey, intakeSecret } from '@/lib/intake/server'
import { ipHash, parseSubmission, rateLimited, spamReason, type FieldErrors } from '@/lib/intake/validate'
import { refusePublicWrite } from '@/lib/readonly'
import { publicResultsEnabled } from '@/lib/settings'
import { ukToday } from '@/lib/format'
import { isSportEnabled } from '@/lib/sports'

export type SendState = { ok: boolean; errors: FieldErrors; values: Record<string, string | string[]>; near?: string[] }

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
    adultConfirmed: String(form.get('adultConfirmed') ?? ''),
    creditConsent: String(form.get('creditConsent') ?? ''),
  }
  const blocked = refusePublicWrite()
  if (blocked) throw blocked
  if (!publicResultsEnabled()) return { ok: false, errors: { form: 'Result logging is not open yet.' }, values }
  const now = Date.now()
  const secret = intakeSecret()
  const payload = await db()
  const cats = await payload.find({ collection: 'categories', where: { kind: { equals: 'ranking' }, status: { not_equals: 'retired' } }, limit: 200, depth: 0, overrideAccess: true })
  const bySlug = new Map(cats.docs.filter((c) => isSportEnabled(String(c.slug))).map((c) => [c.slug as string, c.id]))
  const today = ukToday(now)
  const { input, errors } = parseSubmission(form, today, [...bySlug.keys()])
  if (!input) return { ok: false, errors, values }

  // Spam checks run after field checks, so people see what to fix. Trap hits get a fake success and nothing is stored.
  const spam = spamReason(form, secret, now)
  if (spam) {
    if (spam === 'too-fast') return { ok: false, errors: { form: 'That was very quick. Please check the details and send again.' }, values }
    if (spam === 'expired') return { ok: false, errors: { form: 'This form was open for over two hours. Please reload the page and send again.' }, values }
    return { ok: true, errors: {}, values: {} }
  }

  const hash = ipHash(secret, await clientIp(), today)
  const recent = await payload.find({ collection: 'result-submissions', where: { ipHash: { equals: hash } }, limit: 50, depth: 0, overrideAccess: true, sort: '-createdAt' })
  if (rateLimited(recent.docs as { createdAt: string }[], now))
    return { ok: false, errors: { form: 'You have sent a lot of results today. Please try again tomorrow.' }, values }

  const categoryId = bySlug.get(input.category)!
  const dupes = findDuplicates({ eventName: input.eventName, date: input.eventDate, players: input.players }, await existingNear(payload, categoryId, input.eventDate))
  if (dupes.exact.length) {
    // Never say who sent a queued one or what it said: only that the same result is already in.
    const where = dupes.exact[0].kind === 'queued' ? 'is already waiting for a check' : 'is already logged'
    return { ok: false, errors: { form: `Thanks, but this result ${where}: same event, date and players.` }, values }
  }
  // A near match asks the sender first. Sending again with the box ticked queues it, still flagged for the moderator.
  if (dupes.possible.length && form.get('notDuplicate') !== 'yes')
    return { ok: false, errors: {}, values, near: nearMatchPrompt(dupes.possible) }

  await payload.create({
    collection: 'result-submissions',
    overrideAccess: true,
    data: {
      category: categoryId,
      eventName: input.eventName,
      eventDate: input.eventDate,
      players: input.players,
      score: input.score,
      sourceUrl: input.sourceUrl,
      status: 'queued',
      contributorName: input.contributorName,
      contributorKey: contributorKey(input.contributorEmail),
      adultConfirmed: true,
      creditConsent: form.get('creditConsent') === 'yes',
      ipHash: hash,
      possibleDuplicates: dupes.possible.length ? dupes.possible.map((d) => `${d.ref} (${d.eventName}, ${d.date})`).join('; ') : undefined,
    },
  })
  return { ok: true, errors: {}, values: {} }
}
