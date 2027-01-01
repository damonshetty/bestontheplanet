import { execSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { LICHESS_CREDIT, WIKIDATA_CREDIT } from '@/importers/policy'
import { BETTING_WORDS } from '@/lib/launch/smoke'
import { FORECAST_DISCLAIMER } from '@/lib/forecasts/public'
import { CORE_INDEXABLE_PATHS } from '@/lib/indexing'
import { DEFAULT_INDEXABLE_PATHS, pathIsAllowlisted } from '@/lib/indexing-policy'
import { siteRobots } from '@/lib/seo'
import { LAUNCH_SPORTS } from '@/lib/sports'
import { methodVersionSlug, methods } from '@/seed/methods'

import { isWomensChessRow } from './coverage'
import { modelCard, modelCardPath, modelCards, type ModelCard } from './model-cards'
import { NOT_YET_MEASURED, type MeasuredMetric } from './repo'
import { enforcedChecks, RISK_REGISTER, testFileUrl } from './risk-register'
import { GOVERNANCE_INDEXABLE, MODEL_CARDS_PATH, RESPONSIBLE_AI_PATH, RESPONSIBLE_AI_SECTIONS } from './responsible-ai'
import { promotionAllowed } from '@/lib/predictions/tune'

import { SOURCE_COMMITS } from './metrics'

const root = process.cwd()

/**
 * Routes the Cloudflare Pages snapshot can save. Mirrors `allowedPage` in
 * src/scripts/export-public.ts with forecasts on, plus the two dynamic
 * methodology sets that actually return 200: launch-sport method notes, and
 * model cards from generateStaticParams. A dynamic /methodology/[slug] for
 * any other sport is a 404 and is not in this set.
 */
const SNAPSHOT_SKIP_PREFIXES = [
  '/admin',
  '/api',
  '/_next',
  '/embed',
  '/widgets',
  '/log-a-result',
  '/propose-a-category',
  '/contributors',
]

function snapshotSkips(urlPath: string): boolean {
  return SNAPSHOT_SKIP_PREFIXES.some((prefix) => urlPath === prefix || urlPath.startsWith(`${prefix}/`))
}

function exportedSnapshotRoutes(): Set<string> {
  const routes = new Set<string>()
  const walk = (dir: string, urlPath: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        if (entry.name.startsWith('(') && entry.name.endsWith(')')) {
          walk(full, urlPath)
          continue
        }
        if (entry.name.startsWith('[') || entry.name.startsWith('@')) continue
        const next = `${urlPath}/${entry.name}`
        if (snapshotSkips(next)) continue
        walk(full, next)
        continue
      }
      if (entry.name !== 'page.tsx' && entry.name !== 'page.ts') continue
      const route = urlPath || '/'
      if (!snapshotSkips(route)) routes.add(route)
    }
  }
  walk(path.join(root, 'src/app'), '')
  for (const sport of LAUNCH_SPORTS) {
    routes.add(`/methodology/${methodVersionSlug(sport, methods[sport].version)}`)
  }
  for (const card of modelCards()) routes.add(modelCardPath(card.slug))
  return routes
}

function readJson(relativePath: string): unknown {
  return JSON.parse(readFileSync(path.join(root, relativePath), 'utf8'))
}

function git(args: string): string {
  return execSync(`git ${args}`, { cwd: root, encoding: 'utf8' }).trim()
}

/**
 * CI checks the repository out with fetch-depth 1. `git log -- file` then
 * names the only commit it has, which is the pull request, not the commit that
 * produced the report. The blob hash is of the file itself and does not need
 * that history.
 */
/**
 * Frozen published studies. The nightly refresh may append results to the
 * cricket and chess match files and may grow the live track. It must not
 * rewrite these blobs. Champion held-out figures are checked against the
 * reports above, not against a hash of the growing track.
 */
const FROZEN_BLOBS: Record<string, string> = {
  'data/backtests/report.json': '63b234b6b01f3c73fdc099c998dc0d9dda9bd867',
  'data/backtests/report-0.3.json': 'eb6f910ad25c8844707532c19afc61567448a9f5',
  'data/backtests/report-0.3.1.json': '3eb5bd3107d625769d5f1ccef1d10017092dc04c',
  'data/backtests/report-0.3.1-chess-dates-2026-12-01.json': '0c9a153cd834078f2a40daed568a75793cb15f30',
  'services/forecast/reports/backtest.json': '97fb6057d34de1394920133f7368ada33bfa43ba',
  'services/forecast/src/BestOnThePlanet.Forecast.Infrastructure/ForecastHost.cs':
    '4f8cc5a5cada0cfea4cef9e19f9ab42fd4b4726a',
}

