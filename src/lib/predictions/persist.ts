import type { Payload } from 'payload'

import { parseScoringConfig } from '../scoring/config'
import type { ChessTimeControl, CricketFormat, CricketRole, EnginePerson, EngineResult, PersonStatus, ResultStatus, ScoringConfig } from '../scoring/types'
import { resolveEventActual } from './backtest'
import { dayBefore, forecastFixture } from './forecast'
import { scoreOutcomes } from './metrics'
import { shouldCreatePrediction } from './locking'
import { promotionAllowed, retuneParameters, withCandidate, type TuneCandidate } from './tune'

type Id = number

function idOf(value: unknown): Id | null {
  if (typeof value === 'number') return value
  if (typeof value === 'string' && /^\d+$/.test(value)) return Number(value)
  if (value && typeof value === 'object' && 'id' in value) {
    const id = (value as { id?: unknown }).id
    if (typeof id === 'number') return id
  }
  return null
}

function dateOnly(value: unknown): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  if (typeof value === 'string' && value.length >= 10) return value.slice(0, 10)
  throw new Error('A forecast row is missing a date.')
}

function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000
}

export type CategoryBundle = {
  id: Id
  slug: string
  name: string
  methodologyVersionId: Id | null
  config: ScoringConfig
  people: { id: Id; personCode: string; name: string; status: PersonStatus }[]
  enginePeople: EnginePerson[]
  results: EngineResult[]
  demo: boolean
}

export async function loadCategoryBundle(payload: Payload, categoryId: Id): Promise<CategoryBundle | null> {
  const category = await payload.findByID({ collection: 'categories', id: categoryId, depth: 0, overrideAccess: true })
  if (!category || category.kind === 'hub') return null
  const versionId = idOf(category.methodologyVersion)
  if (versionId == null) return null
  const version = await payload.findByID({
    collection: 'methodology-versions',
    id: versionId,
    depth: 0,
    overrideAccess: true,
  })
  const config = parseScoringConfig(version.config)
  const peopleResult = await payload.find({
    collection: 'people',
    where: { categories: { equals: category.id } },
    limit: 1000,
    depth: 0,
    pagination: false,
    overrideAccess: true,
  })
  const eventsResult = await payload.find({
    collection: 'events',
    where: { category: { equals: category.id } },
    limit: 1000,
    depth: 0,
    pagination: false,
    overrideAccess: true,
  })
  const events = new Map(eventsResult.docs.map((event) => [String(event.id), event]))
  const people = peopleResult.docs.map((person) => ({
    id: person.id,
    personCode: person.personCode,
    name: person.name,
    status: person.status as PersonStatus,
  }))
  const byId = new Map(people.map((person) => [person.id, person]))
  const resultsResult = await payload.find({
    collection: 'results',
    where: { category: { equals: category.id } },
    limit: 5000,
    depth: 0,
    pagination: false,
    overrideAccess: true,
  })
  const results: EngineResult[] = []
  for (const result of resultsResult.docs) {
    const person = byId.get(idOf(result.person) ?? -1)
    const event = events.get(String(idOf(result.event)))
    if (!person || !event?.startDate) continue
    const opponent = byId.get(idOf(result.opponent) ?? -1)
    const detail = result as typeof result & {
      margin?: number | null
      cricketFormat?: CricketFormat | null
      cricketRole?: CricketRole | null
      timeControl?: ChessTimeControl | null
    }
    results.push({
      id: String(result.id),
      personId: person.personCode,
      opponentId: opponent?.personCode ?? null,
      eventId: String(event.id),
      eventDate: dateOnly(event.startDate),
      eventTier: event.tier,
      position: result.position,
      score: result.score,
      outcome: result.outcome,
      officialPercentile: result.officialPercentile,
      margin: detail.margin,
      cricketFormat: detail.cricketFormat,
      cricketRole: detail.cricketRole,
      timeControl: detail.timeControl,
      status: result.status as ResultStatus,
      secondSourceUrl: result.secondSourceUrl,
    })
  }
  return {
    id: category.id,
    slug: category.slug,
    name: category.name,
    methodologyVersionId: versionId,
    config,
    people,
    enginePeople: people.map((person) => ({ id: person.personCode, status: person.status })),
    results,
    demo: people.some((person) => peopleResult.docs.find((doc) => doc.id === person.id)?.isDemo),
  }
}

function metricsJson(metrics: { counted: number; accuracy: number | null; brier: number | null; logLoss: number | null }, extra: Record<string, unknown>) {
  return {
    counted: metrics.counted,
    accuracy: metrics.accuracy,
    brier: metrics.brier,
    logLoss: metrics.logLoss,
    ...extra,
  }
}

