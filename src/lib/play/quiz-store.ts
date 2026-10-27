import type { Payload } from 'payload'

import { db } from '../data'
import { loadPlayBoards } from './boards'
import { assembleQuizSet, buildRankingQuestions, officialMethodQuestions, questionsForDifficulty } from './quiz'
import type { PlayQuestion, QuizDifficulty } from './types'

export type QuizSet = {
  difficulty: QuizDifficulty
  questions: PlayQuestion[]
  demo: boolean
}

type StoredDoc = {
  id: number
  questionKey: string
  question: string
  options?: { label: string; id?: string | null }[] | null
  correctIndex: number | string
  explanation: string
  sourceUrl: string
  sourceLabel: string
  difficulty: QuizDifficulty
  origin: 'ranking' | 'official'
  isDemo?: boolean | null
  editorLocked?: boolean | null
  category?: unknown
}

function categorySlug(value: unknown): string | null {
  if (value && typeof value === 'object' && 'slug' in value && typeof value.slug === 'string') return value.slug
  return null
}

function fromStored(doc: StoredDoc): PlayQuestion | null {
  const options = (doc.options ?? []).map((option) => option.label).filter((label) => label.trim() !== '')
  const correctIndex = typeof doc.correctIndex === 'number' ? doc.correctIndex : Number(doc.correctIndex)
  if (!Number.isInteger(correctIndex)) return null
  return {
    id: doc.questionKey,
    question: doc.question,
    options,
    correctIndex,
    explanation: doc.explanation,
    sourceUrl: doc.sourceUrl,
    sourceLabel: doc.sourceLabel,
    difficulty: doc.difficulty,
    origin: doc.origin,
    isDemo: Boolean(doc.isDemo),
    categorySlug: categorySlug(doc.category),
    editorLocked: Boolean(doc.editorLocked),
  }
}

async function readPublished(payload: Payload, difficulty: QuizDifficulty): Promise<PlayQuestion[]> {
  const found = await payload.find({
    collection: 'quiz-questions',
    where: { and: [{ difficulty: { equals: difficulty } }, { published: { equals: true } }] },
    sort: 'questionKey',
    limit: 200,
    depth: 1,
    pagination: false,
    overrideAccess: true,
  })
  return found.docs.flatMap((doc) => {
    const question = fromStored(doc as unknown as StoredDoc)
    return question ? [question] : []
  })
}

export async function loadQuizSet(difficulty: QuizDifficulty, payload?: Payload): Promise<QuizSet> {
  const client = payload ?? (await db())
  const [stored, boards] = await Promise.all([readPublished(client, difficulty), loadPlayBoards(client)])
  const live = buildRankingQuestions(boards)
  const storedRanking = questionsForDifficulty(
    stored.filter((question) => question.origin === 'ranking'),
    difficulty,
  )
  const storedOfficial = questionsForDifficulty(
    stored.filter((question) => question.origin === 'official'),
    difficulty,
  )
  const ranking = storedRanking.length > 0 ? storedRanking : questionsForDifficulty(live, difficulty)
  const official = storedOfficial.length > 0 ? storedOfficial : questionsForDifficulty(officialMethodQuestions(), difficulty)
  const questions = assembleQuizSet(ranking, official)
  return { difficulty, questions, demo: questions.some((question) => question.isDemo) }
}

function toStored(question: PlayQuestion, categoryId: number | null) {
  return {
    questionKey: question.id,
    question: question.question,
    options: question.options.map((label) => ({ label })),
    correctIndex: question.correctIndex,
    explanation: question.explanation,
    sourceUrl: question.sourceUrl,
    sourceLabel: question.sourceLabel,
    difficulty: question.difficulty,
    origin: question.origin,
    category: categoryId,
    isDemo: question.isDemo,
    published: true,
    editorLocked: false,
  }
}

/** Writes ranking and methodology questions. Rows with editor lock are left alone. */
export async function syncQuizQuestions(payload: Payload): Promise<{ written: number; skipped: number }> {
  const [boards, categories] = await Promise.all([
    loadPlayBoards(payload),
    payload.find({
      collection: 'categories',
      limit: 100,
      depth: 0,
      pagination: false,
      overrideAccess: true,
    }),
  ])
  const categoryIds = new Map(categories.docs.map((category) => [category.slug, category.id]))
  const questions = [...buildRankingQuestions(boards), ...officialMethodQuestions()]
  let written = 0
  let skipped = 0
  for (const question of questions) {
    const existing = await payload.find({
      collection: 'quiz-questions',
      where: { questionKey: { equals: question.id } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    const doc = existing.docs[0] as unknown as StoredDoc | undefined
    if (doc?.editorLocked) {
      skipped += 1
      continue
    }
    const data = toStored(question, question.categorySlug ? (categoryIds.get(question.categorySlug) ?? null) : null)
    if (doc) {
      await payload.update({ collection: 'quiz-questions', id: doc.id, data, overrideAccess: true })
    } else {
      await payload.create({ collection: 'quiz-questions', data, overrideAccess: true })
    }
    written += 1
  }
  return { written, skipped }
}
