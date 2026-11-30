import type { CollectionConfig } from 'payload'

import { authenticated, forecastReaders } from './access'

export const PredictionEvaluations: CollectionConfig = {
  slug: 'prediction-evaluations',
  labels: { singular: 'Prediction evaluation', plural: 'Prediction evaluations' },
  admin: {
    useAsTitle: 'label',
    group: 'Predictions',
    defaultColumns: ['label', 'correct', 'brier', 'logLoss', 'bucket', 'isDemo'],
    description:
      'Written when a fixture’s results are verified. One evaluation per prediction. The prediction itself is not edited.',
  },
  access: {
    read: forecastReaders,
    create: authenticated,
    update: authenticated,
    delete: authenticated,
  },
  fields: [
    { name: 'label', type: 'text', required: true },
    { name: 'prediction', type: 'relationship', relationTo: 'predictions', required: true, unique: true, index: true },
    { name: 'model', type: 'relationship', relationTo: 'prediction-models', required: true, index: true },
    { name: 'fixture', type: 'relationship', relationTo: 'fixtures', required: true },
    { name: 'category', type: 'relationship', relationTo: 'categories', required: true },
    { name: 'evaluatedAt', type: 'date', required: true },
    { name: 'actualId', type: 'text', required: true },
    { name: 'brier', type: 'number', required: true },
    { name: 'logLoss', type: 'number', required: true },
    { name: 'correct', type: 'checkbox', defaultValue: false },
    { name: 'probabilityOfActual', type: 'number', required: true },
    { name: 'favouriteId', type: 'text' },
    { name: 'favouriteProbability', type: 'number' },
    { name: 'bucket', type: 'text', admin: { description: 'Calibration bin of the favourite’s probability, such as 0.6–0.7.' } },
    { name: 'isDemo', type: 'checkbox', defaultValue: false },
    { name: 'details', type: 'json' },
  ],
}
