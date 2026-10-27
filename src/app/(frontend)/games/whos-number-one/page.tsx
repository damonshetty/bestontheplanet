import Link from 'next/link'

import { ClueGame } from '@/components/play/clue-game'
import { loadPlayBoards } from '@/lib/play/boards'
import { ukDateISO } from '@/lib/play/clock'
import { buildDaily } from '@/lib/play/daily'
import { formatUkDate } from '@/lib/format'
import { pageMetadata } from '@/lib/seo'
import { absoluteUrl } from '@/lib/site'

export const metadata = pageMetadata({
  title: "Who's number 1?",
  description: 'Three clues from the number 1 ranking card. The same puzzle for everyone on the UK date.',
  path: '/games/whos-number-one',
})

export default async function WhosNumberOnePage() {
  const today = ukDateISO()
  const daily = buildDaily(await loadPlayBoards(), today)
  const puzzle = daily.clue
  return (
    <article>
      <p className="crumbs">
        <Link href="/games">Games</Link>
        <span aria-hidden="true"> / </span>
        <span>Who&apos;s number 1?</span>
      </p>
      <p className="kicker">Daily · {formatUkDate(today)}</p>
      <h1 className="page-title">Who&apos;s number 1?</h1>
      {puzzle ? (
        <ClueGame puzzle={puzzle} dateLabel={formatUkDate(today)} shareUrl={absoluteUrl('/games/whos-number-one')} />
      ) : (
        <p className="empty">This puzzle needs a ranking snapshot with at least three people. Recompute a category, then come back.</p>
      )}
    </article>
  )
}
