import Link from 'next/link'

import { searchPeople } from '@/lib/data'
import { pageMetadata } from '@/lib/seo'
import { fold } from '@/lib/text'

export const metadata = pageMetadata({
  title: 'Search people',
  description: 'Search people by name or alias, including spellings without accents.',
  path: '/search',
  indexable: false,
})

type Args = { searchParams: Promise<{ q?: string }> }

export default async function SearchPage({ searchParams }: Args) {
  const { q } = await searchParams
  const query = fold(q ?? '')
  const hits = query ? await searchPeople(query) : []
  return (
    <article>
      <p className="kicker">Search</p>
      <h1 className="page-title">Find a person</h1>
      <form action="/search" role="search" className="search">
        <label htmlFor="search-q" className="sr-only">
          Name or alias
        </label>
        <input id="search-q" name="q" type="search" defaultValue={q ?? ''} placeholder="Try Démo or Demo" />
      </form>
      {!query ? <p className="empty">Search a name, nickname or spelling. Accents are folded, so Démo matches Demo.</p> : null}
      {query && hits.length === 0 ? <p className="empty">No one matched “{q}”.</p> : null}
      <ul className="hub-list">
        {hits.map((hit) => (
          <li key={hit.personCode}>
            {hit.categorySlug ? (
              <Link href={`/${hit.categorySlug}/${hit.slug}`}>
                <strong>{hit.name}</strong>
                <div>
                  {hit.personCode}
                  {hit.isDemo ? ' · demonstration' : ''} · {hit.status}
                </div>
              </Link>
            ) : (
              <div>
                <strong>{hit.name}</strong>
                <div>No category yet.</div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </article>
  )
}
