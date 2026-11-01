import path from 'node:path'

import { readBacktestDataset, studyPeople, toStudyResults } from '../lib/backtests/dataset'
import { applyChessPromotion } from '../lib/live/cycle'
import { appendRunLog, readTrack, writeTrack } from '../lib/live/store'
import { backtestHistory } from '../lib/predictions/backtest'
import { method030 } from '../lib/predictions/method030'
import {
  DEFAULT_TUNE_GRID,
  currentCandidate,
  nextVersionLabel,
  promotionAllowed,
  retuneParameters,
  withCandidate,
} from '../lib/predictions/tune'

/**
 * Promote chess to 0.3.0-draft on the private track when held-out log loss
 * improves by at least 0.01. Cricket is not retuned. Prediction rows are not edited.
 * Does not open Payload and does not publish the site.
 */
const TRACK = path.resolve('data/live/track.json')
const LOG = path.resolve('data/live/runs.jsonl')
const CHESS = path.resolve('data/backtests/chess.json')

async function main() {
  const now = new Date().toISOString()
  const track = await readTrack(TRACK, now)
  const predictions = structuredClone(track.predictions)
  const chessChampion = track.models.find((model) => model.sport === 'chess' && model.role === 'champion')
  const cricketChampion = track.models.find((model) => model.sport === 'cricket' && model.role === 'champion')
  if (!chessChampion) throw new Error('Chess has no champion.')
  if (chessChampion.parameters.forecast?.chessContext) throw new Error('Chess is already on a 0.3.0 context.')
  const dataset = await readBacktestDataset(CHESS)
  const people = studyPeople(dataset.records)
  const results = toStudyResults(dataset.records)
  const published = currentCandidate(chessChampion.parameters)
  const onePoint = {
    kFactor: [published.kFactor],
    decayHalfLifeMonths: [published.decayHalfLifeMonths],
    recentWeightFactor: [published.recentWeightFactor],
  }
  const onProgress = (message: string) => console.error(message)
  onProgress('chess held-out: 0.2.0-draft')
  const baseline = retuneParameters({
    config: chessChampion.parameters,
    people,
    results,
    grid: onePoint,
    onProgress: ({ index, total }) => onProgress(`0.2.0 retune ${index + 1}/${total}`),
  })
  const challengerConfig = method030(chessChampion.parameters, 'chess')
  onProgress('chess held-out: 0.3.0-draft narrow grid')
  const challenger = retuneParameters({
    config: challengerConfig,
    people,
    results,
    grid: onePoint,
    onProgress: ({ index, total }) => onProgress(`0.3.0 retune ${index + 1}/${total}`),
  })
  const before = baseline.current.heldOut.logLoss
  const after = challenger.current.heldOut.logLoss
  const gain = before == null || after == null ? null : before - after
  const allowed = promotionAllowed({
    improved: gain != null && gain > 1e-9,
    heldOutCount: challenger.current.heldOut.counted,
    gain: gain ?? 0,
  })
  const frozen = challenger.contextFit?.current
  console.log(
    JSON.stringify(
      {
        allowed,
        gain,
        heldOutCount: challenger.current.heldOut.counted,
        baseline: metrics(baseline.current.heldOut),
        challenger: metrics(challenger.current.heldOut),
        train: { from: baseline.trainDates[0], to: baseline.trainDates.at(-1), dates: baseline.trainDates.length },
        heldOutDates: { from: baseline.heldOutDates[0], to: baseline.heldOutDates.at(-1), dates: baseline.heldOutDates.length },
        frozenFit: frozen,
      },
      null,
      2,
    ),
  )
  if (!allowed || gain == null) {
    throw new Error(`Chess 0.3.0 was not promoted. Held-out gain ${gain ?? 'n/a'} did not clear 0.01.`)
  }
  onProgress('chess K grid on 0.3.0-draft')
  const tuned = retuneParameters({
    config: challengerConfig,
    people,
    results,
    grid: DEFAULT_TUNE_GRID,
    onProgress: ({ index, total, candidate }) =>
      onProgress(`K grid ${index + 1}/${total} K ${candidate.kFactor} half-life ${candidate.decayHalfLifeMonths} recent ${candidate.recentWeightFactor}`),
  })
  const kGain =
    tuned.current.heldOut.logLoss == null || tuned.best.heldOut.logLoss == null
      ? null
      : tuned.current.heldOut.logLoss - tuned.best.heldOut.logLoss
  const kAllowed = promotionAllowed({
    improved: tuned.improved,
    heldOutCount: tuned.best.heldOut.counted,
    gain: kGain ?? 0,
  })
  let parameters = challengerConfig
  let label = challengerConfig.version
  let heldOut = {
    counted: challenger.current.heldOut.counted,
    accuracy: challenger.current.heldOut.accuracy,
    brier: challenger.current.heldOut.brier,
    logLoss: challenger.current.heldOut.logLoss,
    gain,
    candidate: published,
    comparedWith: published,
  }
  let notes =
    `Promoted for chess only. Held-out log loss ${format(after)} beat ${format(before)} by ${format(gain)} on ${challenger.current.heldOut.counted} games. ` +
    `Narrow-grid structural fit frozen on the training prefix: White +${frozen?.whiteElo ?? 'n/a'}, ν0 ${frozen?.nu0 ?? 'n/a'}, slope ${frozen?.nuSlope ?? 'n/a'}. ` +
    `Cricket stays ${cricketChampion?.versionLabel ?? 'unset'}. Locked predictions were not edited.`
  if (kAllowed && kGain != null) {
    parameters = withCandidate(challengerConfig, tuned.best.candidate)
    label = nextVersionLabel(challengerConfig.version)
    heldOut = {
      counted: tuned.best.heldOut.counted,
      accuracy: tuned.best.heldOut.accuracy,
      brier: tuned.best.heldOut.brier,
      logLoss: tuned.best.heldOut.logLoss,
      gain: kGain,
      candidate: tuned.best.candidate,
      comparedWith: tuned.current.candidate,
    }
    notes += ` The K grid then cleared 0.01 as well (gain ${format(kGain)}), so the champion is ${label} with K ${tuned.best.candidate.kFactor}, half-life ${tuned.best.candidate.decayHalfLifeMonths}, recent ${tuned.best.candidate.recentWeightFactor}.`
  } else {
    notes += ` The K / half-life / recent-weight grid gain was ${format(kGain)}, under 0.01, so the published K ${published.kFactor}, half-life ${published.decayHalfLifeMonths} and recent-weight ${published.recentWeightFactor} stay.`
  }
  const expanding = backtestHistory({ config: parameters, people, results })
  const fitted = expanding.contextFit
  notes += ` Expanding fit on the whole file: White +${fitted?.whiteElo ?? 'n/a'}, ν0 ${fitted?.nu0 ?? 'n/a'}, slope ${fitted?.nuSlope ?? 'n/a'}.`
  const updated = applyChessPromotion(track, { now, parameters, heldOut, notes, versionLabel: label })
  if (JSON.stringify(updated.predictions) !== JSON.stringify(predictions)) {
    throw new Error('Promotion changed a locked prediction.')
  }
  const cricketAfter = updated.models.find((model) => model.sport === 'cricket' && model.role === 'champion')
  if (cricketAfter?.versionLabel !== cricketChampion?.versionLabel || cricketAfter?.id !== cricketChampion?.id) {
    throw new Error('Promotion changed the cricket champion.')
  }
  await writeTrack(TRACK, updated)
  await appendRunLog(LOG, {
    at: now,
    kind: 'promote-chess-0.3.0',
    promoted: true,
    versionLabel: label,
    gain,
    kGain,
    kAllowed,
    frozenFit: frozen,
    expandingFit: fitted,
    publicSite: false,
    noindex: true,
  })
  console.log(JSON.stringify({ promoted: true, versionLabel: label, gain, kGain, kAllowed, frozenFit: frozen, expandingFit: fitted }, null, 2))
}

function metrics(row: { counted: number; accuracy: number | null; brier: number | null; logLoss: number | null }) {
  return { counted: row.counted, accuracy: row.accuracy, brier: row.brier, logLoss: row.logLoss }
}

function format(value: number | null): string {
  return value == null ? 'n/a' : value.toFixed(4)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack ?? error.message : error)
  process.exit(1)
})
