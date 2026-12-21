import { createHash } from 'node:crypto'

/**
 * Pinned download of the Bet Better cricket closing-price file.
 * Zenodo record 23825718, fetched 2026-12-06. Licence on that record: cc-by-4.0.
 * The bytes were hashed locally on the same day. A later Zenodo version is a different record.
 */
export const CLOSING_FILE = {
  name: 'cricket_2023_2026_closing_prices_vs_results.csv',
  url: 'https://zenodo.org/api/records/23825718/files/cricket_2023_2026_closing_prices_vs_results.csv/content',
  recordUrl: 'https://zenodo.org/records/23825718',
  doi: 'https://doi.org/10.5281/zenodo.23825718',
  conceptDoi: 'https://doi.org/10.5281/zenodo.23825717',
  studyUrl: 'https://betbetter.world/studies/cricket-favourites-2023-2026',
  licence: 'CC BY 4.0',
  licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
  zenodoLicenceId: 'cc-by-4.0',
  publishedOn: '2026-10-31',
  bytes: 42405,
  md5: '7e19e825c50c6421618bda94c5eb2ff2',
  sha256: '546b3479323d96925a44eeb67d723456f0210d17824fe3841beb02ea79393960',
  credit: 'Edward Glush, Bet Better (betbetter.world). Cricket 2023-2026 favourites: closing odds vs results.',
} as const

export function checksums(bytes: Buffer): { md5: string; sha256: string } {
  return {
    md5: createHash('md5').update(bytes).digest('hex'),
    sha256: createHash('sha256').update(bytes).digest('hex'),
  }
}

export function assertPinnedFile(bytes: Buffer): { md5: string; sha256: string } {
  const actual = checksums(bytes)
  if (bytes.length !== CLOSING_FILE.bytes || actual.md5 !== CLOSING_FILE.md5 || actual.sha256 !== CLOSING_FILE.sha256) {
    throw new Error(
      `Closing-price file does not match the pin. bytes=${bytes.length} md5=${actual.md5} sha256=${actual.sha256}`,
    )
  }
  return actual
}
