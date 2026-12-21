import { isPublicBuild } from './guards/demo-guard'
import { operatorName } from './operator'

export const SITE_NAME = 'Best on the Planet'

type Env = Record<string, string | undefined>

/** The MCP simulation link stays off the public chess and cricket launch. */
export function showMcpFooterLink(env: Env = process.env): boolean {
  if (isPublicBuild(env)) return false
  if (env.BOTP_STATIC_EXPORT === 'on') return false
  return true
}

/**
 * True unless SITE_NOINDEX is exactly `false`. This is the "not a full public
 * build" flag used by the demo guard, the admin link and the embed. Per-URL
 * indexing is separate: the homepage can be indexable while this is still true.
 * See indexing-policy.ts.
 */
export function isNoindex(): boolean {
  return process.env.SITE_NOINDEX !== 'false'
}

/**
 * Footer link to Payload admin. Hidden on an indexable public build, and while
 * a static snapshot is being rendered (BOTP_STATIC_EXPORT=on).
 */
export function showAdminLink(env: Env = process.env): boolean {
  if (isPublicBuild(env)) return false
  if (env.BOTP_STATIC_EXPORT === 'on') return false
  return true
}

/** Organization structured data. The founder is omitted until a real operator name is set. */
export function organizationJsonLd(url: string, env: Env = process.env): Record<string, unknown> {
  const name = operatorName(env)
  const data: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: SITE_NAME,
    url,
    description:
      'Independent live rankings of who is best on the planet right now. Not affiliated with any governing body.',
  }
  if (name) data.founder = { '@type': 'Person', name }
  return data
}

export function siteUrl(): string {
  return (process.env.SITE_URL || 'http://127.0.0.1:4317').replace(/\/$/, '')
}

export function absoluteUrl(path: string): string {
  const base = siteUrl()
  if (!path || path === '/') return `${base}/`
  return `${base}${path.startsWith('/') ? path : `/${path}`}`
}

/**
 * Origin used in canonicals and the sitemap. `www.bestontheplanet.org` is the
 * apex. Any other host, including a local preview, is left as given.
 * A caller that omits `SITE_URL` falls through to the process environment,
 * matching `siteUrl()`.
 */
export function publicOrigin(env: Env = process.env): string {
  const source = env.SITE_URL != null && env.SITE_URL.trim() !== '' ? env : process.env
  const raw = (source.SITE_URL || 'http://127.0.0.1:4317').trim().replace(/\/$/, '')
  try {
    const url = new URL(raw)
    if (url.hostname.toLowerCase() === 'www.bestontheplanet.org') {
      url.hostname = 'bestontheplanet.org'
      url.protocol = 'https:'
    }
    return url.origin
  } catch {
    return raw
  }
}

/**
 * The canonical form pages declare. The homepage is the origin with no
 * trailing slash (`https://bestontheplanet.org`). Every other path has no
 * trailing slash either.
 */
export function canonicalUrl(path: string, env: Env = process.env): string {
  const origin = publicOrigin(env)
  const bare = (path || '/').split('?')[0]?.split('#')[0] ?? ''
  if (!bare || bare === '/') return origin
  const withSlash = bare.startsWith('/') ? bare : `/${bare}`
  const normalized = withSlash.length > 1 && withSlash.endsWith('/') ? withSlash.slice(0, -1) : withSlash
  return `${origin}${normalized}`
}

/** True while the server renders pages for the static copy (BOTP_STATIC_EXPORT=on). */
export function isStaticExport(env: Env = process.env): boolean {
  return env.BOTP_STATIC_EXPORT === 'on'
}
