import Link from 'next/link'

import { PicksClient } from '@/components/play/picks-client'
import { loadWeeklyCalls } from '@/lib/play/calls'
import { ukDateISO } from '@/lib/play/clock'
import { PLAY_COPY } from '@/lib/play/copy'
import { formatUkDate } from '@/lib/format'
import { pageMetadata } from '@/lib/seo'
import { forecastsPublic } from '@/lib/settings'

export const metadata = pageMetadata({
  title: 'Weekly calls',
  description: 'Device-only calls, scored against locked forecasts and results once those results are in.',
  path: '/games/picks',
  indexable: false,
})

export default async function PicksPage() {
  const today = ukDateISO()
  const calls = await loadWeeklyCalls(undefined, today)
  return (
    <article>
      <p className="crumbs">
        <Link href="/games">Games</Link>
        {forecastsPublic() ? (
          <>
            <span aria-hidden="true"> / </span>
            <Link href="/predictions">Predictions</Link>
          </>
        ) : null}
      </p>
      <p className="kicker">Week · {formatUkDate(today)}</p>
      <h1 className="page-title">Weekly calls</h1>
      <p className="dek">{PLAY_COPY.noStake} {PLAY_COPY.device}</p>
      <PicksClient today={calls.today} demo={calls.demo} current={calls.current} earlier={calls.earlier} />
    </article>
  )
}
