import Link from 'next/link'
import { notFound } from 'next/navigation'

import { DemoFlag } from '@/components/shell'
import { getPersonFormResults } from '@/lib/data'
import { chartGeometry, FORM_HISTORY, formHistory } from '@/lib/form-history'
import { formatShortUk, formatUkDate } from '@/lib/format'
import { pageMetadata } from '@/lib/seo'
import { isNoindex } from '@/lib/site'

const monthYear = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'Europe/London' })

type Args = { params: Promise<{ slug: string; person: string }> }

export async function generateMetadata({ params }: Args) {
  const { slug, person } = await params
  const loaded = await getPersonFormResults(slug, person)
  if (!loaded) return {}
  return pageMetadata({
    title: `${loaded.person.name}: form history`,
    description: `${loaded.person.name}'s ${loaded.category.name.toLowerCase()} form over time, from sourced results only.`,
    path: `/${slug}/${person}/form`,
    // Never indexed while the site is private (pageMetadata also does this; stated here on purpose).
    indexable: !isNoindex(),
  })
}

export default async function FormHistoryPage({ params }: Args) {
  const { slug, person: personSlug } = await params
  const loaded = await getPersonFormResults(slug, personSlug)
  if (!loaded) notFound()
  const { category, person, results } = loaded
  const h = formHistory(results)
  const g = chartGeometry(h)
  const leftOut = h.left.noSource + h.left.noDate + h.left.noOutcome
  return (
    <article className="prose wide-prose">
      <p className="kicker">
        <Link href={`/${category.slug}`}>{category.name}</Link> · <Link href={`/${category.slug}/${person.slug}`}>{person.name}</Link>
      </p>
      <h1 className="page-title">{person.name}: form history</h1>
      <p className="intro">Every checked result we hold, with its source. The line is the average of the last {FORM_HISTORY.window} results.</p>
      <DemoFlag on={person.isDemo} />
      {g ? (
        <figure className="form-history">
          <svg viewBox={`0 0 ${g.width} ${g.height}`} role="img" aria-label={`Form from ${formatUkDate(g.first)} to ${formatUkDate(g.last)}`}>
            <line x1="52" x2={g.width - 28} y1={g.height - 28} y2={g.height - 28} className="axis" />
            <line x1="52" x2={g.width - 28} y1="28" y2="28" className="axis faint" />
            <text x="4" y="32" className="tick">Win</text>
            <text x="4" y={g.height - 24} className="tick">Loss</text>
            {g.lines.map((d) => <path key={d} d={d} className="trend" />)}
            {g.dots.map(({ x, y, p }) => (
              <circle key={p.id} cx={x} cy={y} r="4" className="dot">
                <title>{`${formatShortUk(p.date)} · ${p.eventName}${p.opponent ? ` v ${p.opponent}` : ''} · ${p.label}`}</title>
              </circle>
            ))}
            <text x="52" y={g.height - 6} className="tick">{monthYear(g.first)}</text>
            <text x={g.width - 28} y={g.height - 6} className="tick end">{monthYear(g.last)}</text>
          </svg>
          <figcaption className="meta">
            Dots are single results (top is a win, bottom a loss; field finishes sit by place). The line breaks where there were no results for over {FORM_HISTORY.breakAfterDays} days, rather than guessing. Window, minimum and gap are placeholders.
          </figcaption>
        </figure>
      ) : (
        <p className="empty">
          {h.points.length === 0
            ? 'No sourced results on file yet, so there is no form history to show.'
            : `Only ${h.points.length} sourced result${h.points.length === 1 ? '' : 's'} so far. A trend needs at least ${FORM_HISTORY.minPoints}.`}{' '}
          We do not fill in history we have not checked.
        </p>
      )}
      {leftOut ? (
        <p className="meta">
          Left out: {[h.left.noSource && `${h.left.noSource} without a source`, h.left.noDate && `${h.left.noDate} without a date`, h.left.noOutcome && `${h.left.noOutcome} without a result`].filter(Boolean).join(', ')}.
        </p>
      ) : null}
      {h.points.length ? (
        <div className="scroll-x">
          <table className="form-history-table">
            <thead>
              <tr><th>Date</th><th>Event</th><th>Opponent</th><th>Result</th><th>Source</th></tr>
            </thead>
            <tbody>
              {[...h.points].reverse().map((p) => (
                <tr key={p.id}>
                  <td>{formatUkDate(p.date)}</td>
                  <td>{p.eventName}</td>
                  <td>{p.opponent ?? '—'}</td>
                  <td>{p.label}</td>
                  <td><a href={p.sourceUrl} rel="nofollow noopener" target="_blank">Source</a></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </article>
  )
}
