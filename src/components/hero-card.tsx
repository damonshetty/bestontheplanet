import Link from 'next/link'

import { ageBandLabel } from '@/lib/age'
import type { BoardRow } from '@/lib/data'
import { formatUkDate } from '@/lib/format'
import { chessRankLabels, type ChessLeaderOfficial } from '@/lib/official/fide'
import { sportTheme } from '@/lib/sports'

import { ConfidenceMeter } from './confidence-meter'
import { MoveChip } from './move-chip'
import { CountUp, Sparkline } from './motion'
import { Portrait } from './portrait'

export function HeroCard({
  leader,
  categorySlug,
  categoryName,
  official,
  hasPrior = true,
}: {
  leader: BoardRow
  categorySlug: string
  categoryName: string
  official?: ChessLeaderOfficial | null
  /** Hide the movement chip when there is no earlier snapshot to move against. */
  hasPrior?: boolean
}) {
  const theme = sportTheme(categorySlug)
  const band = ageBandLabel(leader.age)
  const chessLabels =
    categorySlug === 'chess' ? chessRankLabels(leader.rank, official?.rank ?? null, official?.listLabel ?? 'November 2026') : null
  return (
    <article className={`hero-card ${theme.texture}`}>
      <Portrait name={leader.name} texture={theme.texture} />
      <div className="hero-copy">
        {chessLabels ? (
          <>
            <p className="form-rank">{chessLabels.form}</p>
            <p className="official-rank">{chessLabels.official}</p>
          </>
        ) : (
          <p className="kicker">
            No. {leader.rank ?? '—'} · {theme.epithet} · {categoryName}
          </p>
        )}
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
          {categorySlug === 'chess' && official ? (
            <div className="stat fide-rating">
              <span className="fide-rating-figure">{official.rating}</span>
              <span>FIDE standard rating</span>
            </div>
          ) : null}
          {hasPrior ? (
            <div className="stat">
              <MoveChip label={leader.movementLabel} movement={leader.movement} />
              <span>Since the last weekly snapshot</span>
            </div>
          ) : null}
          <div className="stat confidence-stat">
            <ConfidenceMeter
              deviation={leader.ratingDeviation}
              ratingLow={leader.ratingLow}
              ratingHigh={leader.ratingHigh}
            />
          </div>
          <Sparkline values={leader.form} />
        </div>
        {categorySlug === 'chess' && official ? (
          <p className="hero-meta">
            <a href={official.sourcePage}>{official.body}</a>
            {`, ${official.listLabel}, published ${formatUkDate(official.publishedOn)}. `}
            <a href={official.sourceUrl}>Rating file</a>.
          </p>
        ) : null}
      </div>
    </article>
  )
}
