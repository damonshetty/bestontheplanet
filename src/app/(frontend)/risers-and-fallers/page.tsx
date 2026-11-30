import Link from 'next/link'
import { notFound } from 'next/navigation'

import { formatUkDate } from '@/lib/format'
import type { Mover } from '@/lib/movers/diff'
import { loadMovers } from '@/lib/movers/load'
import { pageMetadata } from '@/lib/seo'

export const dynamic = 'force-dynamic'

export const metadata = pageMetadata({
  title: 'Risers and fallers this week',
  description: 'Who climbed and who dropped in the current-form rankings since the previous snapshot.',
  path: '/risers-and-fallers',
})

function MoverList({ title, movers, slug }: { title: string; movers: Mover[]; slug: string }) {
  return (
    <div className="movers-col">
      <h3>{title}</h3>
      {movers.length === 0 ? (
        <p className="meta">Nobody.</p>
      ) : (
        <ol className="movers-list">
          {movers.map((m) => (
            <li key={m.personCode}>
              <Link href={`/${slug}/${m.slug}`}>{m.name}</Link>{' '}
              <span className={m.change > 0 ? 'gap-up' : 'gap-down'}>
                <span aria-hidden="true">{m.change > 0 ? '▲' : '▼'}</span>
                <span className="sr-only">{m.change > 0 ? 'up' : 'down'}</span>
                {Math.abs(m.change)}
              </span>{' '}
              <span className="meta">({m.from} to {m.to})</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

export default async function RisersFallersPage() {
  const sports = await loadMovers()
  // One snapshot per sport means nothing moved yet. The footer hides its link too.
  if (!sports.some((sport) => sport.priorAsOf != null)) notFound()
  const demo = sports.some((s) => s.demo)
  return (
    <article className="prose wide-prose">
      <p className="kicker">Weekly</p>
      <h1 className="page-title">Risers and fallers</h1>
      <p className="intro">Who moved in each current-form ranking since the snapshot before. Worked out by comparing the two lists, nothing else.</p>
      {demo ? <p className="flag demo">Demonstration data. Every name here is fictional.</p> : null}
      {sports.map((sport) => (
        <section key={sport.slug} className="section movers">
          <h2>
            <Link href={`/${sport.slug}`}>{sport.name}</Link>
          </h2>
          {sport.priorAsOf ? (
            <>
              <p className="meta">
                {formatUkDate(sport.priorAsOf)} to {sport.asOf ? formatUkDate(sport.asOf) : 'now'}
              </p>
              {sport.risers.length || sport.fallers.length ? (
                <div className="movers-grid">
                  <MoverList title="Up" movers={sport.risers} slug={sport.slug} />
                  <MoverList title="Down" movers={sport.fallers} slug={sport.slug} />
                </div>
              ) : (
                <p>No climbs or drops among players on both lists.</p>
              )}
              {sport.entered.length || sport.left.length ? (
                <p className="meta">
                  {sport.entered.length ? `New on the list: ${sport.entered.map((m) => `${m.name} (${m.to})`).join(', ')}. ` : ''}
                  {sport.left.length ? `Dropped off: ${sport.left.map((m) => m.name).join(', ')}.` : ''}
                </p>
              ) : null}
            </>
          ) : (
            <p className="meta">Only one snapshot so far, so there is nothing to compare yet.</p>
          )}
        </section>
      ))}
    </article>
  )
}
