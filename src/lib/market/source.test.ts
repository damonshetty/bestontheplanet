import { describe, expect, it } from 'vitest'

import { checksums } from './source'

describe('file checksums', () => {
  it('matches the known MD5 and SHA-256 of the three bytes abc', () => {
    const hashes = checksums(Buffer.from('abc'))
    expect(hashes.md5).toBe('900150983cd24fb0d6963f7d28e17f72')
    expect(hashes.sha256).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })
})
