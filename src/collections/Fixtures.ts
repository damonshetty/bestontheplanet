import type { CollectionConfig } from 'payload'

import { slugify } from '../lib/text'
import { authenticated, forecastReaders } from './access'

export const Fixtures: CollectionConfig = {
  slug: 'fixtures',
  admin: {
    useAsTitle: 'name',
    group: 'Predictions',
    defaultColumns: ['name', 'category', 'startsOn', 'status', 'isDemo'],
    description:
      'A fixture the forecast can lock a prediction against. Demonstration rows are fictional. Linking an event lets a verified result evaluate the prediction.',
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
    { name: 'category', type: 'relationship', relationTo: 'categories', required: true },
    {
      name: 'event',
      type: 'relationship',
      relationTo: 'events',
      admin: { description: 'Set this when the fixture is a logged event. Leave it empty for a fixture that has not been played.' },
    },
    {
      name: 'startsOn',
      type: 'date',
      required: true,
      admin: { date: { pickerAppearance: 'dayOnly' } },
    },
    {
      name: 'shape',
      type: 'select',
      required: true,
      options: [
        { label: 'Head to head', value: 'head-to-head' },
        { label: 'Field', value: 'field' },
      ],
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'scheduled',
      options: [
        { label: 'Scheduled', value: 'scheduled' },
        { label: 'Completed', value: 'completed' },
        { label: 'Void', value: 'void' },
      ],
    },
    {
      name: 'entrants',
      type: 'array',
      required: true,
      minRows: 2,
      fields: [
        { name: 'person', type: 'relationship', relationTo: 'people', required: true },
        {
          name: 'side',
          type: 'select',
          options: [
            { label: 'A', value: 'a' },
            { label: 'B', value: 'b' },
          ],
        },
      ],
    },
    {
      name: 'distance',
      type: 'number',
      min: 2,
      admin: { description: 'Race-to distance for a predicted frame or leg score. Leave blank when there is no such score.' },
    },
    { name: 'scoreUnit', type: 'text' },
    {
      name: 'cricketFormat',
      type: 'select',
      options: [
        { label: 'Test', value: 'test' },
        { label: 'ODI', value: 'odi' },
        { label: 'T20', value: 't20' },
      ],
    },
    {
      name: 'cricketRole',
      type: 'select',
      options: [
        { label: 'Batting', value: 'batting' },
        { label: 'Bowling', value: 'bowling' },
        { label: 'Keeping', value: 'keeping' },
        { label: 'All-round', value: 'all-round' },
      ],
    },
    {
      name: 'timeControl',
      type: 'select',
      options: [
        { label: 'Classical', value: 'classical' },
        { label: 'Rapid', value: 'rapid' },
        { label: 'Blitz', value: 'blitz' },
        { label: 'Bullet', value: 'bullet' },
      ],
    },
    { name: 'isDemo', type: 'checkbox', defaultValue: false },
    { name: 'notes', type: 'textarea' },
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
