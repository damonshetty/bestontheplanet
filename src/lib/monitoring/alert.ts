import { writeFileSync } from 'node:fs'
import path from 'node:path'

import { CALIBRATION_FILE } from './paths'
import { buildCalibrationReport, type CalibrationReport, type DriftFeature, type ResolvedModel } from './report'

export const ISSUE_TITLE = 'Calibration drift monitor'

export type OpenIssue = {
  number: number
  title: string
  body: string
}

export type IssuePlan =
  | { action: 'skip'; reason: string }
  | { action: 'unchanged'; number: number; title: string; body: string }
  | { action: 'update'; number: number; title: string; body: string }
  | { action: 'create'; title: string; body: string }

type PublishedReport = CalibrationReport & {
  issue: { title: string; body: string }
}

function fmt(value: number | null, digits = 6): string {
  return value == null || !Number.isFinite(value) ? 'n/a' : value.toFixed(digits)
}

function modelSection(model: ResolvedModel): string[] {
  const lines = [
    `### ${model.sport} ${model.modelVersion}`,
    '',
    `- Forecasts: ${model.counted}`,
    `- Dates: ${model.from ?? 'n/a'} to ${model.to ?? 'n/a'}`,
    `- Scored on: ${model.evaluatedFrom ?? 'n/a'} to ${model.evaluatedTo ?? 'n/a'}`,
    `- Brier: ${fmt(model.brier)}`,
    `- Log loss: ${fmt(model.logLoss)}`,
    `- Favourite happened: ${fmt(model.accuracy)}`,
  ]
  if (model.baseline) {
    lines.push(
      `- Walk-forward baseline Brier ${fmt(model.baseline.brier)} and log loss ${fmt(model.baseline.logLoss)} on ${model.baseline.counted} matches, ${model.baseline.from} to ${model.baseline.to}, checked ${model.baseline.checkedOn} (${model.baseline.source}).`,
    )
  }
  lines.push(`- ${model.brierAlertReason}`)
  for (const window of model.rolling) {
    lines.push(
      `- Last ${window.window}: ${window.counted} forecasts, complete ${window.complete ? 'yes' : 'no'}, Brier ${fmt(window.brier)}, log loss ${fmt(window.logLoss)}.`,
    )
  }
  lines.push('', 'Calibration bins (favourite probability):', '', '| Bin | Count | Mean predicted | Observed |', '| --- | ---: | ---: | ---: |')
  for (const bin of model.calibration) {
    lines.push(`| ${bin.label} | ${bin.count} | ${fmt(bin.meanPredicted)} | ${fmt(bin.observed)} |`)
  }
  lines.push('')
  for (const sentence of model.sentences) lines.push(sentence)
  return lines
}

function featureSection(feature: DriftFeature): string[] {
  const lines = [
    `### ${feature.name}`,
    '',
    feature.detail,
    '',
    `- Source: ${feature.source}`,
    `- ${feature.band === 'insufficient-data' ? `Reading: insufficient data (${feature.recent.count.toLocaleString('en-GB')} recent rows; ${feature.minimumRecent.toLocaleString('en-GB')} required)` : `PSI: ${fmt(feature.psi)}`}`,
    `- Band: ${feature.band === 'insufficient-data' ? 'insufficient data' : feature.band}`,
    `- Alert: ${feature.alert ? 'yes' : 'no'}`,
    `- ${feature.reason}`,
    '',
    '| Bin | Reference | Recent |',
    '| --- | ---: | ---: |',
  ]
  for (const bin of feature.bins) lines.push(`| ${bin.label} | ${bin.reference} | ${bin.recent} |`)
  return lines
}

