import type { CollectionConfig } from 'payload'

import { slugify } from '../lib/text'
import { authenticated, forecastReaders } from './access'

export const PredictionModels: CollectionConfig = {
  slug: 'prediction-models',
  labels: { singular: 'Prediction model', plural: 'Prediction models' },
  admin: {
    useAsTitle: 'name',
    group: 'Predictions',
    defaultColumns: ['name', 'versionLabel', 'role', 'category', 'isDemo'],
    description:
      'A forecast model version. The retune job adds a version only when it beats the champion on held-out results. Ranking methodology versions are not rewritten here.',
  },
  access: {
    read: forecastReaders,
    create: authenticated,
    update: authenticated,
    delete: authenticated,
  },
  fields: [
    { name: 'name', type: 'text', required: true },
    { name: 'slug', type: 'text', required: true, unique: true, index: true },
    { name: 'versionLabel', type: 'text', required: true },
    { name: 'category', type: 'relationship', relationTo: 'categories', required: true },
    { name: 'methodologyVersion', type: 'relationship', relationTo: 'methodology-versions' },
    {
      name: 'role',
      type: 'select',
      required: true,
      defaultValue: 'candidate',
      options: [
        { label: 'Champion', value: 'champion' },
        { label: 'Candidate', value: 'candidate' },
        { label: 'Retired', value: 'retired' },
      ],
    },
    {
      name: 'parameters',
      type: 'json',
      required: true,
      admin: { description: 'Scoring config used for this model, including K, half-life and the recent-weight factor.' },
    },
    { name: 'heldOut', type: 'json' },
    { name: 'notes', type: 'textarea' },
    { name: 'isDemo', type: 'checkbox', defaultValue: false },
  ],
  hooks: {
    beforeValidate: [
      ({ data }) => {
        if (!data) return data
        if (!data.slug && typeof data.name === 'string') data.slug = slugify(data.name)
        return data
      },
    ],
  },
}
