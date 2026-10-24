import type { Metadata } from 'next'

import { absoluteUrl, isNoindex } from './site'

export function pageMetadata(options: {
  title: string
  description: string
  path: string
  indexable?: boolean
}): Metadata {
  const noindex = isNoindex() || options.indexable === false
  const title = options.title.length <= 58 ? options.title : `${options.title.slice(0, 57).trimEnd()}…`
  return {
    title,
    description: options.description,
    alternates: { canonical: absoluteUrl(options.path) },
    robots: noindex ? { index: false, follow: false } : { index: true, follow: true },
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
