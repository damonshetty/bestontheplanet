/**
 * Automated collection is allowed only where the source licence permits it.
 * formula1.com, the ATP site, PDC and CueTracker are not collected: their terms
 * are treated as forbidding scraping. Log those results by hand, with the source URL.
 */
export const FORBIDDEN_HOSTS = [
  'formula1.com',
  'atptour.com',
  'pdc.tv',
  'cuetracker.net',
  'worldsnooker.com',
  'wst.tv',
  'openf1.org',
  'jolpi.ca',
] as const

export const CRICSHEET_CREDIT =
  'Cricsheet match data, used under the Open Data Commons Attribution License (ODC-By). https://cricsheet.org/'

export const LICHESS_CREDIT = 'Lichess data, CC0. https://lichess.org/'

export const WIKIDATA_CREDIT = 'Wikidata, CC0. Identifiers are a lead until confirmed at a primary source.'

export function hostOf(url: string): string {
  const parsed = new URL(url)
  return parsed.hostname.toLowerCase().replace(/^www\./, '')
}

export function assertCollectionAllowed(url: string): void {
  const host = hostOf(url)
  const blocked = FORBIDDEN_HOSTS.some((forbidden) => host === forbidden || host.endsWith(`.${forbidden}`))
  if (blocked) {
    throw new Error(
      `Refusing to collect ${url}. That site is on the do-not-scrape list (formula1.com, ATP, PDC, CueTracker, WST, Jolpica, OpenF1). Enter the result by hand with its source link.`,
    )
  }
}
