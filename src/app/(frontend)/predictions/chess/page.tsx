import { notFound } from 'next/navigation'

import { ForecastSportPage } from '@/components/forecast-sport-page'
import { pageMetadata } from '@/lib/seo'
import { forecastsPublic } from '@/lib/settings'

export const metadata = pageMetadata({
  title: 'Chess forecasts and track record',
  description: 'Chess model probabilities locked before each game, and how those forecasts are scored. For demonstration only.',
  path: '/predictions/chess',
  indexable: false,
})

export default function ChessPredictionsPage() {
  if (!forecastsPublic()) notFound()
  return <ForecastSportPage sport="chess" />
}
