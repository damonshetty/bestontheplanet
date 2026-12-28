import { generateKeyPairSync } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import type { BacktestRecord } from '../backtests/types'
import { runLiveCycle } from './cycle'
import {
  COMMIT_MESSAGE,
  commitBody,
  commitFiles,
  FastForwardError,
  NOREPLY_AUTHOR,
  appJwt,
  resolveWriteToken,
  type GitHubRequest,
} from './github'
import { chooseCommitFiles, CRICKET_PATH, PUBLIC_DATA_PATH, reconcilePublicDataTrackTimestamp, RUN_LOG_PATH, SERVICE_SNAPSHOT_PATH, TRACK_PATH } from './persist'
import { buildPublishedSnapshot, PUBLIC_DISCLAIMER, PUBLIC_DISCLAIMER_URL, stableForecastId } from './publish-snapshot'
import { emptyTrack } from './store'
import type { LiveFixture, LiveTrack } from './types'
import { methods } from '../../seed/methods'

const NOW = '2026-10-25T12:00:00.000Z'
const START = '2026-10-27T00:00:00.000Z'
const SETTLED = '2026-10-28T06:20:00.000Z'

function cricketFixture(): LiveFixture {
  return {
    id: 'nz-ind-t20-2026-10-27',
    sport: 'cricket',
    name: 'New Zealand vs India, T20I',
    eventName: 'India tour of New Zealand',
    startsAt: START,
    status: 'scheduled',
    entrants: [
      { personId: 'New Zealand', side: 'a' },
      { personId: 'India', side: 'b' },
    ],
    cricketFormat: 't20',
    eventTier: 4,
    homeId: 'New Zealand',
    sourceUrl: 'https://en.wikipedia.org/wiki/International_cricket_in_2026%E2%80%9327',
    checkedOn: '2026-10-25',
    credit: 'Wikipedia, CC BY-SA 4.0.',
    enteredBy: 'admin',
    venue: 'Wellington Regional Stadium',
    city: 'Wellington',
    externalId: null,
    resultId: null,
    lockMissed: false,
  }
}

function played(winner: string): BacktestRecord {
  return {
    id: 'cricsheet-999',
    matchId: '999',
    eventDate: '2026-10-27',
    eventName: 'India tour of New Zealand',
    eventTier: 4,
    personId: winner,
    opponentId: winner === 'India' ? 'New Zealand' : 'India',
    outcome: 'win',
    scoreable: true,
    resultLabel: 'winner',
    cricketFormat: 't20',
    homeId: 'New Zealand',
    sourceUrl: 'https://cricsheet.org/downloads/t20s_male_json.zip#999',
    checkedOn: '2026-10-28',
    credit: 'Cricsheet',
    secondSourceUrl: null,
    venue: 'Wellington Regional Stadium',
  }
}

function priorIndiaWins(): BacktestRecord[] {
  return Array.from({ length: 8 }, (_, index) => {
    const day = String(index + 1).padStart(2, '0')
    return {
      ...played('India'),
      id: `cricsheet-h${index}`,
      matchId: `h${index}`,
      eventDate: `2026-09-${day}`,
      checkedOn: '2026-09-30',
    }
  })
}

function settle(winner: string) {
  const history = priorIndiaWins()
  const locked = runLiveCycle({
    track: emptyTrack(NOW),
    now: NOW,
    cricketResults: history,
    chessResults: [],
    incomingFixtures: [cricketFixture()],
    cricketConfig: methods.cricket,
    chessConfig: methods.chess,
    retune: false,
  })
  const prediction = locked.track.predictions[0]
  if (!prediction) throw new Error('expected a lock')
  const favourite = [...prediction.probabilities].sort((a, b) => b.probability - a.probability)[0]
  if (!favourite) throw new Error('expected probabilities')
  const settled = runLiveCycle({
    track: locked.track,
    now: SETTLED,
    cricketResults: [...history, played(winner)],
    chessResults: [],
    incomingFixtures: [],
    cricketConfig: methods.cricket,
    chessConfig: methods.chess,
    retune: false,
  })
  return { prediction, favourite, settled }
}

