import { notFound } from 'next/navigation'

import { ForecastSportPage } from '@/components/forecast-sport-page'
import { pageMetadata } from '@/lib/seo'
import { forecastsPublic } from '@/lib/settings'

export const metadata = pageMetadata({
  title: 'Cricket forecasts and track record',
  description: 'Cricket model probabilities locked before each match, and how those forecasts are scored. For demonstration only.',
  path: '/predictions/cricket',
  indexable: false,
})

export default function CricketPredictionsPage() {
  if (!forecastsPublic()) notFound()
  return <ForecastSportPage sport="cricket" />
}
