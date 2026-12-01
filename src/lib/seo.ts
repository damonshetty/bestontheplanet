import type { Metadata } from 'next'

import { forcesAllNoindex, pathIsAllowlisted } from './indexing-policy'
import { absoluteUrl } from './site'

type Env = Record<string, string | undefined>

export type RobotsDirective = { index: boolean; follow: boolean }

const NOINDEX: RobotsDirective = { index: false, follow: false }
const INDEX: RobotsDirective = { index: true, follow: true }

/**
 * Robots for one page. A page's robots replace the layout's, so every route
 * must use this helper. Pass `path` so the allowlist can decide. Without a
 * path, only an explicit public build (`SITE_NOINDEX=false`) indexes, and the
 * kill switch always wins. `indexable: false` stays noindex either way.
 */
export function siteRobots(indexable?: boolean, env: Env = process.env, path?: string): RobotsDirective {
  if (forcesAllNoindex(env) || indexable === false) return NOINDEX
  if (path) return pathIsAllowlisted(path, env) ? INDEX : NOINDEX
  if (env.SITE_NOINDEX === 'false') return INDEX
  return NOINDEX
}

export function robotsMetaContent(robots: RobotsDirective): string {
  return `${robots.index ? 'index' : 'noindex'}, ${robots.follow ? 'follow' : 'nofollow'}`
}

export function pageMetadata(
  options: {
    title: string
    description: string
    path: string
    indexable?: boolean
  },
  env: Env = process.env,
): Metadata {
  const title = options.title.length <= 58 ? options.title : `${options.title.slice(0, 57).trimEnd()}…`
  return {
    title,
    description: options.description,
    alternates: { canonical: absoluteUrl(options.path) },
    robots: siteRobots(options.indexable, env, options.path),
    openGraph: {
      title,
      description: options.description,
      url: absoluteUrl(options.path),
      siteName: 'Best on the Planet',
      locale: 'en_GB',
      type: 'website',
    },
  }
}
