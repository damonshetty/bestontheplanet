import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import path from 'node:path'

import { contextByMatch } from '../lib/backtests/baselines'
import { readBacktestDataset, studyPeople, toStudyResults } from '../lib/backtests/dataset'
import { backtestHistory, type ScoredEvent } from '../lib/predictions/backtest'
import {
  CALIBRATION_PROTOCOL,
  generalisation,
  summariseCalibration,
  walkForwardCalibrate,
  type CalibrationMatch,
  type MethodSummary,
  type WalkForwardCalibration,
} from '../lib/predictions/calibration'
import { aggregateMetrics } from '../lib/predictions/metrics'
import { method030 } from '../lib/predictions/method030'
import { methods } from '../seed/methods'
import { FORECAST_DISCLAIMER } from '../lib/forecasts/public'

/**
 * Post-hoc calibration of the live forecast champions.
 * Reads data/backtests only. Does not open Payload, does not edit the track,
 * and does not promote a model.
 *
 * Cricket is form/forecast 0.2.0-draft. Chess is forecast 0.3.0-draft
 * (expanding White offset and draw curve, published K, half-life and recent weight).
 */

const COMMAND = 'npm run backtest:calibration'
const JSON_PATH = path.resolve('data/backtests/report-calibration.json')
const MARKDOWN_PATH = path.resolve('docs/backtests/calibration-challengers.md')
const WALK = { minMatches: CALIBRATION_PROTOCOL.minMatches, minPerClass: CALIBRATION_PROTOCOL.minPerClass }
const BOOTSTRAP = {
  replicates: CALIBRATION_PROTOCOL.bootstrapReplicates,
  seed: CALIBRATION_PROTOCOL.bootstrapSeed,
}

type FullScore = { counted: number; accuracy: number | null; brier: number | null; logLoss: number | null }

type SportBlock = {
  sport: 'cricket' | 'chess'
  championId: string
  version: string
  role: 'champion'
  classes: number
  outcomeOrder: string
  generalisation: string
  fullWalkForward: FullScore & {
    comparedWith: {
      file: string
      path: string
      counted: number
      accuracy: number
      brier: number
      logLoss: number
      equal: boolean
      note: string
    }
  }
  evaluation: {
    from: string | null
    to: string | null
    skipped: number
    trainingMatchesAtFirstScore: number | null
    refitCount: number
    classCounts: number[]
    methods: MethodSummary[]
  }
  promoted: false
  signOff: 'required and not given'
}

async function main() {
  const dirty = execSync(
    'git status --porcelain -- src/lib/predictions/calibration.ts src/lib/predictions/calibration.test.ts src/scripts/backtest-calibration.ts package.json',
    { encoding: 'utf8' },
  ).trim()
  if (dirty) {
    throw new Error(`Refusing to score uncommitted calibration source:\n${dirty}`)
  }
  const commit = execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim()
  const generatedAt = new Date().toISOString()
  console.error(`calibration: commit ${commit} at ${generatedAt}`)

  const cricket = await runSport('cricket')
  const chess = await runSport('chess')
  const report = {
    schema: 'calibration-challengers/1',
    publication: 'backtest-only',
    promoted: false,
    signOff: 'required and not given',
    generatedAt,
    command: COMMAND,
    commit,
    node: process.version,
    protocol: CALIBRATION_PROTOCOL,
    disclaimer: FORECAST_DISCLAIMER,
    beGambleAware: 'https://www.begambleaware.org/',
    modelCard: {
      pages: ['/methodology/model-cards/cricket-0-2-0-draft', '/methodology/model-cards/chess-0-3-0-draft', '/predictions/model-card'],
      show: [
        'For each live champion, four rows on the same matches after the warm-up: uncalibrated champion, Platt scaling, isotonic regression, temperature scaling.',
        'Each row: n, log loss, Brier, accuracy, ECE, and for a challenger the log-loss gain versus the champion and whether it meets the 0.01 margin.',
        'The protocol: expanding window, strictly earlier dates, warm-up of 200 matches and 20 of each class, refit once per match date, 10 equal-width bins on the favourite probability.',
        'That nothing was promoted. The margin is necessary and a sign-off from Damon is still required.',
        'The command, the commit and the generatedAt stored in this file. The card rounds nothing on these four rows: it prints the JSON numbers.',
        'The existing disclaimer and the BeGambleAware link, which the card pages already carry.',
      ],
    },
    sports: [cricket, chess],
  }
  await writeFile(JSON_PATH, `${JSON.stringify(report, null, 2)}\n`)
  await writeFile(MARKDOWN_PATH, markdown(report))
  console.error(`Wrote ${JSON_PATH}`)
  console.error(`Wrote ${MARKDOWN_PATH}`)
  for (const sport of report.sports) {
    const lines = sport.evaluation.methods.map((method) =>
      [
        method.method,
        `n=${method.n}`,
        `logLoss=${exact(method.logLoss)}`,
        `brier=${exact(method.brier)}`,
        `accuracy=${exact(method.accuracy)}`,
        `ece=${exact(method.ece)}`,
        `gain=${method.logLossGain == null ? 'n/a' : exact(method.logLossGain)}`,
        `margin=${method.meetsMargin == null ? 'n/a' : method.meetsMargin}`,
      ].join(' '),
    )
    console.log([sport.sport, sport.championId, `fullN=${sport.fullWalkForward.counted}`, ...lines].join('\n'))
  }
}