export async function ensureChampionModels(payload: Payload): Promise<number> {
  const categories = await payload.find({
    collection: 'categories',
    where: { kind: { equals: 'ranking' } },
    limit: 100,
    depth: 0,
    pagination: false,
    overrideAccess: true,
  })
  let created = 0
  for (const category of categories.docs) {
    const bundle = await loadCategoryBundle(payload, category.id)
    if (!bundle) continue
    const existing = await payload.find({
      collection: 'prediction-models',
      where: { and: [{ category: { equals: category.id } }, { role: { equals: 'champion' } }] },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    if (existing.totalDocs > 0) continue
    const label = bundle.config.version
    await payload.create({
      collection: 'prediction-models',
      overrideAccess: true,
      data: {
        name: `${bundle.name} forecast`,
        slug: `${bundle.slug}-forecast-${label.replaceAll('.', '-')}`,
        versionLabel: label,
        category: bundle.id,
        methodologyVersion: bundle.methodologyVersionId,
        role: 'champion',
        parameters: bundle.config,
        isDemo: bundle.demo,
        notes:
          'Starting forecast. Parameters are the published draft, not a fitted claim. A later version is added only if it records a lower log loss on held-out results.',
      },
    })
    created += 1
  }
  return created
}

type Outcome = { id: string; probability: number }

export async function materialiseForecasts(payload: Payload): Promise<{ created: number; skipped: number }> {
  await ensureChampionModels(payload)
  const fixtures = await payload.find({
    collection: 'fixtures',
    where: { status: { not_equals: 'void' } },
    limit: 1000,
    depth: 0,
    pagination: false,
    overrideAccess: true,
  })
  const bundles = new Map<Id, CategoryBundle | null>()
  let created = 0
  let skipped = 0
  for (const fixture of fixtures.docs) {
    const categoryId = idOf(fixture.category)
    if (categoryId == null) {
      skipped += 1
      continue
    }
    if (!bundles.has(categoryId)) bundles.set(categoryId, await loadCategoryBundle(payload, categoryId))
    const bundle = bundles.get(categoryId)
    if (!bundle) {
      skipped += 1
      continue
    }
    const champions = await payload.find({
      collection: 'prediction-models',
      where: { and: [{ category: { equals: categoryId } }, { role: { equals: 'champion' } }] },
      limit: 5,
      depth: 0,
      overrideAccess: true,
    })
    for (const model of champions.docs) {
      const existing = await payload.find({
        collection: 'predictions',
        where: { and: [{ fixture: { equals: fixture.id } }, { model: { equals: model.id } }] },
        limit: 1,
        depth: 0,
        overrideAccess: true,
      })
      if (!shouldCreatePrediction(existing.docs[0] ?? null)) {
        skipped += 1
        continue
      }
      const config = parseScoringConfig(model.parameters)
      const entrants = (fixture.entrants ?? []).flatMap((entrant) => {
        const person = bundle.people.find((candidate) => candidate.id === idOf(entrant.person))
        if (!person) return []
        return [{ personId: person.personCode, side: entrant.side }]
      })
      if (entrants.length < 2) {
        skipped += 1
        continue
      }
      const startsOn = dateOnly(fixture.startsOn)
      const forecast = forecastFixture({
        config,
        people: bundle.enginePeople,
        results: bundle.results,
        startsOn,
        shape: fixture.shape,
        entrants,
        distance: fixture.distance,
        unit: fixture.scoreUnit,
        timeControl: fixture.timeControl,
      })
      const startMs = Date.parse(`${startsOn}T00:00:00.000Z`)
      const replay = Date.now() >= startMs
      const lockedAt = replay ? `${dayBefore(startsOn)}T18:00:00.000Z` : new Date().toISOString()
      await payload.create({
        collection: 'predictions',
        overrideAccess: true,
        data: {
          label: `${fixture.name} · ${model.versionLabel}`,
          fixture: fixture.id,
          model: model.id,
          category: categoryId,
          predictedAt: lockedAt,
          locked: true,
          lockedAt,
          probabilities: { outcomes: forecast.outcomes },
          predictedScore: forecast.predictedScore,
          ratingsUsed: forecast.ratings,
          replay,
          isDemo: Boolean(fixture.isDemo),
          notes: replay
            ? 'Replay. The probabilities use only results dated before this fixture, then the row is locked. It was not issued live. Demonstration rows are fictional.'
            : 'Locked before the start. Demonstration rows are fictional and are not a real fixture.',
        },
      })
      created += 1
    }
  }
  return { created, skipped }
}

export async function evaluateEvent(payload: Payload, eventId: Id | string): Promise<number> {
  const fixtures = await payload.find({
    collection: 'fixtures',
    where: { event: { equals: eventId } },
    limit: 20,
    depth: 0,
    pagination: false,
    overrideAccess: true,
  })
  if (fixtures.totalDocs === 0) return 0
  const results = await payload.find({
    collection: 'results',
    where: { event: { equals: eventId } },
    limit: 100,
    depth: 0,
    pagination: false,
    overrideAccess: true,
  })
  let written = 0
  for (const fixture of fixtures.docs) {
    const entrantIds = new Set((fixture.entrants ?? []).map((entrant) => idOf(entrant.person)))
    const relevant = results.docs.filter((result) => entrantIds.has(idOf(result.person)))
    if (relevant.length === 0 || relevant.some((result) => result.status !== 'verified' || !result.secondSourceUrl)) continue
    const categoryId = idOf(fixture.category)
    if (categoryId == null) continue
    const bundle = await loadCategoryBundle(payload, categoryId)
    if (!bundle) continue
    const eventKey = String(eventId)
    const engineRows = bundle.results.filter((result) => result.eventId === eventKey)
    const actual = resolveEventActual(engineRows)
    if (!actual) continue
    const predictions = await payload.find({
      collection: 'predictions',
      where: { fixture: { equals: fixture.id } },
      limit: 20,
      depth: 0,
      pagination: false,
      overrideAccess: true,
    })
    for (const prediction of predictions.docs) {
      const already = await payload.find({
        collection: 'prediction-evaluations',
        where: { prediction: { equals: prediction.id } },
        limit: 1,
        depth: 0,
        overrideAccess: true,
      })
      if (already.totalDocs > 0) continue
      const stored = prediction.probabilities as { outcomes?: Outcome[] } | null
      const outcomes = stored?.outcomes ?? []
      const scored = scoreOutcomes(outcomes, actual)
      if (!scored) continue
      const modelId = idOf(prediction.model)
      if (modelId == null) continue
      await payload.create({
        collection: 'prediction-evaluations',
        overrideAccess: true,
        data: {
          label: `${fixture.name} evaluation`,
          prediction: prediction.id,
          model: modelId,
          fixture: fixture.id,
          category: categoryId,
          evaluatedAt: new Date().toISOString(),
          actualId: actual,
          brier: round6(scored.brier),
          logLoss: round6(scored.logLoss),
          correct: scored.correct,
          probabilityOfActual: round6(scored.probabilityOfActual),
          favouriteId: scored.favouriteId,
          favouriteProbability: round6(scored.favouriteProbability),
          bucket: scored.bucket,
          isDemo: Boolean(fixture.isDemo),
          details: { outcomes, actualId: actual, replay: Boolean(prediction.replay) },
        },
      })
      written += 1
    }
    if (fixture.status !== 'completed') {
      await payload.update({
        collection: 'fixtures',
        id: fixture.id,
        overrideAccess: true,
        data: { status: 'completed' },
      })
    }
  }
  return written
}

export async function evaluateResolvedFixtures(payload: Payload): Promise<number> {
  const fixtures = await payload.find({
    collection: 'fixtures',
    where: { event: { exists: true } },
    limit: 1000,
    depth: 0,
    pagination: false,
    overrideAccess: true,
  })
  const seen = new Set<string>()
  let written = 0
  for (const fixture of fixtures.docs) {
    const eventId = idOf(fixture.event)
    if (eventId == null || seen.has(String(eventId))) continue
    seen.add(String(eventId))
    written += await evaluateEvent(payload, eventId)
  }
  return written
}

function nextLabel(current: string): string {
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(current)
  if (!match) return `${current}-next`
  const draft = current.includes('draft') ? '-draft' : ''
  return `${match[1]}.${match[2]}.${Number(match[3]) + 1}${draft}`
}

const TUNE_GRID = {
  kFactor: [16, 24, 32],
  decayHalfLifeMonths: [4, 6, 9],
  recentWeightFactor: [0.8, 1, 1.25],
}

export async function retuneChampions(payload: Payload): Promise<{ category: string; improved: boolean; summary: string }[]> {
  const champions = await payload.find({
    collection: 'prediction-models',
    where: { role: { equals: 'champion' } },
    limit: 50,
    depth: 0,
    pagination: false,
    overrideAccess: true,
  })
  const reports: { category: string; improved: boolean; summary: string }[] = []
  for (const champion of champions.docs) {
    const categoryId = idOf(champion.category)
    if (categoryId == null) continue
    const bundle = await loadCategoryBundle(payload, categoryId)
    if (!bundle) continue
    const config = parseScoringConfig(champion.parameters)
    const tuned = retuneParameters({
      config,
      people: bundle.enginePeople,
      results: bundle.results,
      grid: TUNE_GRID,
    })
    const heldOut = metricsJson(tuned.current.heldOut, {
      dates: tuned.heldOutDates,
      candidate: tuned.current.candidate,
      comparedWith: tuned.best.candidate,
      bestHeldOutLogLoss: tuned.best.heldOut.logLoss,
    })
    const heldOutCount = tuned.best.heldOut.counted
    const gain = (tuned.current.heldOut.logLoss ?? Number.POSITIVE_INFINITY) - (tuned.best.heldOut.logLoss ?? Number.POSITIVE_INFINITY)
    // A one-event wobble is not a new model. The gain has to clear 0.01 log loss on at least two held-out events.
    const material = promotionAllowed({ improved: tuned.improved, heldOutCount, gain })
    if (!material) {
      await payload.update({
        collection: 'prediction-models',
        id: champion.id,
        overrideAccess: true,
        data: { heldOut },
      })
      const reason = !tuned.improved
        ? 'was not beaten'
        : heldOutCount < 2
          ? `moved by ${gain.toFixed(3)} but the held-out set has ${heldOutCount} event`
          : `moved by only ${gain.toFixed(3)}, inside the 0.01 noise band`
      reports.push({
        category: bundle.slug,
        improved: false,
        summary: `${bundle.slug}: kept ${champion.versionLabel}. Held-out log loss ${formatLoss(tuned.current.heldOut.logLoss)} ${reason} (best candidate ${formatCandidate(tuned.best.candidate)} at ${formatLoss(tuned.best.heldOut.logLoss)}).`,
      })
      continue
    }
    const label = nextLabel(String(champion.versionLabel))
    const slug = `${bundle.slug}-forecast-${label.replaceAll('.', '-')}`
    const found = await payload.find({
      collection: 'prediction-models',
      where: { slug: { equals: slug } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    if (found.totalDocs > 0) {
      reports.push({ category: bundle.slug, improved: false, summary: `${bundle.slug}: ${label} already exists.` })
      continue
    }
    await payload.update({
      collection: 'prediction-models',
      id: champion.id,
      overrideAccess: true,
      data: { role: 'retired', heldOut },
    })
    const parameters = withCandidate(config, tuned.best.candidate as TuneCandidate)
    await payload.create({
      collection: 'prediction-models',
      overrideAccess: true,
      data: {
        name: `${bundle.name} forecast`,
        slug,
        versionLabel: label,
        category: bundle.id,
        methodologyVersion: bundle.methodologyVersionId,
        role: 'champion',
        parameters,
        heldOut: metricsJson(tuned.best.heldOut, { dates: tuned.heldOutDates, candidate: tuned.best.candidate }),
        isDemo: Boolean(champion.isDemo),
        notes: `Registered because held-out log loss ${formatLoss(tuned.best.heldOut.logLoss)} beat ${formatLoss(tuned.current.heldOut.logLoss)} for ${champion.versionLabel}. Train dates ${tuned.trainDates.join(', ') || 'none'}. Held-out dates ${tuned.heldOutDates.join(', ') || 'none'}. K ${tuned.best.candidate.kFactor}, half-life ${tuned.best.candidate.decayHalfLifeMonths} months, recent-weight factor ${tuned.best.candidate.recentWeightFactor}. This does not change the ranking methodology version, and it does not edit locked predictions.`,
      },
    })
    reports.push({
      category: bundle.slug,
      improved: true,
      summary: `${bundle.slug}: registered ${label} (K ${tuned.best.candidate.kFactor}, half-life ${tuned.best.candidate.decayHalfLifeMonths}, recent factor ${tuned.best.candidate.recentWeightFactor}). Held-out log loss ${formatLoss(tuned.best.heldOut.logLoss)} from ${formatLoss(tuned.current.heldOut.logLoss)}.`,
    })
  }
  return reports
}

function formatLoss(value: number | null): string {
  return value == null ? 'n/a' : value.toFixed(3)
}

function formatCandidate(candidate: TuneCandidate): string {
  return `K ${candidate.kFactor}, half-life ${candidate.decayHalfLifeMonths}, factor ${candidate.recentWeightFactor}`
}
