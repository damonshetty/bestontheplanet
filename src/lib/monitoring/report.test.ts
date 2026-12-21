import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { logLoss, multiclassBrier } from '../predictions/metrics'
import { calibrationDocument, publishCalibration } from './alert'
import { populationStability, categoricalBinCounts } from './metrics'
import { CALIBRATION_FILE } from './paths'

describe('committed calibration monitor', () => {
  it('matches what the repo files produce', () => {
    expect(readFileSync(CALIBRATION_FILE, 'utf8')).toBe(calibrationDocument())
  })

  it('recomputes Brier and log loss from the locked probabilities', () => {
    const track = JSON.parse(readFileSync('data/live/track.json', 'utf8')) as {
      predictions: { id: string; probabilities: { id: string; probability: number }[] }[]
      evaluations: { predictionId: string; actualId: string; sport: string }[]
    }
    const predictions = new Map(track.predictions.map((prediction) => [prediction.id, prediction]))
    const scoreSport = (sport: string) => {
      let brier = 0
      let loss = 0
      const rows = track.evaluations.filter((evaluation) => evaluation.sport === sport)
      for (const evaluation of rows) {
        const prediction = predictions.get(evaluation.predictionId)
        if (!prediction) throw new Error(evaluation.predictionId)
        const probabilities = prediction.probabilities.map((outcome) => outcome.probability)
        const actualIndex = prediction.probabilities.findIndex((outcome) => outcome.id === evaluation.actualId)
        brier += multiclassBrier(probabilities, actualIndex)
        loss += logLoss(probabilities, actualIndex)
      }
      return { counted: rows.length, brier: brier / rows.length, logLoss: loss / rows.length }
    }
    const counted = track.evaluations.length
    const cricket = scoreSport('cricket')
    const chess = scoreSport('chess')
    const report = publishCalibration()
    expect(report.resolved.counted).toBe(counted)
    expect(report.resolved.chessResolved).toBe(chess.counted)
    expect(report.resolved.models[0]?.sport).toBe('cricket')
    expect(report.resolved.models[0]?.brier).toBeCloseTo(cricket.brier, 12)
    expect(report.resolved.models[0]?.logLoss).toBeCloseTo(cricket.logLoss, 12)
    expect(report.resolved.models[0]?.rolling.every((window) => window.complete)).toBe(false)
    expect(report.resolved.models[0]?.brierAlert).toBe(false)
    const chessModel = report.resolved.models.find((model) => model.sport === 'chess')
    expect(chessModel?.counted).toBe(chess.counted)
    expect(chessModel?.brier).toBeCloseTo(chess.brier, 12)
    expect(chessModel?.logLoss).toBeCloseTo(chess.logLoss, 12)
  })

  it('computes cricket format PSI from the match file and the published training window', () => {
    const report = publishCalibration()
    const sports = JSON.parse(readFileSync('data/backtests/report.json', 'utf8')) as {
      sport: string
      methodology: string
      retune: { trainFrom: string; trainTo: string }
    }[]
    const cricket = sports.find((row) => row.sport === 'cricket' && row.methodology === '0.2.0-draft')
    const file = JSON.parse(readFileSync('data/backtests/cricket.json', 'utf8')) as {
      window: { to: string }
      records: { eventDate: string; scoreable: boolean; outcome: string | null; cricketFormat?: string }[]
    }
    const rows = file.records.filter((row) => row.scoreable && row.outcome)
    const recentFrom = report.drift.features[0]?.recent.from
    const reference = rows.filter((row) => row.eventDate >= cricket!.retune.trainFrom && row.eventDate <= cricket!.retune.trainTo)
    const recent = rows.filter((row) => row.eventDate >= recentFrom! && row.eventDate <= file.window.to)
    const bins = categoricalBinCounts(
      reference.map((row) => row.cricketFormat ?? 'unknown'),
      recent.map((row) => row.cricketFormat ?? 'unknown'),
    )
    const feature = report.drift.features.find((row) => row.name === 'Cricket match format')
    expect(feature?.psi).toBeCloseTo(populationStability(bins.reference, bins.recent) ?? NaN, 12)
    expect(feature?.reference.count).toBe(reference.length)
    expect(feature?.recent.count).toBe(recent.length)
    const backtestSeventy = report.backtest.calibration.find((bin) => bin.lower === 0.7)
    expect(backtestSeventy?.count).toBeGreaterThan(0)
    expect(report.backtest.label).toBe('Backtest, not the locked forecasts')
    expect(report.issue.body).toContain('Backtest, not the locked forecasts')
    expect(report.issue.title).toBe('Calibration drift monitor')
  })

  it('does not alert on chess when the recent window is under 200 rows', () => {
    const report = publishCalibration()
    expect(report.thresholds.psiRecentMinimum).toEqual({ cricket: 30, chess: 200 })
    const chess = report.drift.features.filter((feature) => feature.sport === 'chess')
    expect(chess.length).toBe(3)
    for (const feature of chess) {
      expect(feature.minimumRecent).toBe(200)
      expect(feature.recent.count).toBeLessThan(200)
      expect(feature.band).toBe('insufficient-data')
      expect(feature.alert).toBe(false)
      expect(feature.reason).toContain('insufficient data')
      expect(feature.reason).toContain(`${feature.recent.count.toLocaleString('en-GB')} rows`)
    }
    const format = report.drift.features.find((feature) => feature.name === 'Cricket match format')
    expect(format?.minimumRecent).toBe(30)
    expect(format?.recent.count).toBeGreaterThanOrEqual(30)
    // Cricket format PSI is at or above 0.25 on the current match file, so the
    // monitor records a large shift. Chess stays quiet below 200 recent rows.
    expect(format?.band).toBe('shift')
    expect(format?.alert).toBe(true)
    expect(report.alert).toBe(true)
    expect(report.issue.body).toContain('insufficient data')
    expect(report.issue.body).toContain('A threshold is crossed')
    expect(report.issue.body).not.toContain('No threshold is crossed')
  })
})
