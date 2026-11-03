import type { CollectionConfig } from 'payload'

import { authenticated } from './access'

/** Public "propose a category" intake. Moderated; nothing here creates a category on its own. */
export const CategoryProposals: CollectionConfig = {
  slug: 'category-proposals',
  admin: {
    useAsTitle: 'name',
    group: 'Contributors',
    defaultColumns: ['name', 'status', 'contributorName', 'createdAt'],
    description: 'Proposed categories. Accepting one does not create it: a person sets it up as a draft category and reviews the config.',
  },
  access: { read: authenticated, create: authenticated, update: authenticated, delete: authenticated },
  fields: [
    { name: 'name', type: 'text', required: true },
    { name: 'parentHint', type: 'text', admin: { description: 'Where the proposer thinks it fits, e.g. Racket sports.' } },
    { name: 'whyRankable', type: 'textarea', required: true },
    { name: 'officialSources', type: 'json', required: true, admin: { description: 'Each link with its kind: known-official (a recognised body or record keeper) or other-check (check it is official, or the subject\'s own site).' } },
    { name: 'exampleConfig', type: 'json', required: true, admin: { description: 'Parsed by the scoring engine when sent. Always stored as a draft.' } },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'queued',
      options: [
        { label: 'Queued, not checked', value: 'queued' },
        { label: 'Accepted for a draft category', value: 'accepted' },
        { label: 'Rejected', value: 'rejected' },
      ],
    },
    { name: 'moderatorNote', type: 'textarea' },
    { name: 'contributorName', type: 'text', required: true },
    { name: 'contributorKey', type: 'text', required: true, index: true, admin: { readOnly: true } },
    { name: 'adultConfirmed', type: 'checkbox', required: true, admin: { readOnly: true } },
    { name: 'ipHash', type: 'text', index: true, admin: { readOnly: true } },
  ],
  hooks: {
    beforeChange: [({ data, operation }) => (operation === 'create' ? { ...data, status: 'queued' } : data)],
  },
}