function measured(card: ModelCard, labelPart: string): MeasuredMetric {
  const metric = card.metrics.find((item) => item.status === 'measured' && item.label.includes(labelPart))
  if (!metric || metric.status !== 'measured') throw new Error(`${card.slug} has no measured metric containing ${labelPart}`)
  return metric
}

function stringsOf(value: unknown, found: string[] = []): string[] {
  if (typeof value === 'string') found.push(value)
  else if (Array.isArray(value)) for (const item of value) stringsOf(item, found)
  else if (value && typeof value === 'object') for (const item of Object.values(value)) stringsOf(item, found)
  return found
}

describe('model cards follow the code and the backtest files', () => {
  const cards = modelCards()

  it('has one score-method card per method, with the same version and inputs', () => {
    for (const [sport, config] of Object.entries(methods)) {
      const card = modelCard(methodVersionSlug(sport, config.version))
      expect(card?.kind).toBe('score-method')
      expect(card?.version).toBe(config.version)
      expect(card?.role).toBe(config.status)
      expect(card?.inputs).toHaveLength(config.inputs.length)
      for (const input of config.inputs) expect(card?.inputs.some((line) => line.startsWith(input.label))).toBe(true)
    }
  })

  it('lists the track forecast models, including retired Elo versions, as site forecasts', () => {
    const track = readJson('data/live/track.json') as {
      models: Array<{ id: string; role: string; versionLabel: string; sport: string }>
    }
    const champions = track.models.filter((model) => model.role === 'champion')
    const forecasts = cards.filter((card) => card.kind === 'site-forecast')
    expect(forecasts.map((card) => card.slug).sort()).toEqual(track.models.map((model) => model.id.replaceAll('.', '-')).sort())
    for (const champion of champions) {
      const card = modelCard(champion.id.replaceAll('.', '-'))
      expect(card?.version).toBe(champion.versionLabel)
      expect(card?.role).toBe('champion')
      expect(card?.sport).toBe(champion.sport)
    }
    expect(champions.map((model) => model.id).sort()).toEqual(['chess-0.4.0-draft', 'cricket-0.3.0-draft'])
    expect(modelCard('cricket-0-3-0-draft')?.metrics.some((metric) => metric.status === 'measured' && metric.logLoss === 0.5688842601660552)).toBe(true)
    expect(modelCard('chess-0-4-0-draft')?.metrics.some((metric) => metric.status === 'measured' && metric.logLoss === 0.9155993407296539)).toBe(true)
  })

  it('reads the .NET champion name, version and role from ForecastHost.cs', () => {
    const card = modelCard('baseline-glicko2')
    const host = readFileSync(path.join(root, SOURCE_COMMITS.forecastHost.file), 'utf8')
    const match = host.match(/Name = "baseline-glicko2",\s*Version = "([^"]+)",\s*Kind = "([^"]+)",\s*Role = "([^"]+)",/)
    expect(match).not.toBeNull()
    expect(card?.version).toBe(match?.[1])
    expect(card?.role).toBe(match?.[2] === 'baseline' ? 'champion' : match?.[3])
    expect(card?.role).toBe('champion')
    expect(match?.[3]).toBe('champion')
  })

  it('copies cricket and chess 0.2.0 scores from report.json', () => {
    const report = readJson('data/backtests/report.json') as Array<{
      sport: string
      engine: { counted: number; logLoss: number; brier: number; accuracy: number }
      baselines: Array<{ name: string; logLoss: number; counted: number }>
      slices: Array<{ name: string; counted: number; logLoss: number }>
      retune: { defaultHeldOut: { counted: number; logLoss: number } }
      sample: { checkedOn: string }
    }>
    for (const sport of ['cricket', 'chess'] as const) {
      const row = report.find((entry) => entry.sport === sport)!
      const card = modelCard(methodVersionSlug(sport))!
      const walk = measured(card, `Walk-forward, engine ${methods[sport].version}`)
      expect(walk.logLoss).toBe(row.engine.logLoss)
      expect(walk.counted).toBe(row.engine.counted)
      expect(walk.brier).toBe(row.engine.brier)
      expect(walk.accuracy).toBe(row.engine.accuracy)
      expect(walk.source.date).toBe(row.sample.checkedOn)
      expect(walk.source.file).toBe('data/backtests/report.json')
      const held = measured(card, 'Held-out, published parameters')
      expect(held.logLoss).toBe(row.retune.defaultHeldOut.logLoss)
      expect(held.counted).toBe(row.retune.defaultHeldOut.counted)
      const coin = measured(card, 'Coin-flip baseline')
      const coinRow = row.baselines.find((baseline) => baseline.name === 'Coin flip')!
      expect(coin.logLoss).toBe(coinRow.logLoss)
      expect(coin.counted).toBe(coinRow.counted)
      for (const slice of row.slices.filter((item) => item.name.startsWith('Format '))) {
        const metric = measured(card, slice.name)
        expect(metric.counted).toBe(slice.counted)
        expect(metric.logLoss).toBe(slice.logLoss)
      }
    }
  })

  it('copies the live chess champion from the 0.3.0 report and the later date re-run', () => {
    const compared = readJson('data/backtests/report-0.3.json') as {
      chess: {
        heldOutGain: number
        v030: {
          engine: { counted: number; logLoss: number }
          retune: { defaultHeldOut: { counted: number; logLoss: number; brier: number; accuracy: number } }
          baselines: Array<{ name: string; logLoss: number }>
        }
      }
    }
    const card = modelCard('chess-0-3-0-draft')!
    const held = measured(card, 'Held-out, engine 0.3.0-draft')
    expect(held.logLoss).toBe(compared.chess.v030.retune.defaultHeldOut.logLoss)
    expect(held.brier).toBe(compared.chess.v030.retune.defaultHeldOut.brier)
    expect(held.counted).toBe(compared.chess.v030.retune.defaultHeldOut.counted)
    expect(measured(card, 'Walk-forward, engine 0.3.0-draft').logLoss).toBe(compared.chess.v030.engine.logLoss)
    const coin = compared.chess.v030.baselines.find((baseline) => baseline.name === 'Coin flip')!
    expect(measured(card, 'Coin-flip baseline, same 0.3.0').logLoss).toBe(coin.logLoss)
    const dates = readJson('data/backtests/report-0.3.1-chess-dates-2026-12-01.json') as {
      checkedOn: string
      heldOut: { engine: { counted: number; logLoss: number } }
    }
    const rerun = measured(card, 'corrected game dates')
    expect(rerun.logLoss).toBe(dates.heldOut.engine.logLoss)
    expect(rerun.counted).toBe(dates.heldOut.engine.counted)
    expect(rerun.source.date).toBe(dates.checkedOn)
    const track = readJson('data/live/track.json') as {
      models: Array<{ id: string; heldOut: { logLoss: number; counted: number; brier: number; accuracy: number } }>
    }
    const stored = track.models.find((model) => model.id === 'chess-0.3.0-draft')!.heldOut
    expect(held.logLoss).toBe(stored.logLoss)
    expect(held.counted).toBe(stored.counted)
    expect(held.brier).toBe(stored.brier)
    expect(held.accuracy).toBe(stored.accuracy)
    expect(compared.chess.heldOutGain).toBeGreaterThan(0)
  })

  it('keeps the cricket champion on the 0.2.0 held-out score and records the study that was not adopted', () => {
    const report = readJson('data/backtests/report.json') as Array<{
      sport: string
      retune: { defaultHeldOut: { logLoss: number; counted: number } }
    }>
    const cricket = report.find((entry) => entry.sport === 'cricket')!
    const card = modelCard('cricket-0-2-0-draft')!
    const held = measured(card, 'Held-out, published parameters')
    expect(held.logLoss).toBe(cricket.retune.defaultHeldOut.logLoss)
    expect(held.counted).toBe(cricket.retune.defaultHeldOut.counted)
    const compared = readJson('data/backtests/report-0.3.json') as {
      cricket: { heldOutGain: number; v030: { retune: { defaultHeldOut: { logLoss: number } } } }
    }
    expect(measured(card, 'Held-out, engine 0.3.0-draft').logLoss).toBe(compared.cricket.v030.retune.defaultHeldOut.logLoss)
    expect(compared.cricket.heldOutGain).toBeLessThan(0)
    const track = readJson('data/live/track.json') as {
      models: Array<{ id: string; heldOut: { logLoss: number } }>
      predictions: Array<{ id: string; modelId: string }>
      evaluations: Array<{ predictionId: string }>
      scoreboard: Array<{ modelId: string; n: number; logLoss: number }>
    }
    expect(held.logLoss).toBe(track.models.find((model) => model.id === 'cricket-0.2.0-draft')!.heldOut.logLoss)
    const board = track.scoreboard.find((row) => row.modelId === 'cricket-0.2.0-draft')!
    const long = readJson('data/backtests/report-0.3.1.json') as {
      long: { cricket: { v020: { engine: { logLoss: number; counted: number } } } }
    }
    expect(measured(card, 'longer window').logLoss).toBe(long.long.cricket.v020.engine.logLoss)
    expect(measured(card, 'longer window').counted).toBe(long.long.cricket.v020.engine.counted)
    expect(measured(card, 'Scored locked forecasts').counted).toBe(board.n)
    expect(measured(card, 'Scored locked forecasts').logLoss).toBe(board.logLoss)
    const chessBoard = track.scoreboard.find((row) => row.modelId === 'chess-0.3.0-draft')!
    const chessChampionIds = new Set(track.predictions.filter((row) => row.modelId === 'chess-0.3.0-draft').map((row) => row.id))
    const chessScored = track.evaluations.filter((row) => chessChampionIds.has(row.predictionId)).length
    expect(chessBoard.n).toBe(chessScored)
    expect(chessBoard.n).toBeGreaterThan(0)
    const chessCard = modelCard('chess-0-3-0-draft')!
    expect(measured(chessCard, 'Scored locked forecasts on the public track').counted).toBe(chessBoard.n)
    expect(measured(chessCard, 'Scored locked forecasts on the public track').logLoss).toBe(chessBoard.logLoss)
  })

  it('copies calibration challengers onto the live forecast cards and does not promote them', () => {
    const report = readJson('data/backtests/report-calibration.json') as {
      commit: string
      command: string
      generatedAt: string
      promoted: boolean
      sports: Array<{
        sport: 'cricket' | 'chess'
        evaluation: {
          methods: Array<{
            method: string
            n: number
            logLoss: number
            brier: number
            accuracy: number
            ece: number
            logLossGain: number | null
            meetsMargin: boolean | null
          }>
        }
      }>
    }
    expect(report.promoted).toBe(false)
    expect(report.command).toBe('npm run backtest:calibration')
    const labels: Record<string, string> = {
      champion: 'uncalibrated champion',
      platt: 'Platt scaling',
      isotonic: 'isotonic regression',
      temperature: 'temperature scaling',
    }
    for (const block of report.sports) {
      const slug = block.sport === 'cricket' ? 'cricket-0-2-0-draft' : 'chess-0-3-0-draft'
      const card = modelCard(slug)!
      const champion = block.evaluation.methods.find((method) => method.method === 'champion')!
      expect(card.limitations.some((line) => line.includes('None was promoted'))).toBe(true)
      for (const method of block.evaluation.methods) {
        const metric = measured(card, labels[method.method])
        expect(metric.unrounded).toBe(true)
        expect(metric.counted).toBe(method.n)
        expect(metric.logLoss).toBe(method.logLoss)
        expect(metric.brier).toBe(method.brier)
        expect(metric.accuracy).toBe(method.accuracy)
        expect(metric.ece).toBe(method.ece)
        expect(metric.meetsMargin).toBe(method.meetsMargin)
        expect(metric.source.file).toBe('data/backtests/report-calibration.json')
        expect(metric.source.commit).toBe(report.commit)
        expect(metric.source.command).toBe(report.command)
        expect(metric.source.date).toBe(report.generatedAt.slice(0, 10))
        if (method.method === 'champion') {
          expect(method.meetsMargin).toBeNull()
          continue
        }
        const gain = champion.logLoss - method.logLoss
        expect(method.logLossGain).toBe(gain)
        expect(method.meetsMargin).toBe(
          promotionAllowed({ improved: gain > 1e-9, heldOutCount: method.n, gain }),
        )
        expect(metric.logLossGain).toBe(gain)
      }
    }
  })

  it('reads the service backtest from the synthetic report and does not invent a real-match score', () => {
    const report = readJson('services/forecast/reports/backtest.json') as {
      generatedAt: string
      sports: Array<{ sport: number; model: string; metrics: { counted: number; logLoss: number; brier: number; accuracy: number } }>
    }
    const card = modelCard('baseline-glicko2')!
    const domain = readFileSync(path.join(root, 'services/forecast/src/BestOnThePlanet.Forecast.Core/Domain.cs'), 'utf8')
    const block = domain.match(/public enum Sport\s*\{([^}]+)\}/)!
    const sports = block[1].split(',').map((name) => name.trim().toLowerCase()).filter(Boolean)
    sports.forEach((sport, index) => {
      const row = report.sports.find((entry) => entry.sport === index && entry.model === 'baseline-glicko2')!
      const metric = measured(card, `Synthetic fixture, ${sport}`)
      expect(metric.logLoss).toBe(row.metrics.logLoss)
      expect(metric.brier).toBe(row.metrics.brier)
      expect(metric.counted).toBe(row.metrics.counted)
      expect(metric.accuracy).toBe(row.metrics.accuracy)
      expect(metric.source.date).toBe(report.generatedAt.slice(0, 10))
      expect(metric.source.detail.toLowerCase()).toContain('fictional')
    })
    const real = card.metrics.find((metric) => metric.label === 'Real matches')
    expect(real?.status).toBe('not_yet_measured')
  })

  it('requires every card field and refuses a measured metric without a source file', () => {
    for (const card of cards) {
      expect(card.name.length).toBeGreaterThan(0)
      expect(card.version.length).toBeGreaterThan(0)
      expect(card.intendedUse.length).toBeGreaterThan(0)
      expect(card.outOfScope.some((line) => line.includes('not for gambling'))).toBe(true)
      expect(card.inputs.length).toBeGreaterThan(0)
      expect(card.dataSources.length).toBeGreaterThan(0)
      expect(card.dataSources.every((source) => source.licence.length > 0 && source.usedFor.length > 0)).toBe(true)
      expect(card.window.length).toBeGreaterThan(0)
      expect(card.metrics.length).toBeGreaterThan(0)
      expect(card.limitations.length).toBeGreaterThan(0)
      expect(card.fairness.length).toBeGreaterThan(0)
      expect(card.versioning.length).toBeGreaterThan(0)
      expect(card.approval.length).toBeGreaterThan(0)
      for (const metric of card.metrics) {
        if (metric.status === 'not_yet_measured') {
          expect(metric.reason.length).toBeGreaterThan(0)
          expect(NOT_YET_MEASURED).toBe('not yet measured')
        } else {
          expect(Number.isFinite(metric.logLoss)).toBe(true)
          expect(Number.isFinite(metric.brier)).toBe(true)
          expect(Number.isFinite(metric.accuracy)).toBe(true)
          expect(metric.counted).toBeGreaterThan(0)
          expect(metric.source.command.length).toBeGreaterThan(0)
          expect(metric.source.commit).toMatch(/^[0-9a-f]{40}$/)
          expect(metric.source.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
          expect(existsSync(path.join(root, metric.source.file))).toBe(true)
        }
      }
    }
  })

  it('counts coverage from the datasets instead of typing the figures in', () => {
    const cricket = readJson('data/backtests/cricket.json') as {
      checkedOn: string
      notes: string[]
      licence: { credit: string }
      records: Array<{ cricketFormat?: string; scoreable?: boolean }>
    }
    const formats = { test: 0, odi: 0, t20: 0 }
    let scoreable = 0
    for (const row of cricket.records) {
      if (row.scoreable) scoreable += 1
      if (row.cricketFormat === 'test' || row.cricketFormat === 'odi' || row.cricketFormat === 't20') {
        formats[row.cricketFormat] += 1
      }
    }
    const card = modelCard(methodVersionSlug('cricket'))!
    const fairness = card.fairness.join('\n')
    expect(fairness).toContain(cricket.records.length.toLocaleString('en-GB'))
    expect(fairness).toContain(scoreable.toLocaleString('en-GB'))
    expect(fairness).toContain(`Test ${formats.test.toLocaleString('en-GB')}`)
    expect(fairness).toContain(`ODI ${formats.odi.toLocaleString('en-GB')}`)
    expect(fairness).toContain(`T20 ${formats.t20.toLocaleString('en-GB')}`)
    expect(fairness).toContain(cricket.checkedOn)
    expect(card.dataSources[0]?.licence).toContain(cricket.licence.credit)
    expect(readFileSync(path.join(root, 'src/lib/backtests/cricket.ts'), 'utf8')).toContain("!== 'male'")
    expect(fairness).toContain('gender is male')
    const mens = cricket.notes.find((note) => /men/i.test(note))!
    expect(fairness).toContain(mens)

    const chess = readJson('data/backtests/chess.json') as {
      checkedOn: string
      licence: { credit: string }
      records: Array<{ eventName?: string; sourceUrl?: string; outcome?: string; timeControl?: string }>
    }
    let womens = 0
    const events = new Set<string>()
    for (const row of chess.records) {
      if (isWomensChessRow(row)) {
        womens += 1
        if (row.eventName) events.add(row.eventName)
      }
    }
    const chessCard = modelCard(methodVersionSlug('chess'))!
    const chessText = chessCard.fairness.join('\n')
    expect(chessText).toContain(chess.records.length.toLocaleString('en-GB'))
    expect(chessText).toContain(womens.toLocaleString('en-GB'))
    expect(chessText).toContain(`${events.size.toLocaleString('en-GB')} events`)
    expect(chessText).toContain(chess.checkedOn)
    expect(chessCard.dataSources.some((source) => source.licence.includes(LICHESS_CREDIT.slice(0, 16)))).toBe(true)
    expect(chessCard.dataSources.some((source) => source.licence.includes(WIKIDATA_CREDIT))).toBe(true)
    const fide = readJson('data/official-ranks/fide-standard.json') as { activePlayers: number; listMonth: string }
    expect(chessCard.dataSources.some((source) => source.usedFor.includes(fide.activePlayers.toLocaleString('en-GB')))).toBe(true)
    expect(chessCard.dataSources.some((source) => source.usedFor.includes(fide.listMonth))).toBe(true)
  })

  it('leaves snooker, darts and Formula 1 unmeasured', () => {
    for (const sport of ['snooker', 'darts', 'formula-1'] as const) {
      const card = modelCard(methodVersionSlug(sport))!
      expect(card.publicOnSite).toBe(false)
      expect(card.metrics.every((metric) => metric.status === 'not_yet_measured')).toBe(true)
    }
  })

  it('links a method note only when the static export saves that route', () => {
    const routes = exportedSnapshotRoutes()
    for (const card of cards) {
      if (card.methodologyHref == null) continue
      expect(routes.has(card.methodologyHref), `${card.slug} -> ${card.methodologyHref}`).toBe(true)
    }
    for (const [sport, config] of Object.entries(methods)) {
      const card = modelCard(methodVersionSlug(sport, config.version))!
      const ownPage = `/methodology/${methodVersionSlug(sport, config.version)}`
      expect(card.methodologyHref).toBe(routes.has(ownPage) ? ownPage : null)
    }
  })

  it('pins each frozen source file by its git blob, which a shallow checkout can still hash', () => {
    const shallow = git('rev-parse --is-shallow-repository') === 'true'
    const frozen = new Set(Object.keys(FROZEN_BLOBS))
    for (const source of Object.values(SOURCE_COMMITS)) {
      if (!frozen.has(source.file)) continue
      expect(git(`hash-object -- ${source.file}`)).toBe(FROZEN_BLOBS[source.file])
      // A full clone can still check the recorded commit. CI cannot: depth 1
      // makes git log report the pull-request commit for every path.
      if (!shallow) {
        expect(git(`log -1 --format=%H -- ${source.file}`)).toBe(source.commit)
      }
    }
    expect(frozen.size).toBeGreaterThan(0)
  })
})

