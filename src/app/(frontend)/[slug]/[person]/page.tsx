import Link from 'next/link'
import { notFound } from 'next/navigation'

import { ChartCard } from '@/components/chart-card'
import { FormHeatmap } from '@/components/form-heatmap'
import { ConfidenceMeter } from '@/components/confidence-meter'
import { JsonLd } from '@/components/json-ld'
import { MoveChip } from '@/components/move-chip'
import { CountUp, RatingChart, Sparkline } from '@/components/motion'
import { Portrait } from '@/components/portrait'
import { DemoFlag, DraftFlag } from '@/components/shell'
import { WhyRanked } from '@/components/why-ranked'
import { ageBandLabel } from '@/lib/age'
import { getPerson } from '@/lib/data'
import { formSeries } from '@/lib/form'
import { formatUkDate, formatUkDateTime } from '@/lib/format'
import { personPageIsIndexable } from '@/lib/indexing-pages'
import { pageMetadata } from '@/lib/seo'
import { absoluteUrl } from '@/lib/site'
import { sportTheme } from '@/lib/sports'
import { forecastsPublic } from '@/lib/settings'

type Args = { params: Promise<{ slug: string; person: string }> }

export async function generateMetadata({ params }: Args) {
  const { slug, person: personSlug } = await params
  const loaded = await getPerson(slug, personSlug)
  if (!loaded) return {}
  const indexable = await personPageIsIndexable(loaded.person)
  return pageMetadata({
    title: `${loaded.person.name} ${loaded.category.name} form`,
    description: loaded.person.isDemo
      ? `${loaded.person.name} is a fictional demonstration record in the ${loaded.category.name} draft ranking.`
      : `${loaded.person.name} in the ${loaded.category.name} live form ranking.`,
    path: `/${loaded.category.slug}/${loaded.person.slug}`,
    indexable,
  })
}

