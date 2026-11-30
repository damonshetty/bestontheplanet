import Link from 'next/link'

import { rankPageHref, type ListKind, type RankWindow } from '@/lib/rank-pages'

export function RankPager({ slug, kind, window }: { slug: string; kind: ListKind; window: RankWindow }) {
  if (window.pages <= 1 || window.total === 0) return null
  const label = kind === 'ranked' ? 'Ranking pages' : kind === 'provisional' ? 'Provisional pages' : 'Inactive pages'
  const noun = kind === 'ranked' ? 'places' : 'rows'
  return (
    <nav className="rank-pager" aria-label={label}>
      <p>
        {noun === 'places' ? 'Places' : 'Rows'} {window.fromPlace.toLocaleString('en-GB')}–
        {window.toPlace.toLocaleString('en-GB')} of {window.total.toLocaleString('en-GB')}.
      </p>
      <p className="rank-pager-links">
        {window.page > 1 ? (
          <Link href={rankPageHref(slug, kind, window.page - 1)}>Previous</Link>
        ) : null}
        {Array.from({ length: window.pages }, (_, index) => {
          const number = index + 1
          const href = rankPageHref(slug, kind, number)
          if (number === window.page) {
            return (
              <span key={number} aria-current="page">
                {number}
              </span>
            )
          }
          return (
            <Link key={number} href={href}>
              {number}
              <span className="sr-only">, {noun} page</span>
            </Link>
          )
        })}
        {window.page < window.pages ? (
          <Link href={rankPageHref(slug, kind, window.page + 1)}>Next</Link>
        ) : null}
      </p>
    </nav>
  )
}