describe('nightly scoring and persist', () => {
  it('scores a hit and a miss, then keeps log loss on the public snapshot', async () => {
    const hit = settle('India')
    const miss = settle('New Zealand')
    expect(hit.favourite.id).toBe('India')
    expect(hit.favourite.probability).toBeGreaterThan(0.5)
    const hitEval = hit.settled.track.evaluations[0]
    const missEval = miss.settled.track.evaluations[0]
    expect(hitEval?.correct).toBe(true)
    expect(missEval?.correct).toBe(false)
    expect(hitEval?.logLoss).toBeGreaterThan(0)
    expect(missEval?.logLoss).toBeGreaterThan(0)
    expect(hit.settled.track.predictions[0]?.probabilities).toEqual(hit.prediction.probabilities)
    expect(miss.settled.track.predictions[0]?.probabilities).toEqual(miss.prediction.probabilities)
    expect(hit.settled.track.publicSite).toBe(false)
    expect(hit.settled.track.noindex).toBe(true)

    const root = await mkdtemp(path.join(tmpdir(), 'botp-score-'))
    try {
      await writeTrackFile(root, hit.settled.track)
      const snapshot = buildPublishedSnapshot(root)
      const row = snapshot.trackRecord[0]
      expect(snapshot.disclaimer).toBe(PUBLIC_DISCLAIMER)
      expect(snapshot.disclaimerUrl).toBe(PUBLIC_DISCLAIMER_URL)
      expect(snapshot.containsBookmakerOdds).toBe(false)
      expect(row?.correct).toBe(true)
      expect(row?.logLoss).toBe(hitEval?.logLoss)
      expect(row?.matchId).toBe(hit.prediction.id)
      expect(row?.id).toBe(stableForecastId(hit.prediction.id))
      expect(JSON.stringify(snapshot.upcoming).toLowerCase()).not.toMatch(/bookmaker|decimal odds|value bet|affiliate|wager/)
      expect(snapshot.disclaimer).toBe('For demonstration only, not betting advice. 18+ if you gamble')
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('commits a new score and skips a timestamp-only track edit', () => {
    const beforeTrack = JSON.stringify({ updatedAt: '2026-12-01T00:00:00.000Z', predictions: [], evaluations: [] })
    const stamped = JSON.stringify({ updatedAt: '2026-12-02T05:20:00.000Z', predictions: [], evaluations: [] })
    expect(chooseCommitFiles({ [TRACK_PATH]: beforeTrack, [RUN_LOG_PATH]: 'a\n' }, { [TRACK_PATH]: stamped, [RUN_LOG_PATH]: 'a\nb\n' })).toEqual([])

    const scored = JSON.stringify({
      updatedAt: '2026-12-02T05:20:00.000Z',
      predictions: [{ id: 'pred-1' }],
      evaluations: [{ id: 'eval-1', logLoss: 0.4, correct: false }],
    })
    const files = chooseCommitFiles(
      {
        [TRACK_PATH]: beforeTrack,
        [SERVICE_SNAPSHOT_PATH]: '{"generatedAt":"2026-12-01T00:00:00.000Z","asOf":"2026-12-01T00:00:00.000Z","upcoming":[]}',
        [PUBLIC_DATA_PATH]: '{"checked":{"trackUpdatedAt":"2026-12-01T00:00:00.000Z"},"scored":0}',
        [RUN_LOG_PATH]: 'a\n',
        [CRICKET_PATH]: '{"checkedOn":"2026-12-01"}',
      },
      {
        [TRACK_PATH]: scored,
        [SERVICE_SNAPSHOT_PATH]: '{"generatedAt":"2026-12-02T05:20:00.000Z","asOf":"2026-12-02T05:20:00.000Z","upcoming":[{"correct":false}]}',
        [PUBLIC_DATA_PATH]: '{"checked":{"trackUpdatedAt":"2026-12-02T05:20:00.000Z"},"scored":1}',
        [RUN_LOG_PATH]: 'a\nb\n',
        [CRICKET_PATH]: '{"checkedOn":"2026-12-02"}',
      },
    )
    expect(files).toEqual([CRICKET_PATH, TRACK_PATH, RUN_LOG_PATH, PUBLIC_DATA_PATH, SERVICE_SNAPSHOT_PATH])
  })

  it('keeps baked trackUpdatedAt aligned when track.json itself is only restamped', () => {
    const beforeTrack = JSON.stringify({ updatedAt: '2026-12-24T14:46:15.688Z', predictions: [{ id: 'pred-1' }], evaluations: [] })
    const stampedTrack = JSON.stringify({ updatedAt: '2026-12-28T15:01:11.863Z', predictions: [{ id: 'pred-1' }], evaluations: [] })
    const baked = `${JSON.stringify({ checked: { trackUpdatedAt: '2026-12-28T15:01:11.863Z', chessDatesFixedOn: '2026-12-28' }, scored: 0 }, null, 2)}\n`
    const reconciled = reconcilePublicDataTrackTimestamp(beforeTrack, stampedTrack, baked)
    expect(JSON.parse(reconciled).checked.trackUpdatedAt).toBe('2026-12-24T14:46:15.688Z')
    expect(JSON.parse(reconciled).checked.chessDatesFixedOn).toBe('2026-12-28')
    const scoredTrack = JSON.stringify({
      updatedAt: '2026-12-28T15:01:11.863Z',
      predictions: [{ id: 'pred-1' }],
      evaluations: [{ id: 'eval-1' }],
    })
    expect(reconcilePublicDataTrackTimestamp(beforeTrack, scoredTrack, baked)).toBe(baked)
  })

  it('uses the noreply author and does not push on a dry run', async () => {
    const body = commitBody({ treeSha: 'tree', parentSha: 'parent', date: '2026-12-01T05:20:00.000Z' })
    expect(body.author).toEqual({ ...NOREPLY_AUTHOR, date: '2026-12-01T05:20:00.000Z' })
    expect(body.committer).toEqual(body.author)
    expect(body.message).toBe(COMMIT_MESSAGE)
    expect(JSON.stringify(body)).not.toMatch(/hotmail|skip ci/i)

    let calls = 0
    const token = await resolveWriteToken({
      dryRun: true,
      writer: 'pat',
      pat: 'super-secret-token',
      fetchImpl: async () => {
        calls += 1
        throw new Error('dry-run must not call GitHub')
      },
    })
    expect(token).toBeUndefined()
    expect(calls).toBe(0)

    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
    const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()
    const jwt = appJwt('123', pem.replace(/\n/g, '\\n'), 1_700_000_000)
    const header = JSON.parse(Buffer.from(jwt.split('.')[0] ?? '', 'base64url').toString()) as { alg: string }
    expect(header.alg).toBe('RS256')
    expect(jwt.split('.')).toHaveLength(3)

    const seen: { path: string; body?: unknown }[] = []
    const request: GitHubRequest = async (apiPath, init) => {
      seen.push({ path: apiPath, body: init?.body })
      if (apiPath.endsWith('/git/commits/parent')) return { tree: { sha: 'tree0' } }
      if (apiPath.endsWith('/git/blobs')) return { sha: 'blob1' }
      if (apiPath.endsWith('/git/trees')) return { sha: 'tree1' }
      if (apiPath.endsWith('/git/commits')) return { sha: 'commit1' }
      throw new Error(`GitHub 422 for ${apiPath}`)
    }
    await expect(
      commitFiles({
        request,
        repository: 'damonshetty/bestontheplanet',
        branch: 'main',
        parentSha: 'parent',
        files: [{ path: TRACK_PATH, content: '{}' }],
      }),
    ).rejects.toBeInstanceOf(FastForwardError)
    const patch = seen.find((call) => call.path.includes('/git/refs/'))
    expect(patch?.body).toMatchObject({ sha: 'commit1', force: false })
    expect(JSON.stringify(seen)).not.toContain('super-secret-token')
  })

  it('matches the committed forecast snapshot', () => {
    const committed = JSON.parse(readFileSync(path.resolve('services/forecast/snapshot/public.json'), 'utf8')) as unknown
    expect(JSON.parse(JSON.stringify(buildPublishedSnapshot(process.cwd())))).toEqual(committed)
  })
})

async function writeTrackFile(root: string, track: LiveTrack) {
  await mkdir(path.join(root, 'data/live'), { recursive: true })
  await mkdir(path.join(root, 'data/backtests'), { recursive: true })
  await writeFile(path.join(root, 'data/live/track.json'), `${JSON.stringify(track, null, 2)}\n`)
  await writeFile(
    path.join(root, 'data/backtests/report.json'),
    `${JSON.stringify([
      {
        sport: 'cricket',
        methodology: 'walk-forward',
        publication: 'backtest-only',
        sample: { sourceIndexUrl: 'https://cricsheet.org/downloads/', licence: 'ODC-By' },
        engine: { name: 'engine', counted: 1, accuracy: 1, brier: 0.2, logLoss: 0.3, note: '' },
        calibration: [],
      },
    ])}\n`,
  )
}