async function runSport(sport: 'cricket' | 'chess'): Promise<SportBlock> {
  console.error(`${sport}: walk-forward`)
  const started = Date.now()
  const loaded = await loadChampion(sport)
  console.error(`${sport}: ${loaded.events.length} champion forecasts in ${((Date.now() - started) / 1000).toFixed(1)}s`)
  const full = scoreFull(loaded.events)
  const compared = compareFull(sport, full)
  if (!compared.equal) {
    console.error(
      `${sport}: this walk-forward is not the same sample as ${compared.file} (${compared.path}). This run n=${full.counted} logLoss=${full.logLoss}. Stored n=${compared.counted} logLoss=${compared.logLoss}. ${compared.note}`,
    )
  } else {
    console.error(`${sport}: full walk-forward matches ${compared.file} ${compared.path}`)
  }
  const classes = loaded.events[0]?.probabilities.length ?? 0
  if (sport === 'cricket' && classes !== 2) throw new Error(`Cricket champion returned ${classes} outcomes.`)
  if (sport === 'chess' && classes !== 3) throw new Error(`Chess champion returned ${classes} outcomes.`)
  const walk = walkForwardCalibrate(loaded.events.map(toMatch), WALK)
  const methodsSummary = summariseCalibration(walk.scored, BOOTSTRAP)
  if (new Set(methodsSummary.map((method) => method.n)).size !== 1) {
    throw new Error(`${sport} methods were not scored on the same matches.`)
  }
  console.error(
    `${sport}: scored ${walk.scored.length} after warm-up ${walk.trainingMatchesAtFirstScore}, refits ${walk.refitCount}`,
  )
  return {
    sport,
    championId: sport === 'cricket' ? 'cricket-0.2.0-draft' : 'chess-0.3.0-draft',
    version: sport === 'cricket' ? '0.2.0-draft' : '0.3.0-draft',
    role: 'champion',
    classes,
    outcomeOrder:
      sport === 'cricket'
        ? 'Outcome 0 is side A, the alphabetically earlier team id in the champion vector. It is not the home side. Outcome 1 is the other team. This champion has no draw.'
        : 'Outcome 0 is side A, the alphabetically earlier player. Outcome 1 is the draw. Outcome 2 is side B. Outcome 0 is not White.',
    generalisation: generalisation(classes),
    fullWalkForward: { ...full, comparedWith: compared },
    evaluation: {
      from: walk.firstScoredDate,
      to: walk.lastScoredDate,
      skipped: walk.skipped,
      trainingMatchesAtFirstScore: walk.trainingMatchesAtFirstScore,
      refitCount: walk.refitCount,
      classCounts: classCounts(walk),
      methods: methodsSummary,
    },
    promoted: false,
    signOff: 'required and not given',
  }
}

