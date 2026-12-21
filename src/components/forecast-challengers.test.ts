import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { describe, expect, it } from 'vitest'

import { ForecastChallengers } from '@/components/forecast-challengers'
import { BRIER_SCORE_DEFINITION, LOG_LOSS_DEFINITION } from '@/components/score-metric-heading'
import type { ChallengerPublic } from '@/lib/challengers/types'

const BETTING = /\b(odds|bookmakers?|bookies|tips?|tipsters?|wagers?|stakes?|payouts?|bet now|free bets?)\b/i

const report: ChallengerPublic = {
  schema: 'challenger-public/1',
  promotion: 'manual-only',
  promotionNote: 'Promotion is manual only. A locked forecast stays on the model that wrote it.',
  studies: [
    {
      sport: 'cricket',
      championId: 'cricket-0.2.0-draft',
      championVersion: '0.2.0-draft',
      cutoff: '2025-12-31',
      trainFrom: '2002-06-27',
      trainTo: '2025-12-29',
      trainN: 4,
      testFrom: '2026-01-04',
      testTo: '2026-11-24',
      testN: 2,
      features: 'Pre-match rating gap, and home when the training matches support it.',
      homeUsed: true,
      homeNote: 'Home is included.',
      outcomes: 'Two outcomes, a win for either side. Draws are not scored.',
      models: [
        {
          id: 'cricket-0.2.0-draft',
          label: 'Champion 0.2.0-draft',
          role: 'champion',
          overall: { n: 2, logLoss: 0.65, brier: 0.46, accuracy: 0.5 },
          byFormat: [
            { format: 'test', label: 'Test', metrics: { n: 1, logLoss: 0.7, brier: 0.5, accuracy: 0 } },
            { format: 'odi', label: 'ODI', metrics: { n: 1, logLoss: 0.6, brier: 0.42, accuracy: 1 } },
            { format: 't20', label: 'T20I', metrics: { n: 0, logLoss: null, brier: null, accuracy: null } },
          ],
          logLossGainVsChampion: 0,
          skillVsBaseline: 0.06,
          beatsChampionBy001: false,
        },
        {
          id: 'logistic-rating-gap',
          label: 'Logistic regression',
          role: 'challenger',
          overall: { n: 2, logLoss: 0.64, brier: 0.45, accuracy: 0.5 },
          byFormat: [
            { format: 'test', label: 'Test', metrics: { n: 1, logLoss: 0.69, brier: 0.49, accuracy: 0 } },
            { format: 'odi', label: 'ODI', metrics: { n: 1, logLoss: 0.59, brier: 0.41, accuracy: 1 } },
            { format: 't20', label: 'T20I', metrics: { n: 0, logLoss: null, brier: null, accuracy: null } },
          ],
          logLossGainVsChampion: 0.01,
          skillVsBaseline: 0.08,
          beatsChampionBy001: true,
        },
      ],
    },
  ],
  matches: [
    {
      id: 'pred-1',
      sport: 'cricket',
      fixture: 'Namibia vs Ireland, 3rd ODI',
      format: 'odi',
      startsAt: '2026-10-27T00:00:00.000Z',
      championModel: 'cricket-0.2.0-draft',
      trainedBefore: '2026-10-27',
      homeUsed: true,
      sides: [
        { id: 'Namibia', champion: 0.46205, logistic: 0.48 },
        { id: 'Ireland', champion: 0.53795, logistic: 0.52 },
      ],
    },
  ],
}

describe('challenger forecast view', () => {
  const html = renderToStaticMarkup(createElement(ForecastChallengers, { report }))
  const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

  it('shows the champion beside the challenger and keeps probabilities only', () => {
    expect(text).toContain('Champion and challengers')
    expect(text).toContain('Namibia 46.2%')
    expect(text).toContain('Ireland 53.8%')
    expect(text).toContain('Namibia 48.0%')
    expect(text).toContain('Ireland 52.0%')
    expect(text).toContain('Promotion is manual only')
    expect(text).toContain('not replaced')
    expect(text).toContain('0.6500')
    expect(text).toContain(BRIER_SCORE_DEFINITION)
    expect(text).toContain(LOG_LOSS_DEFINITION)
    expect(text).toContain('Test')
    expect(text).toContain('ODI')
    expect(text).toContain('T20I')
    expect(text).not.toMatch(BETTING)
  })
})
