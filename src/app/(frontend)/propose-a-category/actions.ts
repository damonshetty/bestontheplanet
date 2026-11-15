'use server'

import { db } from '@/lib/data'
import { parseProposal, proposalRecord, type ProposalErrors } from '@/lib/intake/proposal'
import { clientIp, contributorKey, intakeSecret } from '@/lib/intake/server'
import { ipHash, PROPOSAL_RATE_LIMITS, rateLimited, spamReason } from '@/lib/intake/validate'
import { refusePublicWrite } from '@/lib/readonly'
import { publicResultsEnabled } from '@/lib/settings'
import { ukToday } from '@/lib/format'

export type ProposeState = { ok: boolean; errors: ProposalErrors; values: Record<string, string | string[]> }

export async function sendProposal(_prev: ProposeState, form: FormData): Promise<ProposeState> {
  const values = {
    name: String(form.get('name') ?? ''),
    parentHint: String(form.get('parentHint') ?? ''),
    whyRankable: String(form.get('whyRankable') ?? ''),
    officialSource: form.getAll('officialSource').map(String),
    exampleConfig: String(form.get('exampleConfig') ?? ''),
    contributorName: String(form.get('contributorName') ?? ''),
    contributorEmail: String(form.get('contributorEmail') ?? ''),
    adultConfirmed: String(form.get('adultConfirmed') ?? ''),
  }
  const blocked = refusePublicWrite()
  if (blocked) throw blocked
  if (!publicResultsEnabled()) return { ok: false, errors: { form: 'Proposals are not open yet.' }, values }
  const { input, errors } = parseProposal(form)
  if (!input) return { ok: false, errors, values }
  const now = Date.now()
  const secret = intakeSecret()
  const spam = spamReason(form, secret, now)
  if (spam === 'too-fast') return { ok: false, errors: { form: 'That was very quick. Please check the details and send again.' }, values }
  if (spam === 'expired') return { ok: false, errors: { form: 'This form was open for over two hours. Please reload the page and send again.' }, values }
  if (spam) return { ok: true, errors: {}, values: {} }
  const payload = await db()
  const hash = ipHash(secret, await clientIp(), ukToday(now))
  const recent = await payload.find({ collection: 'category-proposals', where: { ipHash: { equals: hash } }, limit: 20, depth: 0, overrideAccess: true })
  if (rateLimited(recent.docs as { createdAt: string }[], now, PROPOSAL_RATE_LIMITS))
    return { ok: false, errors: { form: 'You have sent several proposals today. Please try again tomorrow.' }, values }
  await payload.create({ collection: 'category-proposals', overrideAccess: true, data: proposalRecord(input, contributorKey(input.contributorEmail), hash) })
  return { ok: true, errors: {}, values: {} }
}
