import Link from 'next/link'

import { DailyClue } from '@/components/play/daily-games'
import { loadPlayBoards } from '@/lib/play/boards'
import { ukDateISO } from '@/lib/play/clock'
import { buildDaily } from '@/lib/play/daily'
import { pageMetadata } from '@/lib/seo'
import { absoluteUrl } from '@/lib/site'

export const metadata = pageMetadata({
  title: "Who's number 1?",
  description: 'Three clues about the current number 1. The same puzzle for everyone on the UK date.',
  path: '/games/whos-number-one',
  indexable: false,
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
      <DailyClue
        initialDate={today}
        puzzle={puzzle}
        title="Who's number 1?"
        shareUrl={absoluteUrl('/games/whos-number-one')}
        emptyText="This puzzle needs a ranking with at least three people."
      />
    </article>
  )
}
