import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import path from 'path'
import { buildConfig } from 'payload'
import { fileURLToPath } from 'url'
import sharp from 'sharp'

import { Categories } from './collections/Categories'
import { Events } from './collections/Events'
import { Fixtures } from './collections/Fixtures'
import { MethodologyVersions } from './collections/MethodologyVersions'
import { People } from './collections/People'
import { PredictionEvaluations } from './collections/PredictionEvaluations'
import { PredictionModels } from './collections/PredictionModels'
import { Predictions } from './collections/Predictions'
import { QuizQuestions } from './collections/QuizQuestions'
import { RankingSnapshots } from './collections/RankingSnapshots'
import { CategoryProposals } from './collections/CategoryProposals'
import { Contributors } from './collections/Contributors'
import { ResultSubmissions } from './collections/ResultSubmissions'
import { Results } from './collections/Results'
import { Sources } from './collections/Sources'
import { Users } from './collections/Users'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

const connectionString = process.env.DATABASE_URL || ''
if (!connectionString) {
  throw new Error('DATABASE_URL is required. Copy .env.example to .env.')
}
if (!process.env.PAYLOAD_SECRET) {
  throw new Error('PAYLOAD_SECRET is required. Copy .env.example to .env.')
}

const ssl = process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined

export default buildConfig({
  admin: {
    user: Users.slug,
    importMap: {
      baseDir: path.resolve(dirname),
    },
    meta: {
      titleSuffix: '· Best on the Planet',
    },
  },
  collections: [
    Users,
    Categories,
    People,
    Events,
    Results,
    Sources,
    MethodologyVersions,
    RankingSnapshots,
    Fixtures,
    PredictionModels,
    Predictions,
    PredictionEvaluations,
    QuizQuestions,
    ResultSubmissions,
    Contributors,
    CategoryProposals,
  ],
  editor: lexicalEditor(),
  secret: process.env.PAYLOAD_SECRET,
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  db: postgresAdapter({
    pool: {
      connectionString,
      ssl,
    },
    push: process.env.PAYLOAD_DB_PUSH === 'true',
    migrationDir: path.resolve(dirname, 'migrations'),
  }),
  sharp,
  plugins: [],
})