/** Markdown for the one drift issue. The test locks this text. */
export function buildIssueBody(report: CalibrationReport): string {
  const lines = [
    report.disclaimer,
    report.disclaimerUrl,
    '',
    'Probabilities only. This is the calibration and drift monitor. It is not a recommendation.',
    '',
    `Page: /methodology/calibration`,
    `Produced by \`${report.producedBy}\`.`,
    '',
    '## Resolved forecasts',
    '',
    `Source: ${report.resolved.source}. Resolved forecasts: ${report.resolved.counted}. Chess resolved: ${report.resolved.chessResolved}.`,
    '',
  ]
  if (report.resolved.models.length === 0) {
    lines.push('No locked forecast has a result yet.')
  }
  for (const model of report.resolved.models) lines.push(...modelSection(model), '')
  lines.push(
    '## Backtest calibration',
    '',
    `${report.backtest.label}. Source: ${report.backtest.source}. ${report.backtest.sport} ${report.backtest.methodology}, checked ${report.backtest.checkedOn}, ${report.backtest.from} to ${report.backtest.to}, ${report.backtest.counted} matches.`,
    '',
    `- Brier: ${fmt(report.backtest.brier)}`,
    `- Log loss: ${fmt(report.backtest.logLoss)}`,
    `- Favourite happened: ${fmt(report.backtest.accuracy)}`,
    '',
    '| Bin | Count | Mean predicted | Observed |',
    '| --- | ---: | ---: | ---: |',
  )
  for (const bin of report.backtest.calibration) {
    lines.push(`| ${bin.label} | ${bin.count} | ${fmt(bin.meanPredicted)} | ${fmt(bin.observed)} |`)
  }
  lines.push('')
  for (const sentence of report.backtest.sentences) lines.push(sentence)
  lines.push(
    '',
    '## Input drift',
    '',
    report.thresholds.note,
    '',
    '| Feature | PSI | Band | Reference | Recent | Alert |',
    '| --- | ---: | --- | ---: | ---: | --- |',
  )
  for (const feature of report.drift.features) {
    const psiCell = feature.band === 'insufficient-data' ? 'insufficient data' : fmt(feature.psi)
    const bandCell = feature.band === 'insufficient-data' ? 'insufficient data' : feature.band
    lines.push(
      `| ${feature.name} | ${psiCell} | ${bandCell} | ${feature.reference.count} | ${feature.recent.count} | ${feature.alert ? 'yes' : 'no'} |`,
    )
  }
  lines.push('')
  for (const feature of report.drift.features) lines.push(...featureSection(feature), '')
  lines.push('## Decision', '')
  if (report.alert) {
    lines.push('A threshold is crossed. One open issue with this title is created or updated. A second issue is not opened.')
    for (const reason of report.reasons) lines.push(`- ${reason}`)
  } else {
    lines.push('No threshold is crossed. No issue is opened.')
  }
  lines.push('')
  return lines.join('\n')
}

export function publishCalibration(root = process.cwd()): PublishedReport {
  const report = buildCalibrationReport(root)
  return { ...report, issue: { title: ISSUE_TITLE, body: buildIssueBody(report) } }
}

export function calibrationDocument(root = process.cwd()): string {
  return `${JSON.stringify(publishCalibration(root), null, 2)}\n`
}

export function writeCalibrationFile(root = process.cwd()): PublishedReport {
  const report = publishCalibration(root)
  writeFileSync(path.join(root, CALIBRATION_FILE), `${JSON.stringify(report, null, 2)}\n`)
  return report
}

/**
 * One open drift issue at a time.
 * A quiet report does not open, edit or close anything.
 * An alerting report updates the oldest open issue with this title, or opens one.
 * An open issue whose body already matches is left alone.
 */
export function planIssue(input: { alert: boolean; title: string; body: string; open: OpenIssue[] }): IssuePlan {
  if (!input.alert) return { action: 'skip', reason: 'No threshold is crossed.' }
  const matches = input.open
    .filter((issue) => issue.title === input.title)
    .sort((left, right) => left.number - right.number)
  const current = matches[0]
  if (!current) return { action: 'create', title: input.title, body: input.body }
  if (current.body === input.body) return { action: 'unchanged', number: current.number, title: input.title, body: input.body }
  return { action: 'update', number: current.number, title: input.title, body: input.body }
}
