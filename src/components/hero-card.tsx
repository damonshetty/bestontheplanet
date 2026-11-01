import Link from 'next/link'

import { ageBandLabel } from '@/lib/age'
import type { BoardRow } from '@/lib/data'
import { sportTheme } from '@/lib/sports'

import { ConfidenceMeter } from './confidence-meter'
import { MoveChip } from './move-chip'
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
        caption={leader.isDemo ? 'Fictional plate' : 'Plate'}
      />
      <div className="hero-copy">
        <p className="kicker">
          No. {leader.rank ?? '—'} · {theme.epithet} · {categoryName}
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
            <MoveChip label={leader.movementLabel} movement={leader.movement} />
            <span>Since the last weekly snapshot</span>
          </div>
          <div className="stat confidence-stat">
            <ConfidenceMeter
              deviation={leader.ratingDeviation}
              ratingLow={leader.ratingLow}
              ratingHigh={leader.ratingHigh}
            />
          </div>
          <Sparkline values={leader.form} />
        </div>
      </div>
    </article>
  )
}
