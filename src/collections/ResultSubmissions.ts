import type { CollectionConfig } from 'payload'

import { countDelta, reviewDepth, spamDelta, trustLevel } from '../lib/contributors/trust'
import { AUTO_PUBLISH_SUBMISSIONS } from '../lib/settings'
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
    defaultColumns: ['eventName', 'category', 'eventDate', 'status', 'reviewDepth', 'contributorName', 'createdAt'],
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
    {
      name: 'reviewDepth',
      type: 'select',
      defaultValue: 'full-check',
      options: [
        { label: 'Full check (new contributor)', value: 'full-check' },
        { label: 'Spot check (trusted contributor)', value: 'spot-check' },
      ],
      admin: { readOnly: true, description: 'Set from the contributor trust level when sent. It is still queued either way.' },
    },
    { name: 'possibleDuplicates', type: 'text', admin: { readOnly: true, description: 'Near matches found when sent (same players that day, or same event with shared players). Check before accepting.' } },
    { name: 'moderatorNote', type: 'textarea' },
    { name: 'contributorName', type: 'text', required: true },
    { name: 'contributorKey', type: 'text', required: true, index: true, admin: { readOnly: true, description: 'Hash of the email. The email itself is not stored.' } },
    { name: 'creditConsent', type: 'checkbox', defaultValue: false, admin: { readOnly: true, description: 'The contributor agreed to be credited by name.' } },
    { name: 'adultConfirmed', type: 'checkbox', required: true, admin: { readOnly: true } },
    {
      name: 'rejectedAsSpam',
      type: 'checkbox',
      defaultValue: false,
      admin: { description: 'Tick with status Rejected when this was spam. It drops the sender to New at once.' },
    },
    { name: 'ipHash', type: 'text', index: true, admin: { readOnly: true, description: 'Daily-salted hash, for rate limiting only.' } },
  ],  hooks: {
    beforeChange: [
      async ({ data, operation, req }) => {
        if (operation !== 'create') return data
        // Nothing auto-publishes: a new submission is always queued, whatever was sent.
        if (!AUTO_PUBLISH_SUBMISSIONS) data.status = 'queued'
        const found = await req.payload.find({ collection: 'contributors', where: { contributorKey: { equals: data.contributorKey } }, limit: 1, depth: 0, overrideAccess: true, req })
        const c = found.docs[0]
        data.reviewDepth = reviewDepth(c ? trustLevel(c.acceptedCount ?? 0, c.rejectedCount ?? 0, c.spamCount ?? 0) : 'new')
        return data
      },
    ],
    afterChange: [
      async ({ doc, previousDoc, operation, req }) => {
        const found = await req.payload.find({ collection: 'contributors', where: { contributorKey: { equals: doc.contributorKey } }, limit: 1, depth: 0, overrideAccess: true, req })
        const c = found.docs[0]
        if (operation === 'create') {
          if (!c) await req.payload.create({ collection: 'contributors', data: { contributorKey: doc.contributorKey, displayName: doc.contributorName, acceptedCount: 0, rejectedCount: 0, spamCount: 0, trustLevel: 'new', creditPublicly: doc.creditConsent === true }, overrideAccess: true, req })
          return doc
        }
        const d = countDelta(previousDoc?.status, doc.status)
        const spam = spamDelta(previousDoc, doc)
        if (!c && (d.accepted > 0 || d.rejected > 0 || spam > 0))
          await req.payload.create({ collection: 'contributors', data: { contributorKey: doc.contributorKey, displayName: doc.contributorName, acceptedCount: Math.max(0, d.accepted), rejectedCount: Math.max(0, d.rejected), spamCount: Math.max(0, spam), trustLevel: 'new' }, overrideAccess: true, req })
        else if (c && (d.accepted || d.rejected || spam))
          await req.payload.update({
            collection: 'contributors',
            id: c.id,
            data: { acceptedCount: Math.max(0, (c.acceptedCount ?? 0) + d.accepted), rejectedCount: Math.max(0, (c.rejectedCount ?? 0) + d.rejected), spamCount: Math.max(0, (c.spamCount ?? 0) + spam) },
            overrideAccess: true,
            req,
          })
        return doc
      },
    ],
  },
}
