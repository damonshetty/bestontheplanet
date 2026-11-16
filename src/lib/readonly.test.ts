import { NextRequest } from 'next/server'
import { afterEach, describe, expect, it } from 'vitest'

import { proxy } from '../proxy'
import {
  PUBLIC_WRITE_PATHS,
  READONLY_MESSAGE,
  isReadonly,
  readonlyBlocks,
  readonlyRefusal,
  refusePublicWrite,
} from './readonly'

const ON = {}
const EXPLICIT_ON = { BOTP_READONLY: 'on' }
const OFF = { BOTP_READONLY: 'off' }

async function withEnv(value: string | undefined, fn: () => Promise<void> | void) {
  const prev = process.env.BOTP_READONLY
  if (value === undefined) delete process.env.BOTP_READONLY
  else process.env.BOTP_READONLY = value
  try {
    await fn()
  } finally {
    if (prev === undefined) delete process.env.BOTP_READONLY
    else process.env.BOTP_READONLY = prev
  }
}

const post = (path: string, headers: Record<string, string> = {}) =>
  new NextRequest(`http://127.0.0.1:4317${path}`, {
    method: 'POST',
    headers: { origin: 'http://127.0.0.1:4317', ...headers },
  })

describe('isReadonly', () => {
  it('is on by default and for any value other than exactly off', () => {
    expect(isReadonly({})).toBe(true)
    expect(isReadonly({ BOTP_READONLY: undefined })).toBe(true)
    expect(isReadonly({ BOTP_READONLY: '' })).toBe(true)
    expect(isReadonly({ BOTP_READONLY: 'true' })).toBe(true)
    expect(isReadonly({ BOTP_READONLY: 'on' })).toBe(true)
    expect(isReadonly({ BOTP_READONLY: 'OFF' })).toBe(true)
    expect(isReadonly({ BOTP_READONLY: 'off' })).toBe(false)
  })
})

describe('readonlyBlocks', () => {
  it('refuses public write paths when on, and allows them when off', () => {
    for (const path of PUBLIC_WRITE_PATHS) {
      expect(readonlyBlocks('POST', path, ON)).toBe(true)
      expect(readonlyBlocks('POST', `${path}/`, ON)).toBe(true)
      expect(readonlyBlocks('POST', `${path}?x=1`, ON)).toBe(true)
      expect(readonlyBlocks('PUT', path, EXPLICIT_ON)).toBe(true)
      expect(readonlyBlocks('POST', path, OFF)).toBe(false)
    }
  })

  it('never blocks GET, the Payload admin, or /api, even when on', () => {
    expect(readonlyBlocks('GET', '/log-a-result', ON)).toBe(false)
    expect(readonlyBlocks('HEAD', '/propose-a-category', ON)).toBe(false)
    expect(readonlyBlocks('OPTIONS', '/log-a-result', ON)).toBe(false)
    expect(readonlyBlocks('POST', '/admin', ON)).toBe(false)
    expect(readonlyBlocks('POST', '/admin/login', ON)).toBe(false)
    expect(readonlyBlocks('POST', '/api/users/login', ON)).toBe(false)
    expect(readonlyBlocks('PATCH', '/api/result-submissions/1', ON)).toBe(false)
    expect(readonlyBlocks('POST', '/api/graphql', ON)).toBe(false)
    expect(readonlyBlocks('GET', '/', ON)).toBe(false)
  })
})

describe('readonlyRefusal', () => {
  it('returns a 403, noindex, and a polite message as JSON or HTML', async () => {
    const json = readonlyRefusal(true)
    expect(json.status).toBe(403)
    expect(json.headers.get('x-robots-tag')).toMatch(/noindex/)
    const body = await json.json()
    expect(body.ok).toBe(false)
    expect(body.readonly).toBe(true)
    expect(body.error).toBe(READONLY_MESSAGE)

    const html = readonlyRefusal(false)
    expect(html.status).toBe(403)
    expect(html.headers.get('content-type')).toMatch(/text\/html/)
    const text = await html.text()
    expect(text).toMatch(/<meta name="robots" content="noindex, nofollow">/)
    expect(text).toContain(READONLY_MESSAGE)
  })

  it('refusePublicWrite returns a 403 only when on', () => {
    expect(refusePublicWrite(OFF)).toBeNull()
    expect(refusePublicWrite(ON)?.status).toBe(403)
  })
})

describe('proxy', () => {
  it('returns 403 for public writes when on, and leaves admin and /api alone', async () => {
    await withEnv(undefined, async () => {
      const blocked = proxy(post('/log-a-result'))
      expect(blocked.status).toBe(403)
      expect(await blocked.text()).toMatch(/read-only portfolio mode/)

      const json = proxy(post('/propose-a-category', { accept: 'application/json' }))
      expect(json.status).toBe(403)
      expect((await json.json()).readonly).toBe(true)

      const admin = proxy(post('/admin/collections/results'))
      expect(admin.headers.get('x-middleware-next')).toBe('1')
      const api = proxy(post('/api/users/login', { 'content-type': 'application/json' }))
      expect(api.headers.get('x-middleware-next')).toBe('1')
    })
  })

  it('passes public writes through when BOTP_READONLY is off', async () => {
    await withEnv('off', async () => {
      const allowed = proxy(post('/log-a-result'))
      expect(allowed.status).not.toBe(403)
      expect(allowed.headers.get('x-middleware-next')).toBe('1')
    })
  })
})
