import { db } from '../data'
import type { CalibrationBucket } from './metrics'
import { calibrationBuckets } from './metrics'
import { ukDay } from '../format'

export type Band = { person: string; rating: number | null; deviation: number | null; low: number | null; high: number | null }

export type ForecastCard = {
  id: number
  fixture: string
  category: string
  categorySlug: string
  startsOn: string
  model: string
  replay: boolean
  outcomes: { label: string; probability: number }[]
  score: string | null
  bands: Band[]
  actual: string | null
  correct: boolean | null
  brier: number | null
  logLoss: number | null
}

export type ModelLine = {
  category: string
  name: string
  version: string
  role: string
  n: number
  accuracy: number | null
  brier: number | null
  logLoss: number | null
  heldOut: string | null
}

export type PredictionBoard = {
  demo: boolean
  upcoming: ForecastCard[]
  resolved: ForecastCard[]
  models: ModelLine[]
  calibration: CalibrationBucket[]
  totals: { n: number; accuracy: number | null; brier: number | null; logLoss: number | null }
}

function dateOnly(value: unknown): string {
  if (typeof value === 'string') return ukDay(value) ?? ''
  return ''
}

function relationName(value: unknown): string {
  if (value && typeof value === 'object' && 'name' in value && typeof value.name === 'string') return value.name
  return ''
}

function relationSlug(value: unknown): string {
  if (value && typeof value === 'object' && 'slug' in value && typeof value.slug === 'string') return value.slug
  return ''
}

type Outcome = { id: string; probability: number }

function outcomesOf(value: unknown): Outcome[] {
  if (!value || typeof value !== 'object' || !('outcomes' in value)) return []
  const outcomes = (value as { outcomes?: unknown }).outcomes
  if (!Array.isArray(outcomes)) return []
  return outcomes.flatMap((outcome) => {
    if (!outcome || typeof outcome !== 'object') return []
    const id = (outcome as { id?: unknown }).id
    const probability = (outcome as { probability?: unknown }).probability
    if (typeof id !== 'string' || typeof probability !== 'number') return []
    return [{ id, probability }]
  })
}

function describeScore(value: unknown, names: Map<string, string>): string | null {
  if (!value || typeof value !== 'object') return null
  const record = value as { unit?: unknown; order?: unknown; favourite?: unknown; note?: unknown; a?: unknown; b?: unknown }
  if (Array.isArray(record.order)) {
    const places = record.order.flatMap((entry) => {
      if (!entry || typeof entry !== 'object') return []
      const personId = (entry as { personId?: unknown }).personId
      const place = (entry as { place?: unknown }).place
      if (typeof personId !== 'string' || typeof place !== 'number') return []
      return [`${place}. ${names.get(personId) ?? personId}`]
    })
    return places.join(', ')
  }
  if (typeof record.a === 'string' && typeof record.b === 'string') return `${record.a}–${record.b}`
  const unit = typeof record.unit === 'string' ? record.unit : 'score'
  const favourite = typeof record.favourite === 'string' ? (names.get(record.favourite) ?? record.favourite) : null
  const numbers = Object.entries(record).flatMap(([key, entry]) => {
    if (key === 'unit' || key === 'note' || key === 'favourite' || key === 'order') return []
    if (typeof entry !== 'number') return []
    return [`${names.get(key) ?? key} ${entry}`]
  })
  if (numbers.length > 0) return `${numbers.join(', ')} ${unit}${favourite ? ` · favourite ${favourite}` : ''}`
  return null
}

