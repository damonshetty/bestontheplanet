import type { CollectionBeforeValidateHook, CollectionConfig } from 'payload'

import { validateStoredQuestion } from '../lib/play/quiz'
import { slugify } from '../lib/text'
import { anyone, authenticated } from './access'

const checkQuestion: CollectionBeforeValidateHook = ({ data }) => {
  if (!data) return data
  if ((data.questionKey == null || data.questionKey === '') && typeof data.question === 'string') {
    data.questionKey = slugify(data.question).slice(0, 120)
  }
  const result = validateStoredQuestion(data)
  if (result !== true) throw new Error(result)
  return data
}

export const QuizQuestions: CollectionConfig = {
  slug: 'quiz-questions',
  labels: { singular: 'Quiz question', plural: 'Quiz questions' },
  admin: {
    useAsTitle: 'question',
    group: 'Play',
    defaultColumns: ['question', 'difficulty', 'origin', 'isDemo', 'published'],
    description:
      'Each question needs a citation. Ranking facts should link to our ranking page. Official facts need an official or methodology URL. Tick demonstration when the names or figures are fictional. Lock a row after you edit it, or the next sync from the rankings will overwrite it.',
  },
  access: {
    read: anyone,
    create: authenticated,
    update: authenticated,
    delete: authenticated,
  },
  fields: [
    {
      name: 'questionKey',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      admin: { description: 'Stable id. Leave blank to build one from the question. Sync matches on this.' },
    },
    { name: 'question', type: 'text', required: true },
    {
      name: 'options',
      type: 'array',
      required: true,
      minRows: 2,
      maxRows: 6,
      labels: { singular: 'Option', plural: 'Options' },
      fields: [{ name: 'label', type: 'text', required: true }],
    },
    {
      name: 'correctIndex',
      type: 'number',
      required: true,
      min: 0,
      admin: { description: 'Zero-based index into the options. 0 is the first option.' },
    },
    { name: 'explanation', type: 'textarea', required: true },
    {
      name: 'sourceUrl',
      type: 'text',
      required: true,
      admin: { description: 'An https URL, or a path on this site such as /snooker or /methodology.' },
    },
    { name: 'sourceLabel', type: 'text', required: true },
    {
      name: 'difficulty',
      type: 'select',
      required: true,
      options: [
        { label: 'Easy', value: 'easy' },
        { label: 'Medium', value: 'medium' },
        { label: 'Hard', value: 'hard' },
      ],
    },
    {
      name: 'origin',
      type: 'select',
      required: true,
      options: [
        { label: 'Our ranking', value: 'ranking' },
        { label: 'Official or our method', value: 'official' },
      ],
    },
    { name: 'category', type: 'relationship', relationTo: 'categories' },
    {
      name: 'isDemo',
      type: 'checkbox',
      defaultValue: false,
      admin: { description: 'Tick this when the question uses fictional demonstration names or figures.' },
    },
    { name: 'published', type: 'checkbox', defaultValue: true },
    {
      name: 'editorLocked',
      type: 'checkbox',
      defaultValue: false,
      admin: { description: 'When ticked, syncing from the rankings will not overwrite this row.' },
    },
  ],
  hooks: {
    beforeValidate: [checkQuestion],
  },
}
