import Link from 'next/link'

import { DailyOrder } from '@/components/play/daily-games'
import { loadPlayBoards } from '@/lib/play/boards'
import { ukDateISO } from '@/lib/play/clock'
import { buildDaily } from '@/lib/play/daily'
import { pageMetadata } from '@/lib/seo'
import { absoluteUrl } from '@/lib/site'

export const metadata = pageMetadata({
  title: 'Order these 5',
  description: 'Put five names in order. The score is how far each pick is from the right place.',
  path: '/games/order-five',
  indexable: false,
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
      <DailyOrder
        initialDate={today}
        puzzle={puzzle}
        title="Order these 5"
        shareUrl={absoluteUrl('/games/order-five')}
        emptyText="This puzzle needs a ranking with at least five people."
      />
    </article>
  )
}
