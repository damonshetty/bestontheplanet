import Link from 'next/link'

import { DailyHigher } from '@/components/play/daily-games'
import { loadPlayBoards } from '@/lib/play/boards'
import { ukDateISO } from '@/lib/play/clock'
import { buildDaily } from '@/lib/play/daily'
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
      <DailyHigher
        initialDate={today}
        puzzle={puzzle}
        title="Higher or lower"
        shareUrl={absoluteUrl('/games/higher-or-lower')}
        emptyText="This puzzle needs a ranking with at least five people."
      />
    </article>
  )
}