describe('risk register', () => {
  it('points every enforced control at a test that exists, and marks the rest as gaps', () => {
    expect(RISK_REGISTER.length).toBeGreaterThanOrEqual(6)
    const ids = RISK_REGISTER.map((row) => row.id)
    expect(ids).toEqual(
      expect.arrayContaining(['gambling-misuse', 'made-up-answers', 'prompt-injection', 'stale-data', 'fictional-data', 'personal-data']),
    )
    for (const row of RISK_REGISTER) {
      expect(row.risk.length).toBeGreaterThan(0)
      expect(row.control.length).toBeGreaterThan(0)
      if (row.enforcement === 'enforced') {
        expect(enforcedChecks(row).length).toBeGreaterThan(0)
        expect(row.gap).toBeUndefined()
      } else {
        expect(row.enforcement).toBe('gap')
        expect(row.gap && row.gap.length).toBeGreaterThan(0)
        expect(enforcedChecks(row)).toEqual([])
      }
      for (const check of row.checks) {
        const full = path.join(root, check.file)
        expect(existsSync(full), check.file).toBe(true)
        expect(readFileSync(full, 'utf8')).toContain(check.symbol)
        expect(testFileUrl(check.file)).toBe(`https://github.com/damonshetty/bestontheplanet/blob/main/${check.file}`)
      }
    }
  })

  it('the baked public forecast file does not contain synthetic fixture ids', () => {
    const text = readFileSync(path.join(root, 'src/lib/forecasts/public-data.json'), 'utf8')
    expect(text).not.toContain('chess-p01')
    expect(text).not.toContain('cricket-p01')
    expect(text).not.toContain('synthetic-fixture')
  })
})

