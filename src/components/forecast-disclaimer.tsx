import Link from 'next/link'

import { BEGAMBLEAWARE_URL, FORECAST_DISCLAIMER } from '@/lib/forecasts/public'

/** The line every forecast page carries. */
export function ForecastDisclaimer() {
  return (
    <p className="forecast-disclaimer" role="note">
      <strong>{FORECAST_DISCLAIMER}</strong>{' '}
      <a href={BEGAMBLEAWARE_URL} rel="nofollow noopener noreferrer" target="_blank">
        BeGambleAware
      </a>
      . These are model probabilities only.
    </p>
  )
}

const LINKS = [
  ['/predictions', 'Forecasts and track record'],
  ['/predictions/cricket', 'Cricket forecasts'],
  ['/predictions/chess', 'Chess forecasts'],
  ['/predictions/model-card', 'Model card'],
  ['/methodology/backtests', 'Backtests: the technical write-up'],
  ['/methodology/calibration', 'Calibration and drift'],
  ['/methodology/forecasting', 'How forecasts are made'],
  ['/try-it-live', 'Try it live'],
] as const

/** Cross-links between the forecast pages. The current page is shown as text. */
export function ForecastLinks({ current }: { current?: string }) {
  return (
    <nav className="forecast-links" aria-label="Forecast pages">
      <ul>
        {LINKS.map(([href, label]) => (
          <li key={href}>{href === current ? <span aria-current="page">{label}</span> : <Link href={href}>{label}</Link>}</li>
        ))}
      </ul>
    </nav>
  )
}
