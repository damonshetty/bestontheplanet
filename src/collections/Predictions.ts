import type { CollectionBeforeChangeHook, CollectionConfig } from 'payload'

import { assertUnlockedUpdate } from '../lib/predictions/locking'
import { authenticated, forecastReaders } from './access'

const guardLocked: CollectionBeforeChangeHook = async ({ data, originalDoc, operation, req }) => {
  if (!data) return data
  if (operation === 'update' && originalDoc) {
    assertUnlockedUpdate(originalDoc as unknown as Record<string, unknown>, data as Record<string, unknown>)
  }
  if (operation === 'create' && data.fixture && data.model) {
    const fixtureId = typeof data.fixture === 'object' && data.fixture ? data.fixture.id : data.fixture
    const modelId = typeof data.model === 'object' && data.model ? data.model.id : data.model
    const existing = await req.payload.find({
      collection: 'predictions',
      where: { and: [{ fixture: { equals: fixtureId } }, { model: { equals: modelId } }] },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    if (existing.totalDocs > 0) {
      throw new Error('That fixture already has a prediction for this model. A stored prediction is not replaced.')
    }
  }
  if (data.locked && !data.lockedAt) data.lockedAt = new Date().toISOString()
  return data
}

export const Predictions: CollectionConfig = {
  slug: 'predictions',
  admin: {
    useAsTitle: 'label',
    group: 'Predictions',
    defaultColumns: ['label', 'model', 'locked', 'lockedAt', 'isDemo'],
    description:
      'A locked prediction is frozen. Edit notes if you must, not the probabilities, the score, the ratings or the model. The public page reads these rows.',
  },
  access: {
    read: forecastReaders,
    create: authenticated,
    update: authenticated,
    delete: authenticated,
  },
  fields: [
    { name: 'label', type: 'text', required: true },
    { name: 'fixture', type: 'relationship', relationTo: 'fixtures', required: true, index: true },
    { name: 'model', type: 'relationship', relationTo: 'prediction-models', required: true, index: true },
    { name: 'category', type: 'relationship', relationTo: 'categories', required: true },
    { name: 'predictedAt', type: 'date', required: true },
    {
      name: 'locked',
      type: 'checkbox',
      defaultValue: true,
      admin: { description: 'Locked rows refuse changes to the forecast. Lock before the fixture starts.' },
    },
    { name: 'lockedAt', type: 'date' },
    { name: 'probabilities', type: 'json', required: true },
    { name: 'predictedScore', type: 'json' },
    { name: 'ratingsUsed', type: 'json' },
    { name: 'replay', type: 'checkbox', defaultValue: false, admin: { description: 'A replay was built from earlier results. It was not issued live.' } },
    { name: 'isDemo', type: 'checkbox', defaultValue: false },
    { name: 'notes', type: 'textarea' },
  ],
  hooks: {
    beforeChange: [guardLocked],
  },
}
