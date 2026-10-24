import Link from 'next/link'
import { notFound } from 'next/navigation'

import { JsonLd } from '@/components/json-ld'
import { DemoFlag, DraftFlag, PeoplesRank } from '@/components/shell'
import { getPerson } from '@/lib/data'
import { formatUkDate, formatUkDateTime, movementText } from '@/lib/format'
import { pageMetadata } from '@/lib/seo'
import { absoluteUrl } from '@/lib/site'
import { initials } from '@/lib/text'

type Args = { params: Promise<{ slug: string; person: string }> }

export async function generateMetadata({ params }: Args) {
  const { slug, person: personSlug } = await params
  const loaded = await getPerson(slug, personSlug)
  if (!loaded) return {}
  return pageMetadata({
    title: `${loaded.person.name} ${loaded.category.name} form`,
    description: loaded.person.isDemo
      ? `${loaded.person.name} is a fictional demonstration record in the ${loaded.category.name} draft ranking.`
      : `${loaded.person.name} in the ${loaded.category.name} live form ranking.`,
    path: `/${loaded.category.slug}/${loaded.person.slug}`,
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
        <span className="tile" aria-hidden="true">
          {initials(person.name)}
        </span>
        <div>
          <p className="kicker">{category.name} · {person.status}</p>
          <h1 className="page-title">{person.name}</h1>
          <p className="meta">
            {person.nationality ? `${person.nationality}. ` : null}
            ID {person.personCode}.
            {snapshot?.computedAt ? ` Ranking last updated ${formatUkDateTime(snapshot.computedAt)}.` : null}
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
                <b>{row.score == null ? '–' : row.score.toFixed(2)}</b>
                <span>Score</span>
              </div>
              <div className="stat">
                <b>{movementText(row.movementLabel, row.movement)}</b>
                <span>Since previous snapshot</span>
              </div>
              <div className="stat">
                <b>
                  {row.rankLow != null && row.rankHigh != null ? `${row.rankLow}–${row.rankHigh}` : '–'}
                </b>
                <span>Draft rank range</span>
              </div>
            </div>
          ) : (
            <p className="empty">Not on the latest ranking. Retired people are left off the live list.</p>
          )}
          {row && row.components.length > 0 ? (
            <table className="components">
              <caption className="sr-only">Score components</caption>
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
                    <td>{component.normalised == null ? '–' : component.normalised.toFixed(1)}</td>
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
                {results.map((result) => (
                  <li key={result.id}>
                    <strong>{result.eventName}</strong>
                    {result.eventDate ? ` · ${formatUkDate(result.eventDate)}` : null}
                    {result.tier ? ` · tier ${result.tier}` : null}
                    <div>
                      {result.outcome ? `${result.outcome}` : null}
                      {result.position ? ` · P${result.position}` : null}
                      {result.opponent ? ` · against ${result.opponent}` : null}
                      {result.score != null ? ` · figure ${result.score}` : null}
                    </div>
                    <div>
                      <a href={result.sourceUrl}>Source</a>
                      {result.secondSourceUrl ? (
                        <>
                          {' · '}
                          <a href={result.secondSourceUrl}>Second source</a>
                        </>
                      ) : null}
                      {result.checkedOn ? ` · checked ${formatUkDate(result.checkedOn)}` : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {person.aliases.length > 0 ? (
            <p className="meta">Also searched as {person.aliases.join(', ')}.</p>
          ) : null}
        </div>
        <PeoplesRank subject={person.name} />
      </div>
    </>
  )
}