export default async function PersonPage({ params }: Args) {
  const { slug, person: personSlug } = await params
  const loaded = await getPerson(slug, personSlug)
  if (!loaded) notFound()
  const { category, person, row, results, snapshot } = loaded
  const crumbs = [
    { name: 'Home', path: '/' },
    ...category.ancestors.map((ancestor) => ({ name: ancestor.name, path: `/${ancestor.slug}` })),
    { name: category.name, path: `/${category.slug}` },
    { name: person.name, path: `/${category.slug}/${person.slug}` },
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
  const personLd = {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: person.name,
    url: absoluteUrl(`/${category.slug}/${person.slug}`),
    identifier: person.personCode,
    nationality: person.nationality ?? undefined,
    description: person.isDemo
      ? 'Demonstration record. Not a real person.'
      : `Listed in the ${category.name} form ranking from verified results.`,
  }
  return (
    <>
      <JsonLd data={breadcrumb} />
      <JsonLd data={personLd} />
      <nav className="crumbs" aria-label="Breadcrumb">
        {crumbs.map((crumb, index) => (
          <span key={crumb.path}>
            {index > 0 ? ' / ' : null}
            {index === crumbs.length - 1 ? crumb.name : <Link href={crumb.path}>{crumb.name}</Link>}
          </span>
        ))}
      </nav>
      <div className="person-head">
        <Portrait name={person.name} texture={sportTheme(category.slug).texture} />
        <div>
          <p className="kicker">{category.name} · {person.status}</p>
          <h1 className="page-title">{person.name}</h1>
          <p className="meta">
            {[person.nationality, ageBandLabel(person.age), `ID ${person.personCode}`].filter(Boolean).join(' · ')}
            {snapshot?.computedAt ? ` Ranking last updated ${formatUkDateTime(snapshot.computedAt)}.` : null}
          </p>
          <p>
            <Link href={`/compare?a=${category.slug}/${person.slug}`}>Compare with another player</Link> · <Link href={`/${category.slug}/${person.slug}/form`}>Form history</Link>
            {forecastsPublic() && (category.slug === 'chess' || category.slug === 'cricket') ? (
              <>
                {' '}
                · <Link href="/predictions">Forecast and track record</Link>
              </>
            ) : null}
          </p>
        </div>
      </div>
      <DraftFlag status={category.status} />
      <DemoFlag on={person.isDemo} />
      {person.summary ? <p>{person.summary}</p> : null}
      <div className="layout">
        <div>
          {row ? (
            <div className="statline">
              <div className="stat">
                <b>{row.rank ?? '–'}</b>
                <span>{row.rank ? 'Algorithm rank' : 'Not given a rank'}</span>
              </div>
              <div className="stat">
                {row.score == null ? <b>–</b> : <CountUp value={row.score} decimals={2} className="stat-num" />}
                <span>Score</span>
              </div>
              {snapshot?.prior ? (
                <div className="stat">
                  <MoveChip label={row.movementLabel} movement={row.movement} />
                  <span>Since previous snapshot</span>
                </div>
              ) : null}
              {row.rankLow != null && row.rankHigh != null && row.rankLow !== row.rankHigh ? (
                <div className="stat">
                  <b>
                    {row.rankLow}–{row.rankHigh}
                  </b>
                  <span>Places that overlap</span>
                </div>
              ) : null}
              <div className="stat confidence-stat">
                <ConfidenceMeter
                  deviation={row.ratingDeviation}
                  ratingLow={row.ratingLow}
                  ratingHigh={row.ratingHigh}
                />
              </div>
            </div>
          ) : (
            <p className="empty">Not on the latest ranking. Retired people are left off the live list.</p>
          )}
          {formSeries(results).length > 0 ? (
            <div className="form-row">
              <Sparkline values={formSeries(results)} />
              <p className="meta">Recent verified results, oldest to newest. A rising line is a win or a better finish.</p>
            </div>
          ) : null}
          {row ? (
            <WhyRanked
              demo={person.isDemo}
              input={{
                movement: row.movement,
                movementLabel: row.movementLabel,
                coverage: row.coverage,
                excludedInputs: row.excludedInputs,
                resultCount: row.resultCount,
                ratingDeviation: row.ratingDeviation,
                ratingLow: row.ratingLow,
                ratingHigh: row.ratingHigh,
                rankLow: row.rankLow,
                rankHigh: row.rankHigh,
                components: row.components,
                results: results.map((result) => ({ outcome: result.outcome })),
              }}
            />
          ) : null}
          <ChartCard
            title="Form calendar"
            description="Verified results by day. W is a win, L a loss, D a draw. A number is a finishing place, or how many results share the day when they disagree."
            demo={person.isDemo}
          >
            <FormHeatmap
              matches={results.map((result) => ({
                date: result.eventDate,
                eventName: result.eventName,
                outcome: result.outcome,
                position: result.position,
              }))}
            />
          </ChartCard>
          <ChartCard
            title="Rating"
            description="The line is the stored rating. The shade is the 95% band when that snapshot kept a deviation."
            demo={person.isDemo}
          >
            <RatingChart points={loaded.history} />
          </ChartCard>
          {row && row.components.length > 0 ? (
            <table className="components">
              <caption>Score components</caption>
              <thead>
                <tr>
                  <th>Input</th>
                  <th>0–100 in the pool</th>
                </tr>
              </thead>
              <tbody>
                {row.components.map((component) => (
                  <tr key={component.key}>
                    <td>
                      {component.label}
                      {component.normalised == null ? ' · excluded' : ''}
                    </td>
                    <td>
                      {component.normalised == null ? (
                        '–'
                      ) : (
                        <span className="bar">
                          <span className="bar-track" aria-hidden="true">
                            <span className="bar-fill" style={{ width: `${Math.min(100, Math.max(0, component.normalised))}%` }} />
                          </span>
                          <span>{component.normalised.toFixed(1)}</span>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
          {category.method ? (
            <p>
              <Link href={`/methodology/${category.method.slug}`}>
                {category.method.name} {category.method.versionLabel}
              </Link>
            </p>
          ) : null}
          <section className="section">
            <h2>Verified results</h2>
            {results.length === 0 ? (
              <p className="empty">No verified results. Pending rows stay in the admin until a second source is added.</p>
            ) : (
              <ul className="results">
                {results.map((result) => {
                  const mark =
                    result.outcome === 'win' ? 'Won' : result.outcome === 'loss' ? 'Lost' : result.outcome === 'draw' ? 'Drew' : null
                  return (
                  <li key={result.id} className="tape">
                    {mark ? <span className={`tape-mark tape-${result.outcome}`}>{mark}</span> : null}
                    <strong>{result.eventName}</strong>
                    <span>
                      {result.eventDate ? formatUkDate(result.eventDate) : 'Date not stored'}
                      {result.tier ? ` · tier ${result.tier}` : ''}
                      {result.position ? ` · P${result.position}` : ''}
                      {result.opponent ? ` · against ${result.opponent}` : ''}
                      {result.score != null ? ` · figure ${result.score}` : ''}
                    </span>
                    <span>
                      <a href={result.sourceUrl}>Source</a>
                      {result.secondSourceUrl ? (
                        <>
                          {' · '}
                          <a href={result.secondSourceUrl}>Second source</a>
                        </>
                      ) : null}
                      {result.checkedOn ? ` · checked ${formatUkDate(result.checkedOn)}` : null}
                    </span>
                  </li>
                  )
                })}
              </ul>
            )}
          </section>
          {person.aliases.length > 0 ? (
            <p className="meta">Also searched as {person.aliases.join(', ')}.</p>
          ) : null}
        </div>
      </div>
    </>
  )
}
