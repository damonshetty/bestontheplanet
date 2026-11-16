import Link from 'next/link'

import { formatUkDate, formatUkDateTime } from '@/lib/format'
import { rankingProvenance, type ProvenanceInput } from '@/lib/provenance'

export function ProvenanceBox(props: ProvenanceInput) {
  const data = rankingProvenance(props)
  const methodLabel = [data.methodName, data.versionLabel].filter(Boolean).join(' ')
  return (
    <section className="provenance" aria-labelledby="provenance-heading">
      <h2 id="provenance-heading">How this ranking was made</h2>
      <dl>
        <dt>Method and version</dt>
        <dd>
          {methodLabel && data.methodologyHref ? (
            <>
              <Link href={data.methodologyHref}>{methodLabel}</Link>.
            </>
          ) : methodLabel ? (
            <>{methodLabel}.</>
          ) : (
            'No published method is linked yet.'
          )}
        </dd>
        <dt>Data sources and licence</dt>
        <dd>
          {data.sources.length === 0 ? (
            'No approved sources are listed for this category yet.'
          ) : (
            <ul>
              {data.sources.map((source) => (
                <li key={`${source.name}:${source.url}`}>
                  {source.url ? (
                    <a href={source.url} rel="noopener noreferrer">
                      {source.name}
                    </a>
                  ) : (
                    source.name
                  )}
                  {` · ${source.licence}`}
                  {source.role === 'demonstration' ? ' · demonstration source' : ''}
                </li>
              ))}
            </ul>
          )}
        </dd>
        <dt>Last updated</dt>
        <dd>
          {data.lastUpdated
            ? `Last updated ${formatUkDateTime(data.lastUpdated)}.`
            : 'This ranking has not been computed yet, so there is no last-updated date from stored results.'}
          {data.resultsThrough ? ` Results through ${formatUkDate(data.resultsThrough)}.` : ''}
        </dd>
      </dl>
      {data.methodologyHref ? (
        <p className="meta">
          <Link href={data.methodologyHref}>Read the methodology</Link>
        </p>
      ) : (
        <p className="meta">
          <Link href="/methodology">Read the methodology</Link>
        </p>
      )}
    </section>
  )
}