describe('governance pages stay inside the guardrails', () => {
  const pages = [
    'src/lib/governance/model-cards.ts',
    'src/lib/governance/responsible-ai.ts',
    'src/lib/governance/risk-register.ts',
    'src/components/governance.tsx',
    'src/app/(frontend)/methodology/model-cards/page.tsx',
    'src/app/(frontend)/methodology/model-cards/[slug]/page.tsx',
    'src/app/(frontend)/methodology/responsible-ai/page.tsx',
    'src/app/(frontend)/methodology/page.tsx',
    'src/app/(frontend)/methodology/forecasting/page.tsx',
    'src/components/shell.tsx',
  ]

  it('uses no gambling wording outside the demonstration sentence', () => {
    const text = [
      ...stringsOf(modelCards()),
      ...stringsOf(RESPONSIBLE_AI_SECTIONS),
      ...stringsOf(RISK_REGISTER),
      ...pages.map((file) => readFileSync(path.join(root, file), 'utf8')),
    ].join('\n')
    const stripped = text.split(FORECAST_DISCLAIMER).join(' ')
    expect(stripped.match(BETTING_WORDS)).toBeNull()
  })

  it('keeps the new pages noindex without editing the allowlist', () => {
    expect(GOVERNANCE_INDEXABLE).toBe(false)
    expect(DEFAULT_INDEXABLE_PATHS).toEqual(['/', '/methodology', '/about'])
    expect(CORE_INDEXABLE_PATHS).not.toContain(RESPONSIBLE_AI_PATH)
    expect(CORE_INDEXABLE_PATHS).not.toContain(MODEL_CARDS_PATH)
    const env = { SITE_NOINDEX: 'allowlist' }
    for (const page of [RESPONSIBLE_AI_PATH, MODEL_CARDS_PATH, '/methodology/model-cards/cricket-form-v0-2-0-draft']) {
      expect(pathIsAllowlisted(page, env)).toBe(true)
      expect(siteRobots(GOVERNANCE_INDEXABLE, env, page)).toEqual({ index: false, follow: false })
    }
    for (const file of [
      'src/app/(frontend)/methodology/responsible-ai/page.tsx',
      'src/app/(frontend)/methodology/model-cards/page.tsx',
      'src/app/(frontend)/methodology/model-cards/[slug]/page.tsx',
    ]) {
      expect(readFileSync(path.join(root, file), 'utf8')).toContain('indexable: GOVERNANCE_INDEXABLE')
    }
  })

  it('carries the demonstration sentence on the card and responsible AI views', () => {
    const view = readFileSync(path.join(root, 'src/components/governance.tsx'), 'utf8')
    expect(view).toContain('<ForecastDisclaimer />')
    expect(FORECAST_DISCLAIMER).toContain('not betting advice')
  })
})
