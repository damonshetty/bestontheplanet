import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { loadNextBuildEnv } from './load-env'

const dirs: string[] = []

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

async function fixture(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), 'botp-env-'))
  dirs.push(dir)
  return dir
}

describe('loadNextBuildEnv', () => {
  it('lets a variable already in the environment win', async () => {
    const dir = await fixture()
    await writeFile(path.join(dir, '.env'), 'SITE_NOINDEX=false\nOPERATOR_NAME=from-file\n')
    const env: Record<string, string | undefined> = { SITE_NOINDEX: 'true' }
    loadNextBuildEnv(dir, env)
    expect(env.SITE_NOINDEX).toBe('true')
    expect(env.OPERATOR_NAME).toBe('from-file')
  })

  it('lets .env.production override .env, which is what next build will do', async () => {
    const dir = await fixture()
    await writeFile(path.join(dir, '.env'), 'SITE_NOINDEX=true\n')
    await writeFile(path.join(dir, '.env.production'), 'SITE_NOINDEX=false\n')
    const env: Record<string, string | undefined> = {}
    loadNextBuildEnv(dir, env)
    expect(env.SITE_NOINDEX).toBe('false')
  })

  it('reads a public-build flag that exists only in .env', async () => {
    const dir = await fixture()
    await writeFile(path.join(dir, '.env'), 'SITE_NOINDEX=false\n')
    const env: Record<string, string | undefined> = {}
    loadNextBuildEnv(dir, env)
    expect(env.SITE_NOINDEX).toBe('false')
  })
})
