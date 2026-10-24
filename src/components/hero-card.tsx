import Link from 'next/link'

import { ageBandLabel } from '@/lib/age'
import type { BoardRow } from '@/lib/data'
import { movementText } from '@/lib/format'
import { sportTheme } from '@/lib/sports'

import { CountUp, Sparkline } from './motion'
import { Portrait } from './portrait'

export function HeroCard({
  leader,
  categorySlug,
  categoryName,
}: {
  leader: BoardRow
  categorySlug: string
  categoryName: string
}) {
  const theme = sportTheme(categorySlug)
  const band = ageBandLabel(leader.age)
  return (
    <article className={`hero-card ${theme.texture}`}>
      <Portrait
        name={leader.name}
        texture={theme.texture}
        caption={leader.isDemo ? 'Photograph to follow · fictional record' : 'Photograph to follow'}
      />
      <div className="hero-copy">
        <p className="kicker">
          {theme.epithet} · {categoryName}
        </p>
        <p className="hero-rank">
          <span className="sr-only">Rank </span>
          {String(leader.rank ?? 0).padStart(2, '0')}
        </p>
        <h2 className="hero-name">
          <Link href={`/${categorySlug}/${leader.slug}`}>{leader.name}</Link>
        </h2>
        <p className="hero-meta">
          {[leader.nationality, band, leader.isDemo ? 'Fictional demonstration' : null].filter(Boolean).join(' · ')}
        </p>
        <div className="hero-stats">
          <div className="stat">
            {leader.score == null ? <b>–</b> : <CountUp value={leader.score} decimals={2} className="stat-num" />}
            <span>Form score</span>
          </div>
          <div className="stat">
            <b className={`move ${leader.movementLabel}`}>{movementText(leader.movementLabel, leader.movement)}</b>
            <span>Since the last weekly snapshot</span>
          </div>
          <Sparkline values={leader.form} />
        </div>
      </div>
    </article>
  )
}
