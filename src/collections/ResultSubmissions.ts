import type { CollectionConfig } from 'payload'

import { authenticated } from './access'

/**
 * Public "log a result" intake. Every row starts in the queue and is checked by a moderator
 * before anyone turns it into a Result (which is itself pending until a second source is added).
 * Nothing here is ever shown publicly or counted on its own.
 */
export const ResultSubmissions: CollectionConfig = {
  slug: 'result-submissions',
  labels: { singular: 'Result submission', plural: 'Result submissions' },
  admin: {
    useAsTitle: 'eventName',
    group: 'Contributors',
    defaultColumns: ['eventName', 'category', 'eventDate', 'status', 'contributorName', 'createdAt'],
    description: 'Results sent by the public. All are moderated. Accepting one here does not publish it: add it as a Result (pending) and verify it there.',
  },
  access: {
    read: authenticated,
    create: authenticated,
    update: authenticated,
    delete: authenticated,
  },
  fields: [
    { name: 'category', type: 'relationship', relationTo: 'categories', required: true },
    { name: 'eventName', type: 'text', required: true },
    { name: 'eventDate', type: 'date', required: true, admin: { date: { pickerAppearance: 'dayOnly' } } },
    { name: 'players', type: 'json', required: true, admin: { description: 'Names as typed by the contributor.' } },
    { name: 'score', type: 'text', required: true },
    { name: 'sourceUrl', type: 'text', required: true },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'queued',
      options: [
        { label: 'Queued, not checked', value: 'queued' },
        { label: 'Accepted, added as a pending result', value: 'accepted' },
        { label: 'Rejected', value: 'rejected' },
      ],
    },
    { name: 'moderatorNote', type: 'textarea' },
    { name: 'contributorName', type: 'text', required: true },
    { name: 'contributorKey', type: 'text', required: true, index: true, admin: { readOnly: true, description: 'Hash of the email. The email itself is not stored.' } },
    { name: 'adultConfirmed', type: 'checkbox', required: true, admin: { readOnly: true } },
    { name: 'ipHash', type: 'text', index: true, admin: { readOnly: true, description: 'Daily-salted hash, for rate limiting only.' } },
  ],
}
