import Link from 'next/link'

import { HigherGame } from '@/components/play/higher-game'
import { loadPlayBoards } from '@/lib/play/boards'
import { ukDateISO } from '@/lib/play/clock'
import { buildDaily } from '@/lib/play/daily'
import { formatUkDate } from '@/lib/format'
import { pageMetadata } from '@/lib/seo'
import { absoluteUrl } from '@/lib/site'

export const metadata = pageMetadata({
  title: 'Higher or lower',
  description: 'A daily higher or lower puzzle on rating or place on the list. Same puzzle on the UK date.',
  path: '/games/higher-or-lower',
  indexable: false,
})

export default async function HigherOrLowerPage() {
  const today = ukDateISO()
  const daily = buildDaily(await loadPlayBoards(), today)
  const puzzle = daily.higher
  return (
    <article>
      <p className="crumbs">
        <Link href="/games">Games</Link>
        <span aria-hidden="true"> / </span>
        <span>Higher or lower</span>
      </p>
      <p className="kicker">Daily · {formatUkDate(today)}</p>
      <h1 className="page-title">Higher or lower</h1>
      {puzzle ? (
        <HigherGame puzzle={puzzle} dateLabel={formatUkDate(today)} shareUrl={absoluteUrl('/games/higher-or-lower')} />
      ) : (
        <p className="empty">This puzzle needs a ranking with at least five people.</p>
      )}
    </article>
  )
}
