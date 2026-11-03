import { appendFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'

import type { LiveTrack } from './types'

export function emptyTrack(now: string): LiveTrack {
  return {
    schema: 'live-track/1',
    publication: 'private',
    publicSite: false,
    noindex: true,
    ownerApproved: false,
    approvedAt: null,
    approvalNote: null,
    updatedAt: now,
    fixtures: [],
    predictions: [],
    evaluations: [],
    models: [],
    scoreboard: [],
  }
}

export function assertPrivateTrack(track: {
  schema: string
  publication: string
  publicSite: boolean
  noindex: boolean
}): void {
  if (track.schema !== 'live-track/1') throw new Error(`Unknown live track schema "${track.schema}".`)
  if (track.publication !== 'private' || track.publicSite !== false || track.noindex !== true) {
    throw new Error('Refusing a live track that is not private. Real forecasts stay off the public site.')
  }
}

/**
 * Records the owner's approval inside the private track.
 * The public site flag and noindex stay as they are. This does not publish a page.
 */
export function approveTrack(track: LiveTrack, input: { at: string; note: string }): LiveTrack {
  assertPrivateTrack(track)
  if (track.ownerApproved) return track
  return {
    ...track,
    ownerApproved: true,
    approvedAt: input.at,
    approvalNote: input.note,
    publicSite: false,
    noindex: true,
    updatedAt: input.at,
  }
}

export async function readTrack(file: string, now: string): Promise<LiveTrack> {
  try {
    const track = JSON.parse(await readFile(file, 'utf8')) as LiveTrack
    assertPrivateTrack(track)
    return track
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') return emptyTrack(now)
    throw error
  }
}

export async function writeTrack(file: string, track: LiveTrack): Promise<void> {
  assertPrivateTrack(track)
  await mkdir(path.dirname(file), { recursive: true })
  const temporary = `${file}.tmp`
  await writeFile(temporary, `${JSON.stringify(track, null, 2)}\n`)
  await rename(temporary, file)
}

export async function appendRunLog(file: string, entry: unknown): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true })
  await appendFile(file, `${JSON.stringify(entry)}\n`)
}