function classCounts(walk: WalkForwardCalibration): number[] {
  const counts = new Array<number>(walk.classes).fill(0)
  for (const row of walk.scored) counts[row.actualIndex] += 1
  return counts
}

async function loadChampion(sport: 'cricket' | 'chess'): Promise<{ events: ScoredEvent[] }> {
  const dataset = await readBacktestDataset(path.resolve(`data/backtests/${sport}.json`))
  if (dataset.sport !== sport) throw new Error(`Expected ${sport}, got ${dataset.sport}`)
  const config = sport === 'chess' ? method030(methods.chess, 'chess') : methods.cricket
  const results = toStudyResults(dataset.records)
  const people = studyPeople(dataset.records)
  const report = backtestHistory({
    config,
    people,
    results,
    matchContext: sport === 'chess' ? contextByMatch(dataset.records) : undefined,
  })
  return { events: report.events }
}

function toMatch(event: ScoredEvent): CalibrationMatch {
  return {
    id: event.eventId,
    date: event.date,
    probabilities: event.probabilities,
    actualIndex: event.actualIndex,
  }
}

function scoreFull(events: ScoredEvent[]): FullScore {
  const metrics = aggregateMetrics(events)
  return { counted: metrics.counted, accuracy: metrics.accuracy, brier: metrics.brier, logLoss: metrics.logLoss }
}

function compareFull(sport: 'cricket' | 'chess', full: FullScore): SportBlock['fullWalkForward']['comparedWith'] {
  if (sport === 'cricket') {
    const report = JSON.parse(readFileSync(path.resolve('data/backtests/report.json'), 'utf8')) as Array<{
      sport: string
      engine: { counted: number; accuracy: number; brier: number; logLoss: number }
      sample: { checkedOn: string; records: number; scoreable: number; to: string }
    }>
    const row = report.find((entry) => entry.sport === 'cricket')
    const engine = row?.engine
    if (!engine || !row) throw new Error('report.json has no cricket engine.')
    const dataset = JSON.parse(readFileSync(path.resolve('data/backtests/cricket.json'), 'utf8')) as {
      checkedOn: string
      records: unknown[]
    }
    const equal =
      full.counted === engine.counted &&
      full.accuracy === engine.accuracy &&
      full.brier === engine.brier &&
      full.logLoss === engine.logLoss
    return {
      file: 'data/backtests/report.json',
      path: 'cricket.engine',
      counted: engine.counted,
      accuracy: engine.accuracy,
      brier: engine.brier,
      logLoss: engine.logLoss,
      equal,
      note: equal
        ? 'The current cricket file reproduces that walk-forward.'
        : `report.json was checked on ${row.sample.checkedOn} and scored ${row.sample.scoreable} matches through ${row.sample.to} (${row.sample.records} records). data/backtests/cricket.json was checked on ${dataset.checkedOn} and now holds ${dataset.records.length} records. This run scores the current file. The October match list is not reconstructed.`,
    }
  }
  const report = JSON.parse(readFileSync(path.resolve('data/backtests/report-0.3.1-chess-dates-2026-12-01.json'), 'utf8')) as {
    allGames: { engine: { counted: number; accuracy: number; brier: number; logLoss: number } }
  }
  const engine = report.allGames.engine
  const equal =
    full.counted === engine.counted &&
    full.accuracy === engine.accuracy &&
    full.brier === engine.brier &&
    full.logLoss === engine.logLoss
  return {
    file: 'data/backtests/report-0.3.1-chess-dates-2026-12-01.json',
    path: 'allGames.engine',
    counted: engine.counted,
    accuracy: engine.accuracy,
    brier: engine.brier,
    logLoss: engine.logLoss,
    equal,
    note: equal
      ? 'The current chess file reproduces the 1 Dec 2026 walk-forward of champion 0.3.0-draft.'
      : 'The current walk-forward does not match the 1 Dec 2026 chess file. The calibration scores are from this run.',
  }
}

