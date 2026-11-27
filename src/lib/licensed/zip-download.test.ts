import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { lastCurlHeaders, previewBytes, zipDownloadProblem } from './zip-download'

function zipBody(): Buffer {
  const body = Buffer.alloc(64)
  body[0] = 0x50
  body[1] = 0x4b
  body[2] = 0x03
  body[3] = 0x04
  body[40] = 0x50
  body[41] = 0x4b
  body[42] = 0x05
  body[43] = 0x06
  return body
}

describe('zip download checks', () => {
  it('accepts a 200 zip', () => {
    expect(zipDownloadProblem({ status: 200, contentType: 'application/zip', body: zipBody() })).toBeNull()
    expect(zipDownloadProblem({ status: 200, contentType: 'application/octet-stream', body: zipBody() })).toBeNull()
  })

  it('rejects an HTML block page even when curl saved it', () => {
    const body = Buffer.from('<!DOCTYPE html><title>Just a moment</title>')
    const problem = zipDownloadProblem({ status: 200, contentType: 'text/html; charset=utf-8', body })
    expect(problem).toMatch(/content-type text\/html/)
    expect(problem).toMatch(/<!DOCTYPE html/)
    expect(problem).not.toMatch(/PK/)
  })

  it('rejects a truncated zip that has a local header and no central directory', () => {
    const body = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00])
    expect(zipDownloadProblem({ status: 200, contentType: 'application/zip', body })).toMatch(/truncated/)
  })

  it('rejects a non-200 response and shows the status', () => {
    expect(zipDownloadProblem({ status: 403, contentType: 'text/html', body: Buffer.from('no') })).toMatch(/HTTP 403/)
  })

  it('reads the last redirect block from curl headers', () => {
    const dump = [
      'HTTP/1.1 302 Found',
      'Location: https://cricsheet.org/downloads/tests_male_json.zip',
      '',
      'HTTP/1.1 200 OK',
      'Content-Type: application/zip',
      '',
    ].join('\n')
    expect(lastCurlHeaders(dump)).toEqual({ status: 200, contentType: 'application/zip' })
  })

  it('prints empty downloads clearly', () => {
    expect(previewBytes(Buffer.alloc(0))).toContain('empty')
  })
})

describe('pinned Cricsheet extract', () => {
  const dir = path.resolve('data/licensed/cricsheet')

  it('matches SHA256SUMS and each file is a zip', () => {
    const sums = readFileSync(path.join(dir, 'SHA256SUMS'), 'utf8').trim().split('\n')
    expect(sums.length).toBeGreaterThanOrEqual(3)
    for (const line of sums) {
      const [expected, name] = line.trim().split(/\s+/)
      const body = readFileSync(path.join(dir, name))
      expect(createHash('sha256').update(body).digest('hex')).toBe(expected)
      expect(zipDownloadProblem({ status: 200, contentType: 'application/zip', body })).toBeNull()
    }
    expect(readdirSync(dir)).toContain('ATTRIBUTION.md')
  })
})
