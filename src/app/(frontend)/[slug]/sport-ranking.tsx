import Link from 'next/link'
import { notFound } from 'next/navigation'

import { ChartCard } from '@/components/chart-card'
import { HeroCard } from '@/components/hero-card'
import { JsonLd } from '@/components/json-ld'
import { PlainList } from '@/components/ranking-list'
import { RankingBoard } from '@/components/ranking-board'
import { RankPager } from '@/components/rank-pager'
import { RankRace } from '@/components/rank-race'
import { SportCharts } from '@/components/sport-charts'
import { ProvenanceBox } from '@/components/provenance-box'
import { DemoFlag, DraftFlag } from '@/components/shell'
import { loadRankRace, loadSportFigures } from '@/lib/charts/load'
import { getCategory, type BoardRow } from '@/lib/data'
import { formatUkDate, formatUkDateTime } from '@/lib/format'
import { categoryPageIsIndexable } from '@/lib/indexing-pages'
import { RANK_PAGE_SIZE, rankPageHref, rankWindow } from '@/lib/rank-pages'
import { pageMetadata } from '@/lib/seo'
import { absoluteUrl } from '@/lib/site'
import { chessLeaderOfficial } from '@/lib/official/fide'
import { sportTheme } from '@/lib/sports'
import { forecastsPublic } from '@/lib/settings'

export async function sportMetadata(slug: string, rankedPage: number) {
  const loaded = await getCategory(slug)
  if (!loaded) return {}
  const { category } = loaded
  const slice = loaded.snapshot ? rankWindow(loaded.snapshot.ranked.length, rankedPage) : null
  if (rankedPage > 1 && !slice) return {}
  const title =
    rankedPage > 1 && slice
      ? `${category.name} places ${slice.fromPlace} to ${slice.toPlace}`
      : category.kind === 'hub'
        ? `${category.name} rankings`
        : category.slug === 'formula-1'
          ? 'Best Formula 1 driver right now'
          : `Best ${category.name.toLowerCase()} player right now`
  const indexable = await categoryPageIsIndexable({
    kind: category.kind,
    id: category.id,
    snapshot: loaded.snapshot,
    children: category.children,
  })
  const description =
    rankedPage > 1 && slice
      ? `Places ${slice.fromPlace} to ${slice.toPlace} of ${slice.total} in the ${category.name} ranking.`
      : category.summary
  return pageMetadata({
    title,
    description,
    path: rankedPage > 1 ? `/${category.slug}/places/${rankedPage}` : `/${category.slug}`,
    indexable,
  })
}

