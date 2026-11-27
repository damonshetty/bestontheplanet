import type { Metadata } from 'next'

import { absoluteUrl } from './site'

type Env = Record<string, string | undefined>

export type RobotsDirective = { index: boolean; follow: boolean }

/**
 * Robots for one page. A page's robots replace the layout's, so every route
 * must use this helper. While SITE_NOINDEX is on, a page that would otherwise
 * be indexed still gets noindex.
 */
export function siteRobots(indexable?: boolean, env: Env = process.env): RobotsDirective {
  const siteNoindex = env.SITE_NOINDEX !== 'false'
  const noindex = siteNoindex || indexable === false
  return { index: !noindex, follow: !noindex }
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
    robots: siteRobots(options.indexable, env),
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
