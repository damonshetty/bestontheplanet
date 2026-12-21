import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { describe, expect, it } from 'vitest'

import {
  BRIER_SCORE_DEFINITION,
  LOG_LOSS_DEFINITION,
  ScoreMetricHeading,
} from '@/components/score-metric-heading'

describe('score metric headings', () => {
  it('renders the plain-English Brier and log loss definitions under the labels', () => {
    const brier = renderToStaticMarkup(createElement(ScoreMetricHeading, { metric: 'brier', label: 'Brier' }))
    const logLoss = renderToStaticMarkup(
      createElement(ScoreMetricHeading, { metric: 'logLoss', label: 'Log loss', note: '50/50 scores 0.693' }),
    )

    expect(BRIER_SCORE_DEFINITION).toBe(
      'Average closeness of the predicted probabilities to what actually happened (lower is better; 0 is perfect).',
    )
    expect(LOG_LOSS_DEFINITION).toBe(
      'Probability error that punishes confident wrong calls much more heavily (lower is better).',
    )
    expect(brier).toContain('Brier')
    expect(brier).toContain(BRIER_SCORE_DEFINITION)
    expect(brier).toContain('score-metric-def')
    expect(logLoss).toContain('Log loss')
    expect(logLoss).toContain(LOG_LOSS_DEFINITION)
    expect(logLoss).toContain('50/50 scores 0.693')
  })
})
