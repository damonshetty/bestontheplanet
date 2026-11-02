import type { CollectionConfig } from 'payload'

import { trustLevel } from '../lib/contributors/trust'
import { authenticated } from './access'

/**
 * One row per contributor, keyed by a one-way hash of their email. Counts come from
 * moderator decisions on submissions. Trust only changes how closely we check:
 * every submission is still queued for a moderator.
 */
export const Contributors: CollectionConfig = {
  slug: 'contributors',
  admin: {
    useAsTitle: 'displayName',
    group: 'Contributors',
    defaultColumns: ['displayName', 'trustLevel', 'acceptedCount', 'rejectedCount', 'spamCount', 'creditPublicly'],
    description: 'Trust sets the check depth only (full check or spot check). Nothing auto-publishes at any level.',
  },
  access: { read: authenticated, create: authenticated, update: authenticated, delete: authenticated },
  fields: [
    { name: 'contributorKey', type: 'text', required: true, unique: true, index: true, admin: { readOnly: true } },
    { name: 'displayName', type: 'text', required: true },
    { name: 'acceptedCount', type: 'number', defaultValue: 0, required: true, admin: { readOnly: true } },
    { name: 'rejectedCount', type: 'number', defaultValue: 0, required: true, admin: { readOnly: true } },
    {
      name: 'spamCount',
      type: 'number',
      defaultValue: 0,
      required: true,
      min: 0,
      admin: { description: 'Rejected submissions marked as spam. Any spam keeps this contributor at New until an admin sets it back to 0.' },
    },
    {
      name: 'trustLevel',
      type: 'select',
      defaultValue: 'new',
      required: true,
      options: [
        { label: 'New: full check', value: 'new' },
        { label: 'Trusted: spot check (still moderated)', value: 'trusted' },
      ],
      admin: { readOnly: true, description: 'Worked out from the counts. Thresholds are placeholders.' },
    },
    {
      name: 'creditPublicly',
      type: 'checkbox',
      defaultValue: false,
      admin: { description: 'Show this display name on /contributors. Off by default; the page itself is behind [BOTP PUBLIC RESULTS TBC].' },
    },
  ],
  hooks: {
    beforeChange: [
      ({ data }) => {
        data.trustLevel = trustLevel(Number(data.acceptedCount ?? 0), Number(data.rejectedCount ?? 0), Number(data.spamCount ?? 0))
        return data
      },
    ],
  },
}