function markdown(report: {
  generatedAt: string
  command: string
  commit: string
  node: string
  disclaimer: string
  beGambleAware: string
  protocol: typeof CALIBRATION_PROTOCOL
  modelCard: { pages: string[]; show: string[] }
  sports: SportBlock[]
}): string {
  const lines: string[] = []
  lines.push('# Calibration challengers')
  lines.push('')
  lines.push(`${report.disclaimer} BeGambleAware: ${report.beGambleAware}`)
  lines.push('')
  lines.push('Probabilities only. This note does not offer a selection, a price, or a link to a gambling company.')
  lines.push('')
  lines.push(`Generated ${report.generatedAt} by \`${report.command}\` at commit \`${report.commit}\` on Node ${report.node}.`)
  lines.push('Every figure below is the unrounded JSON number. The file is `data/backtests/report-calibration.json`.')
  lines.push('Nothing in this run was promoted. A promotion needs the 0.01 log-loss margin and a sign-off from Damon. The sign-off was not given.')
  lines.push('')
  lines.push('## Protocol')
  lines.push('')
  lines.push(`- Window: ${report.protocol.window}.`)
  lines.push(`- Information set: ${report.protocol.informationSet}`)
  lines.push(`- Warm-up: at least ${report.protocol.minMatches} earlier scored matches, and at least ${report.protocol.minPerClass} of each outcome class.`)
  lines.push(`- Refit: ${report.protocol.refit}`)
  lines.push(`- Platt: logistic regression on the logit, Newton from the identity map, parameters kept inside ±${report.protocol.plattBound}. Logit inputs are clipped to [${report.protocol.logitClip}, ${1 - report.protocol.logitClip}].`)
  lines.push(`- Isotonic: pool-adjacent-violators, linear interpolation, clipped outside the training knots.`)
  lines.push(`- Temperature: one positive temperature on the log-probabilities, kept in [${report.protocol.temperatureMin}, ${report.protocol.temperatureMax}].`)
  lines.push(`- Applied probabilities are clipped to [${report.protocol.probabilityFloor}, ${1 - report.protocol.probabilityFloor}] before a complement or a renormalisation, matching the log-loss floor.`)
  lines.push(`- ECE: ${report.protocol.eceOn}`)
  lines.push(`- Bootstrap: ${report.protocol.bootstrapReplicates} paired resamples, seed ${report.protocol.bootstrapSeed}. ${report.protocol.bootstrapInterval}. The margin uses the point estimate, not the interval.`)
  lines.push(`- Margin: log loss lower by at least ${report.protocol.margin} on at least ${report.protocol.minimumCount} matches, using promotionAllowed in src/lib/predictions/tune.ts. A gain within ${report.protocol.improvementEpsilon} is not an improvement.`)
  lines.push('')
  for (const sport of report.sports) {
    lines.push(`## ${sport.sport}`)
    lines.push('')
    lines.push(`Champion \`${sport.championId}\`, version ${sport.version}, ${sport.classes} outcomes. ${sport.outcomeOrder}`)
    lines.push('')
    lines.push(sport.generalisation)
    lines.push('')
    lines.push(
      `Full walk-forward, before the warm-up is dropped: n=${exact(sport.fullWalkForward.counted)}, log loss ${exact(sport.fullWalkForward.logLoss)}, Brier ${exact(sport.fullWalkForward.brier)}, accuracy ${exact(sport.fullWalkForward.accuracy)}.`,
    )
    lines.push(
      `Comparison with \`${sport.fullWalkForward.comparedWith.file}\` at \`${sport.fullWalkForward.comparedWith.path}\`: equal ${sport.fullWalkForward.comparedWith.equal}. Stored n=${exact(sport.fullWalkForward.comparedWith.counted)}, log loss ${exact(sport.fullWalkForward.comparedWith.logLoss)}, Brier ${exact(sport.fullWalkForward.comparedWith.brier)}, accuracy ${exact(sport.fullWalkForward.comparedWith.accuracy)}. ${sport.fullWalkForward.comparedWith.note}`,
    )
    lines.push('')
    lines.push(
      `Shared evaluation: ${sport.evaluation.from} to ${sport.evaluation.to}. Warm-up left out ${sport.evaluation.skipped} matches. The first scored match had ${sport.evaluation.trainingMatchesAtFirstScore} earlier matches. Refits: ${sport.evaluation.refitCount}. Class counts in the evaluation: ${sport.evaluation.classCounts.map(exact).join(', ')}.`,
    )
    lines.push('')
    lines.push('| Method | n | Log loss | Brier | Accuracy | ECE | Log-loss gain | Meets 0.01 |')
    lines.push('| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |')
    for (const method of sport.evaluation.methods) {
      lines.push(
        `| ${method.method} | ${exact(method.n)} | ${exact(method.logLoss)} | ${exact(method.brier)} | ${exact(method.accuracy)} | ${exact(method.ece)} | ${method.logLossGain == null ? '' : exact(method.logLossGain)} | ${method.meetsMargin == null ? '' : method.meetsMargin} |`,
      )
    }
    lines.push('')
    lines.push('Paired bootstrap of the log-loss gain (champion minus challenger). A positive gain means the challenger had the lower loss.')
    lines.push('')
    lines.push('| Method | Gain | 2.5% | 97.5% | Replicates | Seed |')
    lines.push('| --- | ---: | ---: | ---: | ---: | ---: |')
    for (const method of sport.evaluation.methods) {
      if (!method.bootstrap) continue
      lines.push(
        `| ${method.method} | ${exact(method.bootstrap.gain)} | ${exact(method.bootstrap.low)} | ${exact(method.bootstrap.high)} | ${exact(method.bootstrap.replicates)} | ${exact(method.bootstrap.seed)} |`,
      )
    }
    lines.push('')
    lines.push('Reliability bins are 10 equal-width bins of the favourite probability. Empty bins are omitted here and are stored as count 0 in the JSON.')
    lines.push('')
    for (const method of sport.evaluation.methods) {
      lines.push(`### ${sport.sport} ${method.method}`)
      lines.push('')
      lines.push('| Bin | Count | Mean predicted | Observed |')
      lines.push('| --- | ---: | ---: | ---: |')
      for (const bucket of method.reliability) {
        if (bucket.count === 0) continue
        lines.push(`| ${bucket.label} | ${exact(bucket.count)} | ${exact(bucket.meanPredicted)} | ${exact(bucket.observed)} |`)
      }
      lines.push('')
    }
    const challengers = sport.evaluation.methods.filter((method) => method.method !== 'champion')
    const met = challengers.filter((method) => method.meetsMargin)
    if (met.length === 0) {
      lines.push('No challenger meets the 0.01 margin. The champion stays.')
    } else {
      lines.push(`${met.map((method) => method.method).join(', ')} meet the 0.01 margin on the point estimate. They were not promoted.`)
    }
    lines.push('')
  }
  lines.push('## What the model card should show')
  lines.push('')
  lines.push(`Pages: ${report.modelCard.pages.map((page) => `\`${page}\``).join(', ')}.`)
  lines.push('')
  for (const item of report.modelCard.show) lines.push(`- ${item}`)
  lines.push('')
  lines.push('## Reproduce')
  lines.push('')
  lines.push('```bash')
  lines.push(report.command)
  lines.push('```')
  lines.push('')
  lines.push(
    'The `commit` field is HEAD when the command ran. A later commit that only adds this report changes that field and leaves the scores unchanged. Re-running on a dirty `calibration.ts` or `backtest-calibration.ts` is refused.',
  )
  lines.push('')
  return `${lines.join('\n')}\n`
}

function exact(value: number | null): string {
  if (value == null) return 'null'
  return JSON.stringify(value)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack ?? error.message : error)
  process.exit(1)
})