export async function getPredictionBoard(): Promise<PredictionBoard> {
  const payload = await db()
  const [fixtures, predictions, evaluations, models, people] = await Promise.all([
    payload.find({ collection: 'fixtures', limit: 500, depth: 1, pagination: false, overrideAccess: true, sort: 'startsOn' }),
    payload.find({ collection: 'predictions', limit: 1000, depth: 1, pagination: false, overrideAccess: true }),
    payload.find({ collection: 'prediction-evaluations', limit: 1000, depth: 0, pagination: false, overrideAccess: true }),
    payload.find({ collection: 'prediction-models', limit: 100, depth: 1, pagination: false, overrideAccess: true }),
    payload.find({ collection: 'people', limit: 500, depth: 0, pagination: false, overrideAccess: true }),
  ])
  const names = new Map(people.docs.map((person) => [person.personCode, person.name]))
  names.set('draw', 'Draw')
  const fixtureById = new Map(fixtures.docs.map((fixture) => [fixture.id, fixture]))
  const evaluationByPrediction = new Map(evaluations.docs.map((evaluation) => {
    const predictionId = typeof evaluation.prediction === 'object' && evaluation.prediction ? evaluation.prediction.id : evaluation.prediction
    return [predictionId, evaluation] as const
  }))

  const cards: ForecastCard[] = []
  for (const prediction of predictions.docs) {
    const fixtureId = typeof prediction.fixture === 'object' && prediction.fixture ? prediction.fixture.id : prediction.fixture
    const fixture = typeof fixtureId === 'number' ? fixtureById.get(fixtureId) : undefined
    if (!fixture) continue
    const model = prediction.model
    const modelName = model && typeof model === 'object' ? `${relationName(model)} ${'versionLabel' in model ? String(model.versionLabel) : ''}` : 'Model'
    const evaluation = evaluationByPrediction.get(prediction.id)
    const outcomes = outcomesOf(prediction.probabilities).map((outcome) => ({
      label: names.get(outcome.id) ?? outcome.id,
      probability: outcome.probability,
    }))
    const ratings = Array.isArray(prediction.ratingsUsed) ? prediction.ratingsUsed : []
    const bands: Band[] = ratings.flatMap((rating) => {
      if (!rating || typeof rating !== 'object') return []
      const personId = (rating as { personId?: unknown }).personId
      if (typeof personId !== 'string') return []
      const point = (rating as { rating?: unknown }).rating
      const deviation = (rating as { deviation?: unknown }).deviation
      const low = (rating as { low?: unknown }).low
      const high = (rating as { high?: unknown }).high
      return [{
        person: names.get(personId) ?? personId,
        rating: typeof point === 'number' ? point : null,
        deviation: typeof deviation === 'number' ? deviation : null,
        low: typeof low === 'number' ? low : null,
        high: typeof high === 'number' ? high : null,
      }]
    })
    const actualCode = evaluation && typeof evaluation.actualId === 'string' ? evaluation.actualId : null
    cards.push({
      id: prediction.id,
      fixture: fixture.name,
      category: relationName(fixture.category),
      categorySlug: relationSlug(fixture.category),
      startsOn: dateOnly(fixture.startsOn),
      model: modelName.trim(),
      replay: Boolean(prediction.replay),
      outcomes,
      score: describeScore(prediction.predictedScore, names),
      bands,
      actual: actualCode ? (names.get(actualCode) ?? actualCode) : null,
      correct: evaluation ? Boolean(evaluation.correct) : null,
      brier: evaluation?.brier ?? null,
      logLoss: evaluation?.logLoss ?? null,
    })
  }

  const modelLines: ModelLine[] = models.docs.map((model) => {
    const rows = evaluations.docs.filter((evaluation) => {
      const modelId = typeof evaluation.model === 'object' && evaluation.model ? evaluation.model.id : evaluation.model
      return modelId === model.id
    })
    const n = rows.length
    const held = model.heldOut as { counted?: unknown; logLoss?: unknown; dates?: unknown } | null
    const heldCount = held && typeof held.counted === 'number' ? held.counted : null
    const heldOut =
      held && typeof held.logLoss === 'number'
        ? `Held-out log loss ${held.logLoss.toFixed(3)} on ${heldCount ?? '?'} event${heldCount === 1 ? '' : 's'}`
        : null
    return {
      category: relationName(model.category),
      name: model.name,
      version: model.versionLabel,
      role: model.role,
      n,
      accuracy: n === 0 ? null : rows.filter((row) => row.correct).length / n,
      brier: n === 0 ? null : rows.reduce((sum, row) => sum + (row.brier ?? 0), 0) / n,
      logLoss: n === 0 ? null : rows.reduce((sum, row) => sum + (row.logLoss ?? 0), 0) / n,
      heldOut,
    }
  })
  modelLines.sort((a, b) => a.category.localeCompare(b.category) || a.version.localeCompare(b.version))

  const resolved = cards.filter((card) => card.actual != null).sort((a, b) => b.startsOn.localeCompare(a.startsOn) || a.fixture.localeCompare(b.fixture))
  const upcoming = cards.filter((card) => card.actual == null).sort((a, b) => a.startsOn.localeCompare(b.startsOn) || a.fixture.localeCompare(b.fixture))
  const n = resolved.length
  const calibration = calibrationBuckets(
    resolved.flatMap((card) => {
      const favourite = [...card.outcomes].sort((a, b) => b.probability - a.probability)[0]
      if (!favourite || card.correct == null) return []
      return [{ predicted: favourite.probability, hit: card.correct ? 1 : 0 }]
    }),
  )
  return {
    demo: fixtures.docs.some((fixture) => fixture.isDemo) || cards.length === 0,
    upcoming,
    resolved,
    models: modelLines,
    calibration: calibration.filter((bucket) => bucket.count > 0),
    totals: {
      n,
      accuracy: n === 0 ? null : resolved.filter((card) => card.correct).length / n,
      brier: n === 0 ? null : resolved.reduce((sum, card) => sum + (card.brier ?? 0), 0) / n,
      logLoss: n === 0 ? null : resolved.reduce((sum, card) => sum + (card.logLoss ?? 0), 0) / n,
    },
  }
}
