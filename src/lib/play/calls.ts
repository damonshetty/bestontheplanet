import type { Payload } from 'payload'

import { db } from '../data'
import { inCallWindow, ukDateISO, ukWeekRange } from './clock'
import { engineFavourite } from './picks'
import type { CallFixture, CallOutcome } from './types'
import { ukDay } from '../format'

function dateOnly(value: unknown): string {
  if (value instanceof Date) return ukDay(value) ?? ''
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

function outcomesOf(value: unknown, names: Map<string, string>): CallOutcome[] {
  if (!value || typeof value !== 'object' || !('outcomes' in value)) return []
  const outcomes = (value as { outcomes?: unknown }).outcomes
  if (!Array.isArray(outcomes)) return []
  return outcomes.flatMap((outcome) => {
    if (!outcome || typeof outcome !== 'object') return []
    const id = (outcome as { id?: unknown }).id
    const probability = (outcome as { probability?: unknown }).probability
    if (typeof id !== 'string' || typeof probability !== 'number') return []
    return [{ id, label: names.get(id) ?? id, probability }]
  })
}

export type WeeklyCalls = {
  today: string
  demo: boolean
  current: CallFixture[]
  earlier: CallFixture[]
}

type Draft = CallFixture & { lockedAt: string }

/** Locked forecasts in the UK call window, plus a short list of earlier results so a saved call can be marked. */
export async function loadWeeklyCalls(payload?: Payload, today = ukDateISO()): Promise<WeeklyCalls> {
  const client = payload ?? (await db())
  const [predictions, evaluations, people] = await Promise.all([
    client.find({
      collection: 'predictions',
      where: { locked: { equals: true } },
      limit: 1000,
      depth: 1,
      pagination: false,
      overrideAccess: true,
    }),
    client.find({
      collection: 'prediction-evaluations',
      limit: 1000,
      depth: 0,
      pagination: false,
      overrideAccess: true,
    }),
    client.find({
      collection: 'people',
      limit: 1000,
      depth: 0,
      pagination: false,
      overrideAccess: true,
    }),
  ])
  const names = new Map(people.docs.map((person) => [person.personCode, person.name]))
  names.set('draw', 'Draw')
  const evaluationByPrediction = new Map(
    evaluations.docs.map((evaluation) => {
      const predictionId = typeof evaluation.prediction === 'object' ? evaluation.prediction.id : evaluation.prediction
      return [predictionId, evaluation] as const
    }),
  )
  const byFixture = new Map<number, Draft>()
  for (const prediction of predictions.docs) {
    if (prediction.locked === false) continue
    const fixture = prediction.fixture
    if (!fixture || typeof fixture !== 'object') continue
    const outcomes = outcomesOf(prediction.probabilities, names)
    if (outcomes.length < 2) continue
    const favourite = engineFavourite(outcomes)
    const evaluation = evaluationByPrediction.get(prediction.id)
    const actualId = evaluation && typeof evaluation.actualId === 'string' ? evaluation.actualId : null
    const startsOn = dateOnly(fixture.startsOn)
    const draft: Draft = {
      id: fixture.id,
      name: fixture.name,
      category: relationName(fixture.category),
      categorySlug: relationSlug(fixture.category),
      startsOn,
      weekKey: startsOn ? ukWeekRange(startsOn).key : '',
      isDemo: Boolean(fixture.isDemo) || Boolean(prediction.isDemo),
      replay: Boolean(prediction.replay),
      outcomes,
      enginePickId: favourite?.id ?? null,
      enginePickLabel: favourite?.label ?? null,
      engineProbability: favourite?.probability ?? null,
      actualId,
      actualLabel: actualId ? (names.get(actualId) ?? actualId) : null,
      lockedAt: dateOnly(prediction.lockedAt) || prediction.lockedAt || '',
    }
    const current = byFixture.get(fixture.id)
    if (!current) {
      byFixture.set(fixture.id, draft)
      continue
    }
    const sameState = (draft.actualId != null) === (current.actualId != null)
    const prefer = (draft.actualId != null && current.actualId == null) || (sameState && draft.lockedAt >= current.lockedAt)
    if (prefer) byFixture.set(fixture.id, draft)
  }
  const cards = [...byFixture.values()].sort((left, right) => left.startsOn.localeCompare(right.startsOn) || left.name.localeCompare(right.name))
  const current = cards.filter((card) => inCallWindow(card.startsOn, today))
  const earlier = cards
    .filter((card) => card.actualId != null && !current.some((item) => item.id === card.id))
    .sort((left, right) => right.startsOn.localeCompare(left.startsOn))
    .slice(0, 6)
  return {
    today,
    demo: [...current, ...earlier].some((card) => card.isDemo),
    current,
    earlier,
  }
}
