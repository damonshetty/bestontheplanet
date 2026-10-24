import Link from 'next/link'

import { movementText } from '@/lib/format'
import type { PublicRow } from '@/lib/recompute'

export function RankingList({ rows, category }: { rows: PublicRow[]; category: string }) {
  if (rows.length === 0) {
    return <p className="empty">No one has enough verified results to be ranked.</p>
  }
  return (
    <ol className="ranking">
      {rows.map((row) => {
        const move = movementText(row.movementLabel, row.movement)
        const range =
          row.rankLow != null && row.rankHigh != null && row.rankLow !== row.rankHigh
            ? `Rank range ${row.rankLow}–${row.rankHigh}`
            : null
        return (
          <li key={row.personCode}>
            <Link href={`/${category}/${row.slug}`} className="rank-row">
              <span className="rank">{row.rank}</span>
              <span className="who">
                <span className="name">{row.name}</span>
                {range ? <span className="range">{range}</span> : null}
                {row.coverage < 0.999 ? <span className="range">Partial inputs</span> : null}
              </span>
              <span className="score">{row.score == null ? '–' : row.score.toFixed(2)}</span>
              <span className={`move ${row.movementLabel}`}>{move}</span>
            </Link>
          </li>
        )
      })}
    </ol>
  )
}

export function PlainList({ rows, category, empty }: { rows: PublicRow[]; category: string; empty: string }) {
  if (rows.length === 0) return <p className="empty">{empty}</p>
  return (
    <ul className="plain-list">
      {rows.map((row) => (
        <li key={row.personCode}>
          <Link href={`/${category}/${row.slug}`}>
            <span>{row.name}</span>
            <span>{row.score == null ? 'Not scored' : row.score.toFixed(2)}</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
