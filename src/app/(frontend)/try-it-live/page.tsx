import { readFile } from 'node:fs/promises'
import path from 'node:path'

import { pageMetadata } from '@/lib/seo'

import { TryForecastsLive } from '@/components/try-forecasts-live'

export const metadata = pageMetadata({
  title: 'Try the forecast demo',
  description: 'Demonstration model probabilities for chess and cricket. Not betting advice.',
  path: '/try-it-live',
  indexable: false,
})

type BakedForecast = {
  matchId?: string
  sport?: string
  status?: string
  outcomes?: { id?: string; probability?: number }[]
  disclaimer?: string
}

type BakedFile = {
  disclaimer?: string
  disclaimerUrl?: string
  upcoming?: BakedForecast[]
  calibration?: { sport?: string; counted?: number; brier?: number; logLoss?: number }[]
}

async function baked(): Promise<BakedFile | null> {
  if (process.env.BOTP_TRY_FORECASTS !== 'on') return null
  const file = path.join(process.cwd(), 'services', 'forecast', 'snapshot', 'public.json')
  const parsed = JSON.parse(await readFile(file, 'utf8')) as BakedFile
  return {
    disclaimer: parsed.disclaimer,
    disclaimerUrl: parsed.disclaimerUrl,
    upcoming: (parsed.upcoming ?? []).map((row) => ({
      matchId: row.matchId,
      sport: row.sport,
      status: row.status,
      outcomes: row.outcomes,
      disclaimer: row.disclaimer,
    })),
    calibration: parsed.calibration,
  }
}

export default async function TryItLivePage() {
  const on = process.env.BOTP_TRY_FORECASTS === 'on'
  const snapshot = await baked()
  return (
    <article>
      <p className="kicker">Forecast · demonstration</p>
      <h1 className="page-title">Try it live</h1>
      <div className="prose">
        <p>
          For demonstration only, not betting advice. 18+ if you gamble.{' '}
          <a href="https://www.begambleaware.org/" rel="nofollow noopener" target="_blank">
            BeGambleAware
          </a>
        </p>
        <p>These figures are model probabilities. Prices and tips are not published.</p>
        {on && snapshot ? (
          <>
            <p>The rows below are baked from the public snapshot when the site is built.</p>
            <ul>
              {(snapshot.upcoming ?? []).map((row) => (
                <li key={row.matchId}>
                  {row.sport} {row.matchId}:{' '}
                  {(row.outcomes ?? [])
                    .map((outcome) => `${outcome.id} ${outcome.probability?.toFixed(3) ?? ''}`)
                    .join(', ')}
                </li>
              ))}
            </ul>
            <p>Scored calibration from the same snapshot sits with the upcoming rows.</p>
            <ul>
              {(snapshot.calibration ?? []).map((row) => (
                <li key={row.sport}>
                  {row.sport}: {row.counted} scored, Brier {row.brier?.toFixed(3)}, log loss {row.logLoss?.toFixed(3)}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p>The live forecast demo is switched off. Set BOTP_TRY_FORECASTS=on at build time to bake the snapshot into this page.</p>
        )}
      </div>
      {on ? <TryForecastsLive endpoint={process.env.NEXT_PUBLIC_FORECAST_API ?? ''} /> : null}
    </article>
  )
}
