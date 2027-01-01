import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { readBacktestDataset } from '../backtests/dataset'
import type { BacktestRecord } from '../backtests/types'
import { CRICKET_STATE_PATHS, parseCricketBatchModelState } from '../challengers/cricket-state'
import { captureEloCricketState, eloCricketMatchCount, parseEloCricketState, updateEloCricketFromState } from '../challengers/elo-cricket'
import {
  captureGlickoCricketState,
  glickoMatchesFromCricketRecords,
  parseGlickoCricketState,
  updateGlickoCricketFromState,
} from '../challengers/glicko-cricket'

import { CRICKET_ELO_MODEL_ID, LIVE_CRICKET_CHAMPION_ID } from './champions'

export { LIVE_CRICKET_CHAMPION_ID }

/** Saved Elo state keeps the retired Elo model's id. Nightly updates never promote. */

export type CricketStateRefreshSummary = {
  championId: typeof LIVE_CRICKET_CHAMPION_ID
  asOfDate: string
  matchCount: number
  eloAdvanced: boolean
  glickoAdvanced: boolean
  challengersUnchanged: true
}

type TrackGuard = {
  models: { id: string; sport: string; role: string }[]
  predictions: { probabilities: unknown }[]
}

export function mergeCricketRecords(longRecords: BacktestRecord[], shortRecords: BacktestRecord[]): BacktestRecord[] {
  const byId = new Map<string, BacktestRecord>()
  for (const record of longRecords) byId.set(record.id, record)
  for (const record of shortRecords) byId.set(record.id, record)
  return [...byId.values()].sort((left, right) => left.eventDate.localeCompare(right.eventDate) || left.id.localeCompare(right.id))
}

function serialize(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`
}

function lockedProbabilities(track: TrackGuard): string {
  return JSON.stringify(track.predictions.map((row) => row.probabilities))
}

function cricketChampionId(track: TrackGuard): string | undefined {
  return track.models.find((model) => model.sport === 'cricket' && model.role === 'champion')?.id
}

/**
 * Advance the saved cricket Elo and Glicko-2 state from matches strictly after
 * each file's `asOfDate`. If Cricsheet later adds a scoreable row dated on or
 * before that `asOfDate`, the after-date walk cannot apply it, so Elo and
 * Glicko-2 ratings are rebuilt from the merged archive. Batch-fit challenger
 * weights stay as they are. This does not refit those models and does not edit
 * the track.
 */
export async function updateCricketModelStateIncremental(root: string): Promise<CricketStateRefreshSummary> {
  const trackPath = path.join(root, 'data/live/track.json')
  const track = JSON.parse(await readFile(trackPath, 'utf8')) as TrackGuard
  if (cricketChampionId(track) !== LIVE_CRICKET_CHAMPION_ID) {
    throw new Error(`Nightly cricket state update requires champion ${LIVE_CRICKET_CHAMPION_ID}.`)
  }
  const lockedBefore = lockedProbabilities(track)

  const long = await readBacktestDataset(path.join(root, 'data/backtests/cricket-long.json'))
  const short = await readBacktestDataset(path.join(root, 'data/backtests/cricket.json'))
  const records = mergeCricketRecords(long.records, short.records)

  const eloPath = path.join(root, CRICKET_STATE_PATHS.elo)
  const glickoPath = path.join(root, CRICKET_STATE_PATHS.glicko)
  const challengersPath = path.join(root, CRICKET_STATE_PATHS.challengers)

  const savedElo = parseEloCricketState(JSON.parse(await readFile(eloPath, 'utf8')))
  if (savedElo.championId !== CRICKET_ELO_MODEL_ID) {
    throw new Error(`Saved cricket Elo state is for ${savedElo.championId}, not ${CRICKET_ELO_MODEL_ID}.`)
  }
  const savedGlicko = parseGlickoCricketState(JSON.parse(await readFile(glickoPath, 'utf8')))
  parseCricketBatchModelState(JSON.parse(await readFile(challengersPath, 'utf8')))
  const challengersBefore = await readFile(challengersPath, 'utf8')

  const eloTotal = eloCricketMatchCount(records)
  const eloLater = eloCricketMatchCount(records.filter((record) => record.eventDate > savedElo.asOfDate))
  const elo =
    savedElo.matchCount + eloLater === eloTotal
      ? updateEloCricketFromState(savedElo, records)
      : captureEloCricketState({
          records,
          config: savedElo.config,
          championId: savedElo.championId,
          championVersion: savedElo.championVersion,
        })
  const matches = glickoMatchesFromCricketRecords(records)
  const glickoLater = matches.filter((match) => match.date > savedGlicko.asOfDate).length
  const glicko =
    savedGlicko.matchCount + glickoLater === matches.length
      ? updateGlickoCricketFromState(savedGlicko, matches).state
      : captureGlickoCricketState(matches, savedGlicko.homeElo)

  const eloChanged = serialize(elo) !== serialize(savedElo)
  const glickoChanged =
    glicko.asOfDate !== savedGlicko.asOfDate ||
    glicko.matchCount !== savedGlicko.matchCount ||
    glicko.homeElo !== savedGlicko.homeElo ||
    serialize(glicko.teams) !== serialize(savedGlicko.teams) ||
    serialize(glicko.parameters) !== serialize(savedGlicko.parameters)

  if (eloChanged) await writeFile(eloPath, serialize(elo))
  if (glickoChanged) await writeFile(glickoPath, serialize(glicko))

  const challengersAfter = await readFile(challengersPath, 'utf8')
  if (challengersAfter !== challengersBefore) {
    throw new Error('Cricket batch-fit challenger state changed during the incremental update.')
  }

  const trackAfter = JSON.parse(await readFile(trackPath, 'utf8')) as TrackGuard
  if (cricketChampionId(trackAfter) !== LIVE_CRICKET_CHAMPION_ID) {
    throw new Error('Live cricket champion changed during the state update.')
  }
  if (lockedProbabilities(trackAfter) !== lockedBefore) {
    throw new Error('Locked cricket probabilities changed during the state update.')
  }

  return {
    championId: LIVE_CRICKET_CHAMPION_ID,
    asOfDate: elo.asOfDate,
    matchCount: elo.matchCount,
    eloAdvanced: eloChanged,
    glickoAdvanced: glickoChanged,
    challengersUnchanged: true,
  }
}
