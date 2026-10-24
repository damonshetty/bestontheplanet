import type { CollectionConfig } from 'payload'

import { anyone, authenticated } from './access'

export const Sources: CollectionConfig = {
  slug: 'sources',
  admin: {
    useAsTitle: 'name',
    group: 'Catalogue',
    defaultColumns: ['name', 'licence', 'termsCheckedOn'],
    description:
      'Official and primary sources. Wikidata and similar references are leads, not a result, until a primary source confirms them.',
  },
  access: {
    read: anyone,
    create: authenticated,
    update: authenticated,
    delete: authenticated,
  },
  fields: [
    { name: 'name', type: 'text', required: true },
    { name: 'url', type: 'text', required: true },
    {
      name: 'licence',
      type: 'text',
      required: true,
      admin: { description: 'For example ODC-By, CC0, or all rights reserved.' },
    },
    { name: 'credit', type: 'textarea' },
    {
      name: 'role',
      type: 'select',
      required: true,
      defaultValue: 'primary',
      options: [
        { label: 'Primary or official', value: 'primary' },
        { label: 'Lead only', value: 'lead' },
        { label: 'Licensed feed', value: 'licensed' },
        { label: 'Demonstration', value: 'demonstration' },
      ],
    },
    {
      name: 'termsCheckedOn',
      type: 'date',
      admin: { date: { pickerAppearance: 'dayOnly' } },
    },
    { name: 'notes', type: 'textarea' },
  ],
}
