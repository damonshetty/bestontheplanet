import type { CollectionConfig } from 'payload'

import { slugify } from '../lib/text'
import { anyone, authenticated } from './access'
import { ukDay } from '../lib/format'

export const Events: CollectionConfig = {
  slug: 'events',
  admin: {
    useAsTitle: 'name',
    group: 'Catalogue',
    defaultColumns: ['name', 'category', 'startDate', 'tier', 'isDemo'],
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
    { name: 'category', type: 'relationship', relationTo: 'categories', required: true },
    {
      name: 'startDate',
      type: 'date',
      required: true,
      admin: { date: { pickerAppearance: 'dayOnly' } },
    },
    {
      name: 'tier',
      type: 'number',
      required: true,
      min: 1,
      max: 5,
      admin: { description: '1 is the lowest tier and 5 is the highest. Draft labels live on the methodology version.' },
    },
    {
      name: 'isDemo',
      type: 'checkbox',
      defaultValue: false,
    },
    { name: 'notes', type: 'textarea' },
  ],
  hooks: {
    beforeValidate: [
      ({ data }) => {
        if (!data) return data
        if (!data.slug && typeof data.name === 'string') {
          const date = typeof data.startDate === 'string' ? (ukDay(data.startDate) ?? '') : ''
          data.slug = slugify(`${data.name} ${date}`)
        }
        return data
      },
    ],
  },
}
