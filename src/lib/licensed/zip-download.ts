import { createHash } from 'node:crypto'

/** Local file header. A real zip starts with this; an HTML block page does not. */
export const ZIP_LOCAL_HEADER = Buffer.from([0x50, 0x4b, 0x03, 0x04])
const ZIP_EOCD = Buffer.from([0x50, 0x4b, 0x05, 0x06])

const ZIP_TYPES = new Set([
  'application/zip',
  'application/octet-stream',
  'application/x-zip-compressed',
  'binary/octet-stream',
])

export const SNAPSHOT_USER_AGENT =
  'bestontheplanet-snapshot/1.0 (+https://github.com/damonshetty/bestontheplanet)'

export function previewBytes(body: Buffer): string {
  const slice = body.subarray(0, Math.min(body.length, 48))
  const text = slice.toString('utf8').replace(/[^\x20-\x7e]/g, '.')
  const hex = [...slice].map((byte) => byte.toString(16).padStart(2, '0')).join(' ')
  return `${JSON.stringify(text)} (${hex || 'empty'})`
}

function hasEndOfCentralDirectory(body: Buffer): boolean {
  const start = Math.max(0, body.length - 22 - 65535)
  return body.subarray(start).includes(ZIP_EOCD)
}

/**
 * A download is usable only when the final response is HTTP 200, the
 * content-type is not a web page, and the body is a zip (local header and
 * end-of-central-directory). Otherwise the message includes the first bytes.
 */
export function zipDownloadProblem(input: { status: number; contentType: string; body: Buffer }): string | null {
  const type = input.contentType.split(';')[0]?.trim().toLowerCase() ?? ''
  const shown = type || 'absent'
  if (input.status !== 200) {
    return `HTTP ${input.status}, content-type ${shown}, first bytes ${previewBytes(input.body)}`
  }
  if (type && !ZIP_TYPES.has(type)) {
    return `content-type ${shown} is not a zip, first bytes ${previewBytes(input.body)}`
  }
  if (input.body.length < 4 || !input.body.subarray(0, 4).equals(ZIP_LOCAL_HEADER)) {
    return `missing zip magic PK\\x03\\x04, content-type ${shown}, first bytes ${previewBytes(input.body)}`
  }
  if (!hasEndOfCentralDirectory(input.body)) {
    return `zip is truncated (no end-of-central-directory), content-type ${shown}, ${input.body.length} bytes, first bytes ${previewBytes(input.body)}`
  }
  return null
}

export function sha256(body: Buffer): string {
  return createHash('sha256').update(body).digest('hex')
}

/** Last HTTP block in a curl `-D` dump, after redirects. */
export function lastCurlHeaders(dump: string): { status: number; contentType: string } {
  const blocks = dump.split(/\r?\n\r?\n/).filter((block) => /^HTTP\//m.test(block))
  const block = blocks.at(-1) ?? ''
  const status = Number(block.match(/^HTTP\/\S+\s+(\d+)/m)?.[1] ?? 0)
  const contentType = block.match(/^content-type:\s*(.+)$/im)?.[1]?.trim() ?? ''
  return { status, contentType }
}
