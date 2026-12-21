import { describe, expect, it } from 'vitest'

import { BEGAMBLEAWARE_URL, FORECAST_DISCLAIMER } from '../forecasts/public'
import { ISSUE_TITLE, buildIssueBody, planIssue } from './alert'
import type { CalibrationReport } from './report'

function bin(label: string, lower: number, upper: number, count: number, mean: number | null, observed: number | null) {
  return { label, lower, upper, count, meanPredicted: mean, observed }
}

const report: CalibrationReport = {
  schema: 'calibration-monitor/1',
  producedBy: 'npm run monitor:calibration',
  disclaimer: FORECAST_DISCLAIMER,
  disclaimerUrl: BEGAMBLEAWARE_URL,
  probabilitiesOnly: true,
  thresholds: {
    psiStableBelow: 0.1,
    psiAlertAt: 0.25,
    psiShareFloor: 0.0001,
    psiMinimumEachWindow: 30,
    psiRecentMinimum: { cricket: 30, chess: 200 },
    numericBins: 10,
    recentDays: 90,
    rollingWindows: [30, 90],
    brierMargin: 0.05,
    note: 'PSI below 0.10 is no significant shift.',
  },
  sources: [{ path: 'data/live/track.json', role: 'Locked forecasts' }],
  resolved: {
    source: 'data/live/track.json',
    counted: 2,
    chessResolved: 0,
    models: [
      {
        sport: 'cricket',
        modelId: 'cricket-0.2.0-draft',
        modelVersion: '0.2.0-draft',
        counted: 2,
        from: '2026-10-27',
        to: '2026-10-28',
        evaluatedFrom: '2026-12-01',
        evaluatedTo: '2026-12-01',
        brier: 0.125,
        logLoss: 0.287682,
        accuracy: 1,
        rolling: [
          { window: 30, counted: 2, complete: false, brier: 0.125, logLoss: 0.287682 },
          { window: 90, counted: 2, complete: false, brier: 0.125, logLoss: 0.287682 },
        ],
        baseline: {
          source: 'data/backtests/report.json',
          methodology: '0.2.0-draft',
          checkedOn: '2026-10-25',
          from: '2023-10-01',
          to: '2026-10-14',
          counted: 4,
          brier: 0.5,
          logLoss: 0.693147,
        },
        brierAlert: false,
        brierAlertReason: '2 resolved forecasts are short of 30, so the rolling Brier alert stays off.',
        calibration: [bin('0.7–0.8', 0.7, 0.8, 2, 0.75, 1)],
        sentences: ['We said 75.0% on average where the favourite was given 70% to 80% (2 resolved forecasts). It happened 100.0% of the time.'],
      },
    ],
  },
  backtest: {
    label: 'Backtest, not the locked forecasts',
    source: 'data/backtests/report.json',
    sport: 'cricket',
    methodology: '0.2.0-draft',
    checkedOn: '2026-10-25',
    from: '2023-10-01',
    to: '2026-10-14',
    counted: 4,
    brier: 0.5,
    logLoss: 0.693147,
    accuracy: 0.5,
    note: 'Walk-forward.',
    calibration: [bin('0.7–0.8', 0.7, 0.8, 4, 0.724, 0.817)],
    sentences: ['We said 72.4% on average where the favourite was given 70% to 80% (4 backtest matches). It happened 81.7% of the time.'],
  },
  drift: {
    features: [
      {
        name: 'Cricket match format',
        sport: 'cricket',
        minimumRecent: 30,
        detail: 'Test, ODI or T20.',
        source: 'data/backtests/cricket.json',
        kind: 'categorical',
        reference: { role: 'training window', from: '2023-10-01', to: '2026-01-25', count: 100 },
        recent: { role: 'last 90 days', from: '2026-09-03', to: '2026-12-01', count: 40 },
        psi: 0.3,
        band: 'shift',
        alert: true,
        reason: 'Cricket match format PSI is 0.300, at or above 0.25. Large shift.',
        bins: [
          { label: 'ODI', reference: 20, recent: 30 },
          { label: 'T20', reference: 80, recent: 10 },
        ],
      },
    ],
  },
  alert: true,
  reasons: ['Cricket match format PSI is 0.300, at or above 0.25. Large shift.'],
}

describe('drift issue body', () => {
  const body = buildIssueBody(report)

  it('names the figures, the bins and the disclaimer', () => {
    expect(body.startsWith(FORECAST_DISCLAIMER)).toBe(true)
    expect(body).toContain(BEGAMBLEAWARE_URL)
    expect(body).toContain('Probabilities only')
    expect(body).toContain('Brier: 0.125000')
    expect(body).toContain('Log loss: 0.287682')
    expect(body).toContain('| 0.7–0.8 | 2 | 0.750000 | 1.000000 |')
    expect(body).toContain('We said 75.0%')
    expect(body).toContain('We said 72.4%')
    expect(body).toContain('| Cricket match format | 0.300000 | shift | 100 | 40 | yes |')
    expect(body).toContain('| ODI | 20 | 30 |')
    expect(body).toContain('| T20 | 80 | 10 |')
    expect(body).toContain('Backtest, not the locked forecasts')
    expect(body).toContain('One open issue with this title')
  })

  it('does not use betting language outside the disclaimer line', () => {
    const stripped = body.replace(FORECAST_DISCLAIMER, '')
    expect(stripped).not.toMatch(/\b(odds|bookmakers?|bookies|tips?|tipsters?|wagers?|stakes?)\b/i)
  })
})

describe('one open drift issue', () => {
  const title = ISSUE_TITLE
  const body = 'fresh body'

  it('skips a quiet report', () => {
    expect(planIssue({ alert: false, title, body, open: [] })).toEqual({ action: 'skip', reason: 'No threshold is crossed.' })
    expect(planIssue({ alert: false, title, body, open: [{ number: 4, title, body: 'old' }] }).action).toBe('skip')
  })

  it('creates when none is open and updates the oldest match', () => {
    expect(planIssue({ alert: true, title, body, open: [] })).toEqual({ action: 'create', title, body })
    expect(
      planIssue({
        alert: true,
        title,
        body,
        open: [
          { number: 9, title, body: 'stale' },
          { number: 3, title, body: 'older' },
          { number: 1, title: 'Something else', body: 'no' },
        ],
      }),
    ).toEqual({ action: 'update', number: 3, title, body })
  })

  it('leaves an open issue alone when the body already matches', () => {
    expect(planIssue({ alert: true, title, body, open: [{ number: 8, title, body }] })).toEqual({
      action: 'unchanged',
      number: 8,
      title,
      body,
    })
  })
})
