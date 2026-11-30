import Link from 'next/link'
import { notFound } from 'next/navigation'

import { ChartCard } from '@/components/chart-card'
import { AccuracyChart, CalibrationChart } from '@/components/forecast-charts'
import { PredictionsBoard } from '@/components/predictions-board'
import { DemoFlag, DraftFlag } from '@/components/shell'
import { getPredictionBoard } from '@/lib/predictions/board'
import { pageMetadata } from '@/lib/seo'
import { forecastsPublic } from '@/lib/settings'

export const metadata = pageMetadata({
  title: 'Predictions',
  description: 'Locked forecasts from the live ratings, with Brier score, log loss and a short fictional track record.',
  path: '/predictions',
  indexable: false,
})

export default async function PredictionsPage() {
  if (!forecastsPublic()) notFound()
  const board = await getPredictionBoard()
  return (
    <article>
      <p className="kicker">Forecast · draft</p>
      <h1 className="page-title">Predictions</h1>
      <DraftFlag status="draft" />
      <DemoFlag on={board.demo} />
      <div className="prose">
        <p>
          Each probability is locked before the fixture date and is not edited afterwards. Resolved rows on this page are a
          replay of the fictional seed: the model saw only demonstration results from earlier dates. They were not published
          in advance. Upcoming rows are locked from the ratings as they stand today.
        </p>
        <p>
          A head-to-head uses the Elo rating blended with recency-weighted form, then shrinks the gap with the Glicko-2
          deviation so an idle player is less certain. Chess adds a draw. Formula 1 win probabilities are Plackett-Luce.
          The 95% band is rating ± 1.96 deviations. The method is written out on the{' '}
          <Link href="/methodology/forecasting">forecasting note</Link>.
        </p>
        <p>
          Search engines are asked not to index this site. Nothing here is a real fixture or a real result.
        </p>
        <p>
          <Link href="/games/picks">Make a weekly call</Link> on this device. It is compared with the locked forecast and with
          the result once that result is in. Nothing is won or lost.
        </p>
      </div>
      <ChartCard
        title="Prediction accuracy"
        description="Running share of resolved forecasts whose unique favourite happened. The sample is the locked fictional replay."
        demo={board.demo}
      >
        <AccuracyChart
          rows={board.resolved.map((card) => ({
            date: card.startsOn,
            label: card.fixture,
            correct: card.correct === true,
          }))}
        />
      </ChartCard>
      <ChartCard
        title="Calibration"
        description="Bins of the favourite’s probability against how often that favourite happened."
        demo={board.demo}
      >
        <CalibrationChart buckets={board.calibration} />
      </ChartCard>
      <PredictionsBoard board={board} />
    </article>
  )
}
