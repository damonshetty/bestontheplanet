import type { CollectionAfterChangeHook, CollectionBeforeChangeHook, CollectionConfig } from 'payload'

import { evaluateEvent } from '../lib/predictions/persist'
import { authenticated, verifiedResultsOnly } from './access'

const labelResult: CollectionBeforeChangeHook = async ({ data, req }) => {
  if (!data) return data
  if (data.status === 'verified') {
    const second = typeof data.secondSourceUrl === 'string' ? data.secondSourceUrl.trim() : ''
    if (!second) {
      throw new Error(
        'A verified result needs a second source URL. Leave the status as pending until that check is done.',
      )
    }
  }
  if (!data.category && data.event) {
    const eventId = typeof data.event === 'object' && data.event ? data.event.id : data.event
    const event = await req.payload.findByID({
      collection: 'events',
      id: eventId,
      depth: 0,
      overrideAccess: true,
    })
    const category = event.category
    data.category = typeof category === 'object' && category ? category.id : category
  }
  try {
    const personId = typeof data.person === 'object' && data.person ? data.person.id : data.person
    const eventId = typeof data.event === 'object' && data.event ? data.event.id : data.event
    if (personId && eventId) {
      const person = await req.payload.findByID({
        collection: 'people',
        id: personId,
        depth: 0,
        overrideAccess: true,
      })
      const event = await req.payload.findByID({
        collection: 'events',
        id: eventId,
        depth: 0,
        overrideAccess: true,
      })
      data.label = `${person.name} at ${event.name} (${data.status ?? 'pending'})`
    }
  } catch {
    data.label = data.label || `Result (${data.status ?? 'pending'})`
  }
  return data
}

const evaluateWhenVerified: CollectionAfterChangeHook = async ({ doc, previousDoc, req }) => {
  if (doc.status !== 'verified' || previousDoc?.status === 'verified') return doc
  const event = doc.event
  const eventId = typeof event === 'object' && event ? event.id : event
  if (eventId == null) return doc
  await evaluateEvent(req.payload, eventId)
  return doc
}

function sourceUrl(value: unknown): true | string {
  if (typeof value !== 'string' || value.trim() === '') {
    return 'A source URL is required. Nothing is logged without a link to the source.'
  }
  try {
    const url = new URL(value)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return 'Use an http or https source URL.'
    return true
  } catch {
    return 'Enter a valid source URL.'
  }
}

export const Results: CollectionConfig = {
  slug: 'results',
  admin: {
    useAsTitle: 'label',
    group: 'Catalogue',
    defaultColumns: ['label', 'status', 'sourceUrl', 'checkedOn', 'isDemo'],
    description:
      'Log it here first. Paste the official source link. The result stays pending and is left out of the ranking until a second source is recorded and the status is set to verified.',
  },
  access: {
    read: verifiedResultsOnly,
    create: authenticated,
    update: authenticated,
    delete: authenticated,
  },
  fields: [
    {
      name: 'label',
      type: 'text',
      admin: { readOnly: true, description: 'Filled in when the result is saved.' },
    },
    { name: 'category', type: 'relationship', relationTo: 'categories' },
    { name: 'event', type: 'relationship', relationTo: 'events', required: true },
    { name: 'person', type: 'relationship', relationTo: 'people', required: true },
    {
      name: 'opponent',
      type: 'relationship',
      relationTo: 'people',
      admin: { description: 'Leave empty for a field finish such as a race. Set it for a head-to-head match.' },
    },
    {
      name: 'outcome',
      type: 'select',
      options: [
        { label: 'Win', value: 'win' },
        { label: 'Loss', value: 'loss' },
        { label: 'Draw', value: 'draw' },
      ],
    },
    { name: 'position', type: 'number', min: 1, admin: { description: '1 is first place.' } },
    {
      name: 'score',
      type: 'number',
      admin: {
        description: 'Optional category-specific figure. Higher means better. Leave blank when it was not published. Do not type zero for "unknown".',
      },
    },
    {
      name: 'officialPercentile',
      type: 'number',
      min: 0,
      max: 100,
      admin: {
        description: 'Optional 0–100 official-ranking percentile recorded with this result. Leave blank if you do not have one.',
      },
    },
    {
      name: 'sourceUrl',
      type: 'text',
      required: true,
      validate: sourceUrl,
      admin: { description: 'Required. The official or primary page this row was taken from.' },
    },
    {
      name: 'secondSourceUrl',
      type: 'text',
      validate: (value: unknown) => {
        if (value == null || value === '') return true
        return sourceUrl(value)
      },
      admin: { description: 'Required before the result can be verified and counted.' },
    },
    {
      name: 'checkedOn',
      type: 'date',
      required: true,
      admin: {
        date: { pickerAppearance: 'dayOnly' },
        description: 'The date this row was checked against the source.',
      },
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'pending',
      options: [
        { label: 'Pending — does not count', value: 'pending' },
        { label: 'Verified — counts', value: 'verified' },
        { label: 'Rejected — does not count', value: 'rejected' },
      ],
    },
    {
      name: 'margin',
      type: 'number',
      min: 0,
      admin: {
        description:
          'Optional positive margin in the sport’s unit: frame difference, leg difference, or contribution gap. Leave blank when it was not published.',
      },
    },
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
    beforeChange: [labelResult],
    afterChange: [evaluateWhenVerified],
  },
}
