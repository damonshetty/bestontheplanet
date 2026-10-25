import { randomBytes } from 'node:crypto'

import type { CollectionConfig } from 'payload'

import { fold, slugify } from '../lib/text'
import { anyone, authenticated } from './access'

export const People: CollectionConfig = {
  slug: 'people',
  admin: {
    useAsTitle: 'name',
    group: 'Catalogue',
    defaultColumns: ['name', 'personCode', 'status', 'nationality', 'isDemo'],
    description:
      'Each person has an ID that is never reused. Aliases cover accents, nicknames and other spellings. The public site shows active, inactive or retired, and does not guess at a cause.',
  },
  access: {
    read: anyone,
    create: authenticated,
    update: authenticated,
    delete: authenticated,
  },
  fields: [
    {
      name: 'personCode',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      admin: { description: 'Stable ID, independent of the display name. Leave blank to generate one.' },
    },
    { name: 'name', type: 'text', required: true },
    { name: 'slug', type: 'text', required: true, unique: true, index: true },
    {
      name: 'aliases',
      type: 'array',
      labels: { singular: 'Alias', plural: 'Aliases' },
      fields: [{ name: 'alias', type: 'text', required: true }],
      admin: {
        description:
          'Nicknames, former names and other spellings. Public search matches these, including typos and missing accents.',
      },
    },
    { name: 'nationality', type: 'text' },
    {
      name: 'bornOn',
      type: 'date',
      admin: {
        date: { pickerAppearance: 'dayOnly' },
        description:
          'Optional. Powers the public age-band filter. The site shows an age band, not the full date of birth.',
      },
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'active',
      options: [
        { label: 'Active', value: 'active' },
        { label: 'Inactive', value: 'inactive' },
        { label: 'Retired', value: 'retired' },
      ],
    },
    {
      name: 'wikidataQid',
      type: 'text',
      index: true,
      validate: (value: unknown) => {
        if (value == null || value === '') return true
        return typeof value === 'string' && /^Q\d+$/.test(value) ? true : 'Use a Wikidata QID such as Q42.'
      },
    },
    {
      name: 'categories',
      type: 'relationship',
      relationTo: 'categories',
      hasMany: true,
    },
    { name: 'summary', type: 'textarea' },
    {
      name: 'isDemo',
      type: 'checkbox',
      defaultValue: false,
      admin: { description: 'Fictional demonstration record. Removed by npm run clear-demo.' },
    },
    {
      name: 'searchText',
      type: 'text',
      index: true,
      admin: { readOnly: true, description: 'Accent-folded name and aliases, used by search.' },
    },
  ],
  hooks: {
    beforeValidate: [
      ({ data }) => {
        if (!data) return data
        if (!data.personCode) data.personCode = `BOTP-${randomBytes(6).toString('hex').toUpperCase()}`
        if (!data.slug && typeof data.name === 'string') data.slug = slugify(data.name)
        const aliases = Array.isArray(data.aliases)
          ? data.aliases
              .map((entry) => (entry && typeof entry === 'object' && 'alias' in entry ? String(entry.alias) : ''))
              .filter(Boolean)
          : []
        const parts = [data.name, data.personCode, data.nationality, ...aliases].filter(
          (part) => typeof part === 'string' && part.trim() !== '',
        ) as string[]
        data.searchText = fold(parts.join(' '))
        return data
      },
    ],
  },
}
