import Link from 'next/link'

import { DemoFlag } from '@/components/shell'
import { loadPlayBoards } from '@/lib/play/boards'
import { ukDateISO } from '@/lib/play/clock'
import { PLAY_COPY } from '@/lib/play/copy'
import { buildDaily } from '@/lib/play/daily'
import { formatUkDate } from '@/lib/format'
import { pageMetadata } from '@/lib/seo'

export const metadata = pageMetadata({
  title: 'Daily games',
  description: 'Higher or lower, order these five, and who is number 1. The same puzzle for everyone on the UK date.',
  path: '/games',
  indexable: false,
})

export default async function GamesPage() {
  const today = ukDateISO()
  const boards = await loadPlayBoards()
  const daily = buildDaily(boards, today)
  const demo = Boolean(daily.higher?.demo || daily.order?.demo || daily.clue?.demo || boards.some((board) => board.demo))
  return (
    <article>
      <p className="kicker">Daily · {formatUkDate(today)}</p>
      <h1 className="page-title">Games</h1>
      <p className="dek">{PLAY_COPY.sameDay} {PLAY_COPY.device}</p>
      <p>{PLAY_COPY.sound}</p>
      <DemoFlag on={demo} />
      <ul className="play-hub">
        <li>
          <Link href="/games/higher-or-lower">
            <strong>Higher or lower</strong>
            <span>{daily.higher ? `${daily.higher.category}. A rating, or a place on the list.` : 'Needs a ranking with five or more people.'}</span>
          </Link>
        </li>
        <li>
          <Link href="/games/order-five">
            <strong>Order these 5</strong>
            <span>{daily.order ? `${daily.order.category}. Scored by how far each pick is.` : 'Needs a ranking with five or more people.'}</span>
          </Link>
        </li>
        <li>
          <Link href="/games/whos-number-one">
            <strong>Who&apos;s number 1?</strong>
            <span>{daily.clue ? `${daily.clue.category}. Three clues, three names.` : 'Needs a ranking with three or more people.'}</span>
          </Link>
        </li>
        <li>
          <Link href="/games/picks">
            <strong>Weekly calls</strong>
            <span>Compared with the locked forecast and the result. Nothing is won or lost.</span>
          </Link>
        </li>
      </ul>
    </article>
  )
}
