import { notFound } from 'next/navigation'

import { PUBLIC_CONTRIBUTOR_FIELDS } from '@/lib/contributors/trust'
import { db } from '@/lib/data'
import { pageMetadata } from '@/lib/seo'
import { publicResultsEnabled, SETTINGS } from '@/lib/settings'

export const metadata = pageMetadata({
  title: 'Contributors',
  description: 'People who sent results that a moderator checked and accepted.',
  path: '/contributors',
})

export const dynamic = 'force-dynamic'

export default async function ContributorsPage() {
  if (!publicResultsEnabled()) notFound()
  const payload = await db()
  const found = await payload.find({
    collection: 'contributors',
    where: { and: [{ creditPublicly: { equals: true } }, { acceptedCount: { greater_than: 0 } }] },
    sort: '-acceptedCount',
    limit: 200,
    depth: 0,
    overrideAccess: true,
    select: PUBLIC_CONTRIBUTOR_FIELDS,
  })
  return (
    <article className="prose">
      <p className="kicker">Thank you</p>
      <h1 className="page-title">Contributors</h1>
      <p className="intro">These people sent results that a moderator checked against the source and accepted. Names appear only with permission.</p>
      <p className="flag demo">Preview only, behind {SETTINGS.publicResults.label}.</p>
      {found.docs.length ? (
        <ol className="credit-list">
          {found.docs.map((c) => (
            <li key={c.id}>
              {c.displayName} <span className="meta">· {c.acceptedCount} accepted</span>
            </li>
          ))}
        </ol>
      ) : (
        <p>No credited contributors yet.</p>
      )}
      <p className="meta">Every result is moderated, including those from long-standing contributors. Trust only changes how closely we check, never whether we check.</p>
    </article>
  )
}
