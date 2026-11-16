import Link from 'next/link'
import { notFound } from 'next/navigation'

import { ChartCard } from '@/components/chart-card'
import { HeroCard } from '@/components/hero-card'
import { JsonLd } from '@/components/json-ld'
import { PlainList } from '@/components/ranking-list'
import { RankingBoard } from '@/components/ranking-board'
import { RankRace } from '@/components/rank-race'
import { SportCharts } from '@/components/sport-charts'
import { ProvenanceBox } from '@/components/provenance-box'
import { DemoFlag, DraftFlag, PeoplesRank } from '@/components/shell'
import { loadRankRace, loadSportFigures } from '@/lib/charts/load'
import { getCategory } from '@/lib/data'
import { formatUkDate, formatUkDateTime } from '@/lib/format'
import { categoryPageIsIndexable } from '@/lib/indexing-pages'
import { pageMetadata } from '@/lib/seo'
import { absoluteUrl } from '@/lib/site'
import { sportTheme } from '@/lib/sports'

type Args = { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Args) {
  const { slug } = await params
  const loaded = await getCategory(slug)
  if (!loaded) return {}
  const { category } = loaded
  const title =
    category.kind === 'hub' ? `${category.name} rankings` : `Best ${category.name.toLowerCase()} player right now`
  const fixed = category.slug === 'formula-1' ? 'Best Formula 1 driver right now' : title
  const indexable = await categoryPageIsIndexable({
    kind: category.kind,
    id: category.id,
    snapshot: loaded.snapshot,
    children: category.children,
  })
  return pageMetadata({
    title: fixed,
    description: category.summary,
    path: `/${category.slug}`,
    indexable,
  })
}

