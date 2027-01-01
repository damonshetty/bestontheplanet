import { readFileSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import type { BacktestDataset, BacktestRecord } from '../backtests/types'
import {
  captureEloCricketState,
  parseEloCricketState,
  updateEloCricketFromState,
} from '../challengers/elo-cricket'
import {
  captureGlickoCricketState,
  glickoMatchesFromCricketRecords,
  parseGlickoCricketState,
  updateGlickoCricketFromState,
} from '../challengers/glicko-cricket'
import { CRICKET_STATE_PATHS } from '../challengers/cricket-state'
import { methods } from '../../seed/methods'
import { CORE_INDEXABLE_PATHS } from '../indexing'
import { PUBLIC_DISCLAIMER, PUBLIC_DISCLAIMER_URL } from './publish-snapshot'
import { CRICKET_ELO_MODEL_ID } from './champions'
import {
  LIVE_CRICKET_CHAMPION_ID,
  mergeCricketRecords,
  updateCricketModelStateIncremental,
} from './cricket-state-refresh'
import {
  COMMIT_PATHS,
  CRICKET_CHALLENGER_STATE_PATH,
  ELO_CRICKET_PATH,
  GLICKO_CRICKET_PATH,
  chooseCommitFiles,
} from './persist'

function record(
  id: string,
  date: string,
  winner: string,
  loser: string,
  homeId: string | null = winner,
): BacktestRecord {
  return {
    id,
    matchId: id,
    eventDate: date,
    eventName: 'Match',
    eventTier: 4,
    personId: winner,
    opponentId: loser,
    outcome: 'win',
    scoreable: true,
    resultLabel: 'winner',
    cricketFormat: 't20',
    homeId,
    sourceUrl: 'https://cricsheet.org/downloads/',
    checkedOn: '2026-12-01',
    credit: 'Cricsheet',
    secondSourceUrl: null,
  }
}

function history(): BacktestRecord[] {
  const rows: BacktestRecord[] = []
  for (let day = 1; day <= 20; day += 1) {
    const date = `2024-0${day <= 9 ? 1 : 2}-${String(day <= 9 ? day : day - 9).padStart(2, '0')}`
    rows.push(record(`m${day}a`, date, day % 2 === 0 ? 'Alpha' : 'Beta', day % 2 === 0 ? 'Beta' : 'Alpha', 'Alpha'))
    rows.push(record(`m${day}b`, date, 'Gamma', 'Delta', null))
  }
  rows.push(record('old', '2022-01-01', 'Alpha', 'Gamma', 'Alpha'))
  return rows
}

function dataset(records: BacktestRecord[], from: string, to: string): BacktestDataset {
  return {
    schema: 'backtest-dataset/1',
    publication: 'backtest-only',
    publicSite: false,
    sport: 'cricket',
    checkedOn: '2026-12-22',
    licence: {
      name: 'Open Data Commons Attribution License (ODC-By) v1.0',
      uri: 'https://opendatacommons.org/licenses/by/1.0/',
      credit: 'Contains information from Cricsheet (https://cricsheet.org/) which is made available under the ODC Attribution License (https://opendatacommons.org/licenses/by/1.0/).',
      sourceIndexUrl: 'https://cricsheet.org/downloads/',
    },
    window: { from, to },
    notes: ['Offline backtest only.'],
    records,
  }
}

function challengerState() {
  return {
    schema: 'cricket-challenger-state/1',
    trainedThrough: '2024-01-09',
    trainN: 18,
    features: ['gap', 'home'],
    featureNote: 'Batch-fit models. Scoring an upcoming match does not refit these models.',
    logistic: { homeUsed: true, fit: { coefficients: [0.1, 0.2] } },
    orderedLogit: { cut: 0 },
    gbdt: { trees: [] },
    forest: { trees: [] },
    mlp: { hidden: [] },
  }
}

function trackFile() {
  return {
    schema: 'live-track/1',
    publication: 'private',
    publicSite: false,
    noindex: true,
    models: [
      {
        id: LIVE_CRICKET_CHAMPION_ID,
        sport: 'cricket',
        role: 'champion',
        versionLabel: '0.3.0-draft',
      },
    ],
    predictions: [
      {
        id: 'pred-locked',
        probabilities: [
          { id: 'Alpha', probability: 0.61 },
          { id: 'Beta', probability: 0.39 },
        ],
      },
    ],
  }
}

async function writeRoot(root: string, records: BacktestRecord[], cutoff: string) {
  const prefix = records.filter((row) => row.eventDate <= cutoff)
  const long = prefix.filter((row) => row.eventDate < '2024-02-01')
  const short = records.filter((row) => row.eventDate >= '2024-02-01')
  await mkdir(path.join(root, 'data/live'), { recursive: true })
  await mkdir(path.join(root, 'data/backtests'), { recursive: true })
  await writeFile(path.join(root, 'data/backtests/cricket-long.json'), `${JSON.stringify(dataset(long, '2022-01-01', cutoff), null, 2)}\n`)
  await writeFile(path.join(root, 'data/backtests/cricket.json'), `${JSON.stringify(dataset(short, '2024-02-01', '2024-02-11'), null, 2)}\n`)
  await writeFile(path.join(root, 'data/live/track.json'), `${JSON.stringify(trackFile(), null, 2)}\n`)
  const elo = captureEloCricketState({
    records: prefix,
    config: methods.cricket,
    championId: CRICKET_ELO_MODEL_ID,
    championVersion: '0.2.0-draft',
  })
  const glicko = captureGlickoCricketState(glickoMatchesFromCricketRecords(prefix), 60)
  await writeFile(path.join(root, CRICKET_STATE_PATHS.elo), `${JSON.stringify(elo, null, 2)}\n`)
  await writeFile(path.join(root, CRICKET_STATE_PATHS.glicko), `${JSON.stringify(glicko, null, 2)}\n`)
  await writeFile(path.join(root, CRICKET_STATE_PATHS.challengers), `${JSON.stringify(challengerState(), null, 2)}\n`)
}

describe('nightly cricket model state', () => {
  it('is wired into the nightly refresh and the commit file list', () => {
    const nightly = readFileSync('src/scripts/refresh-nightly.ts', 'utf8')
    expect(nightly).toContain('updateCricketModelStateIncremental')
    expect(nightly).toContain('skipRetune: true')
    expect(COMMIT_PATHS).toEqual(expect.arrayContaining([ELO_CRICKET_PATH, GLICKO_CRICKET_PATH, CRICKET_CHALLENGER_STATE_PATH]))
    expect(chooseCommitFiles(
      { [ELO_CRICKET_PATH]: '{"asOfDate":"2026-12-19"}', [GLICKO_CRICKET_PATH]: '{"asOfDate":"2026-12-19"}' },
      { [ELO_CRICKET_PATH]: '{"asOfDate":"2026-12-21"}', [GLICKO_CRICKET_PATH]: '{"asOfDate":"2026-12-21"}' },
    )).toEqual([ELO_CRICKET_PATH, GLICKO_CRICKET_PATH])
  })

  it('advances saved Elo and Glicko-2 state from later matches and stays in parity with a full replay', async () => {
    const records = history()
    const cutoff = '2024-01-09'
    const root = await mkdtemp(path.join(tmpdir(), 'botp-cricket-state-'))
    try {
      await writeRoot(root, records, cutoff)
      const trackBefore = await readFile(path.join(root, 'data/live/track.json'), 'utf8')
      const challengersBefore = await readFile(path.join(root, CRICKET_STATE_PATHS.challengers), 'utf8')
      const started = Date.now()
      const summary = await updateCricketModelStateIncremental(root)
      expect(Date.now() - started).toBeLessThan(5_000)
      expect(summary.championId).toBe(LIVE_CRICKET_CHAMPION_ID)
      expect(summary.eloAdvanced).toBe(true)
      expect(summary.glickoAdvanced).toBe(true)
      expect(summary.challengersUnchanged).toBe(true)

      const merged = mergeCricketRecords(
        records.filter((row) => row.eventDate <= cutoff),
        records.filter((row) => row.eventDate >= '2024-02-01'),
      )
      const elo = parseEloCricketState(JSON.parse(await readFile(path.join(root, CRICKET_STATE_PATHS.elo), 'utf8')))
      const glicko = parseGlickoCricketState(JSON.parse(await readFile(path.join(root, CRICKET_STATE_PATHS.glicko), 'utf8')))
      const replayedElo = captureEloCricketState({
        records: merged,
        config: methods.cricket,
        championId: CRICKET_ELO_MODEL_ID,
        championVersion: '0.2.0-draft',
      })
      const replayedGlicko = captureGlickoCricketState(glickoMatchesFromCricketRecords(merged), 60)
      expect(elo.asOfDate).toBe(replayedElo.asOfDate)
      expect(elo.matchCount).toBe(replayedElo.matchCount)
      expect(elo.teams).toEqual(replayedElo.teams)
      expect(elo.results).toEqual(replayedElo.results)
      expect(elo.championId).toBe(CRICKET_ELO_MODEL_ID)
      expect(glicko).toEqual(replayedGlicko)
      expect(await readFile(path.join(root, 'data/live/track.json'), 'utf8')).toBe(trackBefore)
      expect(await readFile(path.join(root, CRICKET_STATE_PATHS.challengers), 'utf8')).toBe(challengersBefore)
      expect(JSON.parse(trackBefore).predictions[0].probabilities).toEqual([
        { id: 'Alpha', probability: 0.61 },
        { id: 'Beta', probability: 0.39 },
      ])
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('is idempotent when there are no new matches', async () => {
    const records = history()
    const root = await mkdtemp(path.join(tmpdir(), 'botp-cricket-state-idle-'))
    try {
      await writeRoot(root, records, '2024-02-11')
      const beforeElo = await readFile(path.join(root, CRICKET_STATE_PATHS.elo), 'utf8')
      const beforeGlicko = await readFile(path.join(root, CRICKET_STATE_PATHS.glicko), 'utf8')
      const beforeTrack = await readFile(path.join(root, 'data/live/track.json'), 'utf8')
      const first = await updateCricketModelStateIncremental(root)
      const second = await updateCricketModelStateIncremental(root)
      expect(first.eloAdvanced).toBe(false)
      expect(first.glickoAdvanced).toBe(false)
      expect(second).toEqual(first)
      expect(await readFile(path.join(root, CRICKET_STATE_PATHS.elo), 'utf8')).toBe(beforeElo)
      expect(await readFile(path.join(root, CRICKET_STATE_PATHS.glicko), 'utf8')).toBe(beforeGlicko)
      expect(await readFile(path.join(root, 'data/live/track.json'), 'utf8')).toBe(beforeTrack)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('rebuilds ratings when a late result is dated on or before the saved asOfDate', async () => {
    const records = history()
    const cutoff = '2024-01-09'
    const root = await mkdtemp(path.join(tmpdir(), 'botp-cricket-state-late-'))
    try {
      await writeRoot(root, records.filter((row) => row.id !== 'm9a'), cutoff)
      const late = records.find((row) => row.id === 'm9a')
      if (!late) throw new Error('expected the late row')
      const long = JSON.parse(await readFile(path.join(root, 'data/backtests/cricket-long.json'), 'utf8')) as BacktestDataset
      long.records = [...long.records, late]
      await writeFile(path.join(root, 'data/backtests/cricket-long.json'), `${JSON.stringify(long, null, 2)}\n`)
      const summary = await updateCricketModelStateIncremental(root)
      expect(summary.eloAdvanced).toBe(true)
      expect(summary.glickoAdvanced).toBe(true)
      const merged = mergeCricketRecords(long.records, records.filter((row) => row.eventDate >= '2024-02-01'))
      const elo = parseEloCricketState(JSON.parse(await readFile(path.join(root, CRICKET_STATE_PATHS.elo), 'utf8')))
      const glicko = parseGlickoCricketState(JSON.parse(await readFile(path.join(root, CRICKET_STATE_PATHS.glicko), 'utf8')))
      const replayedElo = captureEloCricketState({
        records: merged,
        config: methods.cricket,
        championId: CRICKET_ELO_MODEL_ID,
        championVersion: '0.2.0-draft',
      })
      expect(elo.teams).toEqual(replayedElo.teams)
      expect(elo.matchCount).toBe(replayedElo.matchCount)
      expect(glicko).toEqual(captureGlickoCricketState(glickoMatchesFromCricketRecords(merged), 60))
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('matches incremental Elo and Glicko-2 updates against a full replay of later matches', () => {
    const records = history()
    const prefix = records.filter((row) => row.eventDate <= '2024-01-09')
    const eloSaved = captureEloCricketState({
      records: prefix,
      config: methods.cricket,
      championId: CRICKET_ELO_MODEL_ID,
      championVersion: '0.2.0-draft',
    })
    const glickoSaved = captureGlickoCricketState(glickoMatchesFromCricketRecords(prefix), 60)
    const eloUpdated = updateEloCricketFromState(eloSaved, records)
    const glickoUpdated = updateGlickoCricketFromState(glickoSaved, glickoMatchesFromCricketRecords(records)).state
    const eloReplay = captureEloCricketState({
      records,
      config: methods.cricket,
      championId: CRICKET_ELO_MODEL_ID,
      championVersion: '0.2.0-draft',
    })
    const glickoReplay = captureGlickoCricketState(glickoMatchesFromCricketRecords(records), 60)
    expect(eloUpdated.teams).toEqual(eloReplay.teams)
    expect(eloUpdated.matchCount).toBe(eloReplay.matchCount)
    expect(glickoUpdated).toEqual(glickoReplay)
    expect(updateEloCricketFromState(eloUpdated, records)).toEqual(eloUpdated)
    expect(updateGlickoCricketFromState(glickoUpdated, glickoMatchesFromCricketRecords(records)).state).toEqual(glickoUpdated)
  })

  it('keeps the live champion, locked probabilities, and site guardrails', async () => {
    const track = JSON.parse(await readFile('data/live/track.json', 'utf8')) as {
      models: { id: string; sport: string; role: string }[]
      predictions: { probabilities: unknown }[]
      publicSite: boolean
      noindex: boolean
    }
    expect(track.models.find((model) => model.sport === 'cricket' && model.role === 'champion')?.id).toBe(LIVE_CRICKET_CHAMPION_ID)
    expect(track.publicSite).toBe(false)
    expect(track.noindex).toBe(true)
    expect(track.predictions.length).toBeGreaterThan(0)
    expect([...CORE_INDEXABLE_PATHS]).toEqual([
      '/',
      '/methodology',
      '/methodology/forecasting',
      '/methodology/backtests',
      '/about',
      '/privacy',
      '/terms',
    ])
    expect(PUBLIC_DISCLAIMER).toBe('For demonstration only, not betting advice. 18+ if you gamble')
    expect(PUBLIC_DISCLAIMER_URL).toBe('https://www.begambleaware.org/')
    const nightly = readFileSync('src/scripts/refresh-nightly.ts', 'utf8')
    expect(nightly).toContain('PUBLIC_DISCLAIMER')
    expect(nightly).not.toContain('challengers/')
  })
})
