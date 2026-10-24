export const SITE_NAME = 'Best on the Planet'

export function isNoindex(): boolean {
  return process.env.SITE_NOINDEX !== 'false'
}

export function siteUrl(): string {
  return (process.env.SITE_URL || 'http://127.0.0.1:4317').replace(/\/$/, '')
}

export function absoluteUrl(path: string): string {
  const base = siteUrl()
  if (!path || path === '/') return `${base}/`
  return `${base}${path.startsWith('/') ? path : `/${path}`}`
}