export default async function CategoryPage({ params }: Args) {
  const { slug } = await params
  const loaded = await getCategory(slug)
  if (!loaded) notFound()
  const { category, snapshot } = loaded
  const crumbs = [
    { name: 'Home', path: '/' },
    ...category.ancestors.map((ancestor) => ({ name: ancestor.name, path: `/${ancestor.slug}` })),
    { name: category.name, path: `/${category.slug}` },
  ]
  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((crumb, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: crumb.name,
      item: absoluteUrl(crumb.path),
    })),
  }
  const demo = Boolean(
    snapshot && [...snapshot.ranked, ...snapshot.provisional, ...snapshot.inactive].some((row) => row.isDemo),
  )

  if (category.kind === 'hub') {
    return (
      <>
        <JsonLd data={breadcrumb} />
        <nav className="crumbs" aria-label="Breadcrumb">
          {crumbs.map((crumb, index) => (
            <span key={crumb.path}>
              {index > 0 ? ' / ' : null}
              <Link href={crumb.path}>{crumb.name}</Link>
            </span>
          ))}
        </nav>
        <p className="kicker">Hub</p>
        <h1 className="page-title">{category.name}</h1>
        <p className="dek">{category.summary}</p>
        <ul className="hub-list">
          {category.children.length === 0 ? (
            <li>Nothing sits under this hub yet. Add a category in the admin and set this hub as its parent.</li>
          ) : (
            category.children.map((child) => (
              <li key={child.slug}>
                <Link href={`/${child.slug}`}>
                  <strong>{child.name}</strong>
                  <div>
                    {child.kind === 'hub'
                      ? 'Hub'
                      : child.leader
                        ? `No. 1 ${child.leader}`
                        : 'Ranking not computed'}
                  </div>
                </Link>
              </li>
            ))
          )}
        </ul>
      </>
    )
  }

  const itemList = snapshot
    ? {
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: `Best ${category.name} right now`,
        dateModified: snapshot.computedAt || snapshot.asOf,
        itemListOrder: 'https://schema.org/ItemListOrderAscending',
        numberOfItems: snapshot.ranked.length,
        itemListElement: snapshot.ranked.map((row) => ({
          '@type': 'ListItem',
          position: row.rank,
          name: row.name,
          url: absoluteUrl(`/${category.slug}/${row.slug}`),
        })),
      }
    : null

  return (
    <>
      <JsonLd data={breadcrumb} />
      {itemList ? <JsonLd data={itemList} /> : null}
      <nav className="crumbs" aria-label="Breadcrumb">
        {crumbs.map((crumb, index) => (
          <span key={crumb.path}>
            {index > 0 ? ' / ' : null}
            <Link href={crumb.path}>{crumb.name}</Link>
          </span>
        ))}
      </nav>
      <p className="kicker">Algorithm rank · unofficial</p>
      <h1 className="page-title sport-question">
        {category.slug === 'formula-1' ? 'Best Formula 1 driver right now' : `Best ${category.name.toLowerCase()} player right now`}
      </h1>
      <DraftFlag status={category.status} />
      <DemoFlag on={demo} />
      {snapshot && snapshot.ranked[0] ? (
        <HeroCard leader={snapshot.ranked[0]} categorySlug={category.slug} categoryName={category.name} />
      ) : null}
      <p className="dek">{category.summary}</p>
      <p className="meta">
        {snapshot?.computedAt
          ? `Last updated ${formatUkDateTime(snapshot.computedAt)}. Results through ${formatUkDate(snapshot.asOf)}.`
          : 'Not computed yet.'}{' '}
        {category.method ? (
          <>
            Method{' '}
            <Link href={`/methodology/${category.method.slug}`}>
              {category.method.name} {category.method.versionLabel}
            </Link>
            .
          </>
        ) : null}
      </p>
      {snapshot?.prior ? (
        <p className="meta">
          Places moved against the {snapshot.prior.kind === 'weekly' ? 'weekly snapshot' : 'previous snapshot'} of{' '}
          {formatUkDate(snapshot.prior.asOf)}.
        </p>
      ) : null}
      <ProvenanceBox method={category.method} sources={category.sources} snapshot={snapshot} />
      {snapshot ? (
        <SportSheet categoryId={category.id} slug={category.slug} demo={demo} />
      ) : null}
      <div className={`layout sport-page ${sportTheme(category.slug).texture}`}>
        <div>
          {!snapshot ? (
            <p className="empty">
              No snapshot yet. Log verified results in the admin, then run <code>npm run recompute -- --category {category.slug}</code>.
            </p>
          ) : (
            <>
              <RankingBoard rows={snapshot.ranked} category={category.slug} />
              <section className="section">
                <h2>Provisional</h2>
                <p className="meta">
                  Fewer verified results than the draft minimum
                  {category.minActivity != null ? ` of ${category.minActivity}` : ''}, or not enough recent activity.
                  Shown without a rank.
                </p>
                <PlainList rows={snapshot.provisional} category={category.slug} empty="No one is provisional." />
              </section>
              {snapshot.inactive.length > 0 ? (
                <section className="section">
                  <h2>Inactive</h2>
                  <p className="meta">Not ranked. The site does not guess why someone is absent.</p>
                  <PlainList rows={snapshot.inactive} category={category.slug} empty="" />
                </section>
              ) : null}
              <section className="section prose">
                <h2>How to read the score</h2>
                <p>
                  The score runs from 0 to 100 inside the current pool. The word under a score is confidence, from the
                  Glicko-2 rating deviation. High means a tight deviation. Low means it is still near the starting cap of
                  350. The bar is the same fact drawn out. Movement is against the previous snapshot, which the
                  demonstration seed stores as a weekly snapshot. Where two places overlap, the row says so. That range
                  reruns the same results with the half-life at 0.8× and 1.2× and with the weights tilted by 10%. It is a
                  draft sensitivity check.
                </p>
                <p>
                  Window {category.windowMonths ?? '—'} months. Half-life {category.decayHalfLifeMonths ?? '—'} months.
                  Missing inputs are left out and the other weights are rescaled. They are never stored as zero.
                </p>
              </section>
              {loaded.events.length > 0 ? (
                <section className="section">
                  <h2>Recent events</h2>
                  <ul className="plain-list">
                    {loaded.events.map((event) => (
                      <li key={event.slug} id={`event-${event.slug}`} className="event-row">
                        <span>
                          {event.name}
                          {event.isDemo ? ' · fictional' : ''}
                        </span>
                        <span>
                          {event.date ? formatUkDate(event.date) : 'Date not stored'} · tier {event.tier}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </>
          )}
        </div>
        <PeoplesRank subject={category.name} />
      </div>
    </>
  )
}

async function SportSheet({ categoryId, slug, demo }: { categoryId: number; slug: string; demo: boolean }) {
  const [race, figures] = await Promise.all([loadRankRace(categoryId), loadSportFigures(categoryId)])
  const raceDemo = demo || race.some((frame) => frame.entries.some((entry) => entry.isDemo))
  return (
    <>
      <ChartCard
        title="Top 10 rank race"
        description="Each frame is a stored snapshot for this sport. Play, pause, or scrub. The rank number and the name travel with the bar."
        demo={raceDemo}
      >
        <RankRace frames={race} />
      </ChartCard>
      <SportCharts slug={slug} rows={figures} demo={demo} />
    </>
  )
}
