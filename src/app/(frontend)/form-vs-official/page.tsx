import Link from 'next/link'

import { getCategory } from '@/lib/data'
import { formatUkDate } from '@/lib/format'
import { datesMatch } from '@/lib/official/gap'
import { OFFICIAL_SPORTS, publicOfficialList } from '@/lib/official/load'
import { isSportEnabled } from '@/lib/sports'
import { pageMetadata } from '@/lib/seo'

export const metadata = pageMetadata({
  title: 'Form vs official ranking',
  description: 'Current form next to the official ranking, for each public sport with a checked official list.',
  path: '/form-vs-official',
  indexable: false,
})

const NAMES: Record<string, string> = {
  snooker: 'Snooker',
  darts: 'Darts',
  cricket: 'Cricket',
  'formula-1': 'Formula 1',
  chess: 'Chess',
}

export default async function FormVsOfficialIndex() {
  const sports = (
    await Promise.all(
      OFFICIAL_SPORTS.filter((slug) => isSportEnabled(slug)).map(async (slug) => {
        const loaded = await getCategory(slug)
        const official = publicOfficialList(slug, loaded?.snapshot?.ranked ?? [])
        return { slug, formAsOf: loaded?.snapshot?.asOf ?? null, official }
      }),
    )
  ).filter((sport) => sport.official != null)
  const anyTest = sports.some((sport) => sport.official?.isTest)
  return (
    <article className="prose wide-prose">
      <h1 className="page-title">Form vs official ranking</h1>
      <p className="intro">Who is best right now on form, next to who is top of the official list.</p>
      {anyTest ? (
        <p className="flag demo">Test data. The official ranks on the fictional boards are invented to try out these pages.</p>
      ) : null}
      {sports.length === 0 ? (
        <p className="empty">No checked official list is stored for a public sport yet.</p>
      ) : (
        <ul className="plain-links">
          {sports.map(({ slug, formAsOf, official }) => (
            <li key={slug}>
              <Link href={`/form-vs-official/${slug}`}>{NAMES[slug]}</Link>
              {official ? (
                <span className="meta">
                  {' '}
                  · against the {official.body}
                  {official.label ? `, ${official.label}` : ''}, {official.kind === 'fide-standard' ? 'published ' : ''}
                  {formatUkDate(official.asOf)}
                </span>
              ) : null}
              {datesMatch(formAsOf, official).ok ? null : <span className="meta"> · no gap shown, the dates do not match</span>}
            </li>
          ))}
        </ul>
      )}
      <p className="meta">
        A sport is listed only when a checked official list is stored for it. Cricket has none yet, so it is not
        shown.
      </p>
    </article>
  )
}
