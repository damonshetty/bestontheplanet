import Link from 'next/link'

import { matchReason } from '@/components/move-chip'
import { getCatalogue } from '@/lib/data'
import { pageMetadata } from '@/lib/seo'
import { rankSearch } from '@/lib/search/rank'

export const metadata = pageMetadata({
  title: 'Search',
  description: 'Search players, sports, events and pages by name, nickname, nationality or sport. Typos and accents still match.',
  path: '/search',
  indexable: false,
})

type Args = { searchParams: Promise<{ q?: string }> }

function subtitle(kind: string, sport: string | null, nationality: string | null, isDemo: boolean, detail: string): string {
  if (kind === 'player') {
    return [sport, nationality, isDemo ? 'fictional demonstration' : null].filter(Boolean).join(' · ')
  }
  if (kind === 'event') return [sport, detail, isDemo ? 'fictional event' : null].filter(Boolean).join(' · ')
  if (kind === 'page') return detail
  return detail === 'Hub' ? 'Hub' : 'Ranking'
}

export default async function SearchPage({ searchParams }: Args) {
  const { q } = await searchParams
  const query = q ?? ''
  const hits = query.trim() ? rankSearch(query, await getCatalogue(), 30) : []
  return (
    <article>
      <p className="kicker">Search</p>
      <h1 className="page-title">Find a player, sport, event or page</h1>
      <form action="/search" role="search" className="search-page">
        <label htmlFor="search-q">Name, nickname, country or sport</label>
        <input id="search-q" name="q" type="search" defaultValue={query} placeholder="Try Demmo Plyer or Wales" />
        <button type="submit">Search</button>
      </form>
      {!query.trim() ? (
        <p className="empty">
          Search is accent-insensitive and tolerates typos. Nicknames edited in the admin are included. Ctrl K opens the
          same index from any page.
        </p>
      ) : null}
      {query.trim() && hits.length === 0 ? <p className="empty">No matches for “{query}”.</p> : null}
      <ul className="hub-list">
        {hits.map((hit) => (
          <li key={hit.entry.id}>
            <Link href={hit.entry.href}>
              <strong>{hit.entry.title}</strong>
              <div>
                {[
                  subtitle(hit.entry.kind, hit.entry.sport, hit.entry.nationality, hit.entry.isDemo, hit.entry.detail),
                  matchReason(hit.matchedOn),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </article>
  )
}
