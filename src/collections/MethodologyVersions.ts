import type { CollectionConfig } from 'payload'

import { parseScoringConfig } from '../lib/scoring/config'
import { slugify } from '../lib/text'
import { anyone, authenticated } from './access'

export const MethodologyVersions: CollectionConfig = {
  slug: 'methodology-versions',
  labels: { singular: 'Methodology version', plural: 'Methodology versions' },
  admin: {
    useAsTitle: 'name',
    group: 'Method',
    defaultColumns: ['name', 'versionLabel', 'status', 'category'],
    description:
      'A recompute runs the config stored on the version, so the same version and the same verified results always produce the same ranking. Editing weights means a new version and a changelog entry.',
  },
  access: {
    read: anyone,
    create: authenticated,
    update: authenticated,
    delete: authenticated,
  },
  fields: [
    { name: 'name', type: 'text', required: true },
    { name: 'slug', type: 'text', required: true, unique: true, index: true },
    { name: 'versionLabel', type: 'text', required: true },
    { name: 'category', type: 'relationship', relationTo: 'categories', required: true },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'draft',
      options: [
        { label: 'Draft', value: 'draft' },
        { label: 'Approved', value: 'approved' },
        { label: 'Published', value: 'published' },
        { label: 'Retired', value: 'retired' },
      ],
    },
    { name: 'summary', type: 'textarea', required: true },
    {
      name: 'changelog',
      type: 'array',
      fields: [
        {
          name: 'date',
          type: 'date',
          required: true,
          admin: { date: { pickerAppearance: 'dayOnly' } },
        },
        { name: 'note', type: 'textarea', required: true },
      ],
    },
    {
      name: 'config',
      type: 'json',
      required: true,
      validate: (value: unknown) => {
        try {
          parseScoringConfig(value)
          return true
        } catch (error) {
          return error instanceof Error ? error.message : 'Invalid scoring config.'
        }
      },
    },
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
