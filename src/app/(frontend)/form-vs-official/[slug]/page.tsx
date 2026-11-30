import Link from 'next/link'
import { notFound } from 'next/navigation'

import { getCategory } from '@/lib/data'
import { formatUkDate } from '@/lib/format'
import { biggestGap, datesMatch, gapRows, type GapRow } from '@/lib/official/gap'
import { OFFICIAL_SPORTS, publicOfficialList } from '@/lib/official/load'
import { isSportEnabled } from '@/lib/sports'
import { pageMetadata } from '@/lib/seo'

type Args = { params: Promise<{ slug: string }> }

function gapText(row: GapRow): string {
  if (row.gap == null) return 'Not on the official list'
  if (row.gap === 0) return 'Same place'
  const places = Math.abs(row.gap) === 1 ? 'place' : 'places'
  return row.gap > 0 ? `${row.gap} ${places} higher on form` : `${Math.abs(row.gap)} ${places} lower on form`
}

function shortGap(row: GapRow): string {
  if (row.gap == null) return '—'
  if (row.gap === 0) return '='
  return row.gap > 0 ? `▲ ${row.gap}` : `▼ ${Math.abs(row.gap)}`
}

export async function generateMetadata({ params }: Args) {
  const { slug } = await params
  const loaded = await getCategory(slug)
  if (!loaded || !(OFFICIAL_SPORTS as readonly string[]).includes(slug) || !isSportEnabled(slug)) return {}
  if (!publicOfficialList(slug, loaded.snapshot?.ranked ?? [])) return {}
  return pageMetadata({
    title: `${loaded.category.name}: form vs official ranking`,
    description: `Who is best on current form in ${loaded.category.name.toLowerCase()}, next to the official ranking, with the biggest gap picked out.`,
    path: `/form-vs-official/${slug}`,
    indexable: false,
  })
}

export default async function FormVsOfficialPage({ params }: Args) {
  const { slug } = await params
  if (!(OFFICIAL_SPORTS as readonly string[]).includes(slug) || !isSportEnabled(slug)) notFound()
  const loaded = await getCategory(slug)
  if (!loaded) notFound()
  const { category, snapshot } = loaded
  // No checked official list for this board (cricket today): no page, rather than invented ranks.
  const official = publicOfficialList(slug, snapshot?.ranked ?? [])
  if (!official) notFound()
  const rows = gapRows(snapshot?.ranked ?? [], official)
  const check = datesMatch(snapshot?.asOf, official)
  // No gap at all unless both lists are from the same day, the same rule as the weekly card.
  const top = check.ok ? biggestGap(rows) : null
  const demo = Boolean(snapshot?.ranked.some((row) => row.isDemo))

  return (
    <article className="prose wide-prose">
      <p className="kicker">
        <Link href="/form-vs-official">Form vs official</Link>
      </p>
      <h1 className="page-title">{category.name}: form vs official ranking</h1>
      <p className="intro">
        Our rank is current form only. The official list counts points over a longer period, so the two can disagree.
      </p>
      {demo || official?.isTest ? (
        <p className="flag demo">
          Test data.{demo ? ' Every player name is fictional.' : ''}
          {official?.isTest ? ` The official ranks are invented to try out this page, not the real ${official.body}.` : ''}
        </p>
      ) : null}
      {!check.ok ? (
        <p className="gap-callout gap-refused" role="status">
          <strong>No gap shown.</strong> {check.reason.replace(/ \(form (\S+), official (\S+)\)/, '')}
          {check.formAsOf && check.officialAsOf ? (
            <>
              {' '}
              {official.kind === 'fide-standard'
                ? `Our form ranking is as of ${formatUkDate(check.formAsOf)}. The official figures are the FIDE ${official.label ?? 'standard list'}, published ${formatUkDate(check.officialAsOf)}.`
                : `Our form ranking is as of ${formatUkDate(check.formAsOf)} and the official list is as of ${formatUkDate(check.officialAsOf)}.`}
            </>
          ) : null}{' '}
          We only compare the two when both are from the same day.
        </p>
      ) : top ? (
        <p className="gap-callout">
          <strong>Biggest gap:</strong> {top.name} is {gapText(top).replace(' on form', '')} on form than on the official list
          ({top.formRank} vs {top.officialRank}).
        </p>
      ) : (
        <p className="gap-callout">Both lists agree on every place.</p>
      )}
      <div className="scroll-x">
        <table className="stat-table gap-table">
          <caption className="sr-only">
            {check.ok
              ? `${category.name} current-form rank next to the official rank, with the difference`
              : `${category.name} current-form rank and official rank, from different dates, with no difference worked out`}
          </caption>
          <thead>
            <tr>
              <th scope="col">Player</th>
              <th scope="col">Form</th>
              <th scope="col">Official</th>
              {check.ok ? <th scope="col">Gap</th> : null}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const isTop = top?.personCode === row.personCode
              const tone = row.gap == null || row.gap === 0 ? 'even' : row.gap > 0 ? 'up' : 'down'
              return (
                <tr key={row.personCode} className={isTop ? 'is-top-gap' : undefined}>
                  <th scope="row">
                    <Link href={`/${slug}/${row.slug}`}>{row.name}</Link>
                  </th>
                  <td>{row.formRank}</td>
                  <td>{row.officialRank ?? '—'}</td>
                  {check.ok ? (
                  <td className={`gap gap-${tone}`}>
                    <span aria-hidden="true">{shortGap(row)}</span>
                    <span className="sr-only">{gapText(row)}</span>
                    {isTop ? <span className="sr-only"> (biggest gap)</span> : null}
                  </td>
                  ) : null}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {check.ok ? <p className="meta">▲ means higher on form than on the official list, ▼ lower. Only players with a full form rank are listed. Provisional players are left out.</p> : <p className="meta">Each column is from its own date, so read them separately. Only players with a full form rank are listed.</p>}
      {official ? (
        <p className="meta source-line">
          Official source: <a href={official.sourceUrl} rel="noopener noreferrer">{official.body}</a>
          {official.label ? `, ${official.label}` : ''}, {official.kind === 'fide-standard' ? 'published' : 'as of'}{' '}
          {official.asOf ? formatUkDate(official.asOf) : 'an unknown date'}.
          {official.kind === 'fide-standard'
            ? ' Official figures are FIDE world ranks among active players, matched by the FIDE ID in the broadcast games. A player with no active row on that list shows a dash.'
            : ''} Our form ranking as of {snapshot?.asOf ? formatUkDate(snapshot.asOf) : 'an unknown date'}.
        </p>
      ) : (
        <p className="meta">No official list is stored for this sport yet.</p>
      )}
      <p className="meta">
        <Link href={`/${slug}`}>Full {category.name.toLowerCase()} ranking</Link> · <Link href="/methodology">How the score works</Link>
      </p>
    </article>
  )
}
