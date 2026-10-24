import type { CollectionConfig } from 'payload'

import { parseScoringConfig } from '../lib/scoring/config'
import { slugify } from '../lib/text'
import { anyone, authenticated } from './access'

export const Categories: CollectionConfig = {
  slug: 'categories',
  admin: {
    useAsTitle: 'name',
    group: 'Catalogue',
    defaultColumns: ['name', 'slug', 'kind', 'objectivity', 'status'],
    description:
      'Add a sport or field here. A ranking category points at a methodology version. The recompute job uses that version, not unsaved edits, so a change of weights is a new version.',
  },
  access: {
    read: anyone,
    create: authenticated,
    update: authenticated,
    delete: authenticated,
  },
  fields: [
    { name: 'name', type: 'text', required: true },
    {
      name: 'slug',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      admin: { description: 'Used in the URL, for example snooker.' },
    },
    {
      name: 'kind',
      type: 'select',
      required: true,
      defaultValue: 'ranking',
      options: [
        { label: 'Hub (no ranking of its own)', value: 'hub' },
        { label: 'Ranking', value: 'ranking' },
      ],
    },
    {
      name: 'parent',
      type: 'relationship',
      relationTo: 'categories',
      admin: { description: 'Parent hub, for example Sports, or Cue sports under Sports.' },
    },
    {
      name: 'objectivity',
      type: 'select',
      options: [
        { label: 'High', value: 'high' },
        { label: 'Medium', value: 'medium' },
        { label: 'Low', value: 'low' },
      ],
    },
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
    {
      name: 'phase',
      type: 'select',
      options: [
        { label: 'Launch', value: 'launch' },
        { label: 'Launch option', value: 'launch-option' },
        { label: 'Later', value: 'later' },
      ],
    },
    { name: 'summary', type: 'textarea', required: true },
    {
      name: 'windowMonths',
      type: 'number',
      min: 1,
      admin: { description: 'Rolling window. Draft default for the launch sports is 12 months.' },
    },
    {
      name: 'decayHalfLifeMonths',
      type: 'number',
      min: 0.1,
      admin: { description: 'A result loses half its weight after this many months.' },
    },
    {
      name: 'minActivity',
      type: 'number',
      min: 0,
      admin: { description: 'Verified results required inside the window. Fewer than this is provisional.' },
    },
    {
      name: 'methodologyVersion',
      type: 'relationship',
      relationTo: 'methodology-versions',
    },
    {
      name: 'scoringConfig',
      type: 'json',
      admin: {
        description:
          'Inputs and weights. Marked draft until approved. The linked methodology version is what a recompute actually runs.',
      },
      validate: (value: unknown, { siblingData }) => {
        const kind = (siblingData as { kind?: string } | undefined)?.kind
        if (value == null || value === '') {
          return kind === 'ranking' ? 'A ranking category needs a scoring config.' : true
        }
        try {
          parseScoringConfig(value)
          return true
        } catch (error) {
          return error instanceof Error ? error.message : 'Invalid scoring config.'
        }
      },
    },
    {
      name: 'approvedSources',
      type: 'relationship',
      relationTo: 'sources',
      hasMany: true,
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
