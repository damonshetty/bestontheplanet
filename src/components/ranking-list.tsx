import Link from 'next/link'

import type { PublicRow } from '@/lib/recompute'

export function PlainList({ rows, category, empty }: { rows: PublicRow[]; category: string; empty: string }) {
  if (rows.length === 0) return <p className="empty">{empty}</p>
  return (
    <ul className="plain-list">
      {rows.map((row) => (
        <li key={row.personCode}>
          <Link href={`/${category}/${row.slug}`}>
            <span>
              {row.name}
              {row.isDemo ? ' · fictional' : ''}
            </span>
            <span>{row.score == null ? 'Not scored' : row.score.toFixed(2)}</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