export async function SportRanking({ slug, rankedPage }: { slug: string; rankedPage: number }) {
  const loaded = await getCategory(slug)
  if (!loaded) notFound()
  const { category, snapshot } = loaded
  const slice = snapshot ? rankWindow(snapshot.ranked.length, rankedPage) : null
  if (rankedPage > 1 && !slice) notFound()
  const rankedRows = snapshot && slice ? snapshot.ranked.slice(slice.start, slice.end) : []
  const crumbs = [
    { name: 'Home', path: '/' },
    ...category.ancestors.map((ancestor) => ({ name: ancestor.name, path: `/${ancestor.slug}` })),
    { name: category.name, path: `/${category.slug}` },
  ]
  if (rankedPage > 1 && slice) {
    crumbs.push({
      name: `Places ${slice.fromPlace} to ${slice.toPlace}`,
      path: `/${category.slug}/places/${rankedPage}`,
    })
  }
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
    if (rankedPage > 1) notFound()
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

  const itemList =
    rankedRows.length > 0
      ? {
          '@context': 'https://schema.org',
          '@type': 'ItemList',
          name:
            slice && slice.pages > 1
              ? `${category.name} places ${slice.fromPlace} to ${slice.toPlace}`
              : `Best ${category.name} right now`,
          dateModified: snapshot?.computedAt || snapshot?.asOf,
          itemListOrder: 'https://schema.org/ItemListOrderAscending',
          numberOfItems: rankedRows.length,
          itemListElement: rankedRows.map((row) => ({
            '@type': 'ListItem',
            position: row.rank,
            name: row.name,
            url: absoluteUrl(`/${category.slug}/${row.slug}`),
          })),
        }
      : null

  const heading =
    rankedPage > 1 && slice
      ? `${category.name} places ${slice.fromPlace} to ${slice.toPlace}`
      : category.slug === 'formula-1'
        ? 'Best Formula 1 driver right now'
        : `Best ${category.name.toLowerCase()} player right now`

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
      <h1 className="page-title sport-question">{heading}</h1>
      <DraftFlag status={category.status} />
      <DemoFlag on={demo} />
      {rankedPage === 1 && snapshot && snapshot.ranked[0] ? (
        <HeroCard
          leader={snapshot.ranked[0]}
          categorySlug={category.slug}
          categoryName={category.name}
          official={category.slug === 'chess' ? chessLeaderOfficial(snapshot.ranked[0].name) : null}
          hasPrior={Boolean(snapshot.prior)}
        />
      ) : null}
      {rankedPage === 1 ? <p className="dek">{category.summary}</p> : null}
      {rankedPage > 1 && slice ? (
        <p className="dek">
          Places {slice.fromPlace.toLocaleString('en-GB')} to {slice.toPlace.toLocaleString('en-GB')} of{' '}
          {slice.total.toLocaleString('en-GB')}. The top of the list, including number one, is on the{' '}
          <Link href={`/${category.slug}`}>{category.name} ranking</Link>.
        </p>
      ) : null}
      <p className="meta">
        {snapshot?.computedAt
          ? `Last updated ${formatUkDateTime(snapshot.computedAt)}. Ratings as of ${formatUkDate(snapshot.asOf)}.`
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
      {forecastsPublic() && (category.slug === 'chess' || category.slug === 'cricket') ? (
        <p className="meta">
          Forecasts: <Link href="/predictions">model probabilities and track record</Link> ·{' '}
          <Link href="/methodology/forecasting">how forecasts are made</Link> ·{' '}
          <Link href="/methodology/backtests">backtests</Link>. For demonstration only, not betting advice.
        </p>
      ) : null}
      {snapshot?.prior ? (
        <p className="meta">
          Places moved against the {snapshot.prior.kind === 'weekly' ? 'weekly snapshot' : 'previous snapshot'} of{' '}
          {formatUkDate(snapshot.prior.asOf)}.
        </p>
      ) : null}
      {slice && slice.pages > 1 ? <RankPager slug={category.slug} kind="ranked" window={slice} /> : null}
      {rankedPage === 1 ? <ProvenanceBox method={category.method} sources={category.sources} snapshot={snapshot} /> : null}
      {snapshot && rankedPage === 1 ? (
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
              <RankingBoard
                rows={rankedRows}
                category={category.slug}
                listTotal={snapshot.ranked.length}
                showMovement={Boolean(snapshot.prior)}
                fromPlace={slice?.fromPlace}
              />
              {rankedPage === 1 ? (
                <SideList
                  title="Provisional"
                  intro={`Fewer verified results than the draft minimum${
                    category.minActivity != null ? ` of ${category.minActivity}` : ''
                  }, or not enough recent activity. Shown without a rank.`}
                  rows={snapshot.provisional}
                  slug={category.slug}
                  kind="provisional"
                  empty="No one is provisional."
                />
              ) : null}
              {rankedPage === 1 ? (
                <SideList
                  title="Inactive"
                  intro="Not ranked. The site does not guess why someone is absent."
                  rows={snapshot.inactive}
                  slug={category.slug}
                  kind="inactive"
                  empty=""
                />
              ) : null}
              {rankedPage === 1 ? (
                <section className="section prose">
                  <h2>How to read the score</h2>
                  <p>
                    The score runs from 0 to 100 inside the current pool. The word under a score is confidence, from the
                    Glicko-2 rating deviation. High means a tight deviation. Low means it is still near the starting cap of
                    350. The bar is the same fact drawn out. Movement is against the previous snapshot, and is left out
                    while only one snapshot exists. Where two places overlap, the row says so. That range
                    reruns the same results with the half-life at 0.8× and 1.2× and with the weights tilted by 10%. It is a
                    draft sensitivity check.
                  </p>
                  <p>
                    Window {category.windowMonths ?? '—'} months. Half-life {category.decayHalfLifeMonths ?? '—'} months.
                    Missing inputs are left out and the other weights are rescaled. They are never stored as zero.
                  </p>
                </section>
              ) : null}
              {rankedPage === 1 && loaded.events.length > 0 ? (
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
      </div>
    </>
  )
}

function SideList({
  title,
  intro,
  rows,
  slug,
  kind,
  empty,
}: {
  title: string
  intro: string
  rows: BoardRow[]
  slug: string
  kind: 'provisional' | 'inactive'
  empty: string
}) {
  if (rows.length === 0) {
    if (!empty) return null
    return (
      <section className="section">
        <h2>{title}</h2>
        <p className="meta">{intro}</p>
        <p className="empty">{empty}</p>
      </section>
    )
  }
  if (rows.length > RANK_PAGE_SIZE) {
    return (
      <section className="section">
        <h2>{title}</h2>
        <p className="meta">{intro}</p>
        <p>
          {rows.length.toLocaleString('en-GB')} players. This list has its own pages so the ranking page stays short.{' '}
          <Link href={rankPageHref(slug, kind, 1)}>Open the {title.toLowerCase()} list</Link>.
        </p>
      </section>
    )
  }
  return (
    <section className="section">
      <h2>{title}</h2>
      <p className="meta">{intro}</p>
      <PlainList rows={rows} category={slug} empty={empty} />
    </section>
  )
}

async function SportSheet({ categoryId, slug, demo }: { categoryId: number; slug: string; demo: boolean }) {
  const [race, figures] = await Promise.all([loadRankRace(categoryId), loadSportFigures(categoryId)])
  const raceDemo = demo || race.some((frame) => frame.entries.some((entry) => entry.isDemo))
  // One stored snapshot is a single frame: nothing races, so the card is left out.
  const showRace = race.length >= 2
  return (
    <>
      {showRace ? (
      <ChartCard
        title="Top 10 rank race"
        description="Each frame is a stored snapshot for this sport. Play, pause, or scrub. The rank number and the name travel with the bar."
        demo={raceDemo}
      >
        <RankRace frames={race} />
      </ChartCard>
      ) : null}
      <SportCharts slug={slug} rows={figures} demo={demo} />
    </>
  )
}
