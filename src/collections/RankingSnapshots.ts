import type { CollectionConfig } from 'payload'

import { anyone, authenticated } from './access'

export const RankingSnapshots: CollectionConfig = {
  slug: 'ranking-snapshots',
  labels: { singular: 'Ranking snapshot', plural: 'Ranking snapshots' },
  admin: {
    useAsTitle: 'title',
    group: 'Method',
    defaultColumns: ['title', 'kind', 'asOf', 'computedAt', 'containsDemoData'],
    description:
      'Written by the recompute job. Weekly snapshots and per-recompute snapshots are both stored. Do not edit the figures by hand.',
  },
  access: {
    read: anyone,
    create: authenticated,
    update: authenticated,
    delete: authenticated,
  },
  fields: [
    { name: 'title', type: 'text', required: true },
    { name: 'category', type: 'relationship', relationTo: 'categories', required: true },
    { name: 'methodologyVersion', type: 'relationship', relationTo: 'methodology-versions', required: true },
    { name: 'versionLabel', type: 'text', required: true },
    {
      name: 'kind',
      type: 'select',
      required: true,
      options: [
        { label: 'Recompute', value: 'recompute' },
        { label: 'Weekly', value: 'weekly' },
      ],
    },
    {
      name: 'asOf',
      type: 'date',
      required: true,
      admin: { date: { pickerAppearance: 'dayOnly' }, description: 'Results after this date are ignored.' },
    },
    { name: 'computedAt', type: 'date', required: true },
    { name: 'fingerprint', type: 'text', required: true, index: true },
    { name: 'containsDemoData', type: 'checkbox', defaultValue: false },
    { name: 'configSnapshot', type: 'json', required: true },
    { name: 'ranked', type: 'json', required: true },
    { name: 'provisional', type: 'json', required: true },
    { name: 'inactive', type: 'json', required: true },
    { name: 'summary', type: 'json' },
  ],
}
