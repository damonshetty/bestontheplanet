import { notFound } from 'next/navigation'

import { db } from '@/lib/data'
import { formClock } from '@/lib/intake/server'
import { REJECTED_RETENTION, signStamp } from '@/lib/intake/validate'
import { pageMetadata } from '@/lib/seo'
import { isReadonly } from '@/lib/readonly'
import { publicResultsEnabled, SETTINGS } from '@/lib/settings'

import { ReadonlyNotice } from '@/components/readonly-notice'

import { ResultForm } from './result-form'
import { isSportEnabled } from '@/lib/sports'

export const metadata = pageMetadata({
  title: 'Log a result',
  description: 'Send a result with a source link. A moderator checks every one before it counts.',
  path: '/log-a-result',
  indexable: false,
})

export const dynamic = 'force-dynamic'

export default async function LogAResultPage() {
  if (!publicResultsEnabled()) notFound()
  if (isReadonly()) {
    return (
      <article className="prose">
        <p className="kicker">Contribute</p>
        <h1 className="page-title">Log a result</h1>
        <ReadonlyNotice />
      </article>
    )
  }
  const payload = await db()
  const cats = await payload.find({ collection: 'categories', where: { kind: { equals: 'ranking' }, status: { not_equals: 'retired' } }, limit: 200, depth: 0, sort: 'name' })
  const sports = cats.docs.filter((c) => isSportEnabled(String(c.slug))).map((c) => ({ slug: c.slug as string, name: c.name }))
  const clock = formClock(signStamp)
  return (
    <article className="prose">
      <p className="kicker">Contribute</p>
      <h1 className="page-title">Log a result</h1>
      <p className="intro">Seen a result we are missing? Send it with a link to where it was published.</p>
      <p className="flag">Every result is checked by a moderator against its source before it counts. Nothing you send is published automatically.</p>
      <p className="flag demo">Preview only, behind {SETTINGS.publicResults.label}. Rankings on this preview use demonstration data.</p>
      <ResultForm sports={sports} stamp={clock.stamp} today={clock.today} />
      <p className="meta">You must be 18 or over. We keep your name for credit and a one-way code made from your email; the email itself is not stored. Limit: 5 an hour, 20 a day. Rejected results are deleted after {REJECTED_RETENTION.days} days {REJECTED_RETENTION.label}.</p>
    </article>
  )
}
