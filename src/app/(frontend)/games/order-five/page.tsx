import Link from 'next/link'

import { OrderGame } from '@/components/play/order-game'
import { loadPlayBoards } from '@/lib/play/boards'
import { ukDateISO } from '@/lib/play/clock'
import { buildDaily } from '@/lib/play/daily'
import { formatUkDate } from '@/lib/format'
import { pageMetadata } from '@/lib/seo'
import { absoluteUrl } from '@/lib/site'

export const metadata = pageMetadata({
  title: 'Order these 5',
  description: 'Put five names in order. The score is how far each pick is from the right place.',
  path: '/games/order-five',
})

export default async function OrderFivePage() {
  const today = ukDateISO()
  const daily = buildDaily(await loadPlayBoards(), today)
  const puzzle = daily.order
  return (
    <article>
      <p className="crumbs">
        <Link href="/games">Games</Link>
        <span aria-hidden="true"> / </span>
        <span>Order these 5</span>
      </p>
      <p className="kicker">Daily · {formatUkDate(today)}</p>
      <h1 className="page-title">Order these 5</h1>
      {puzzle ? (
        <OrderGame puzzle={puzzle} dateLabel={formatUkDate(today)} shareUrl={absoluteUrl('/games/order-five')} />
      ) : (
        <p className="empty">This puzzle needs a ranking snapshot with at least five people. Recompute a category, then come back.</p>
      )}
    </article>
  )
}
