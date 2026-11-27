const LOCAL_ORIGIN = /(?:https?:)?\/\/(?:127\.0\.0\.1|localhost|0\.0\.0\.0)(?::\d+)?/gi

/** Which loopback URL forms appear. Bare words such as "localhost" in prose are ignored. */
export function localUrlKinds(text: string): string[] {
  const found = new Set<string>()
  for (const match of text.matchAll(LOCAL_ORIGIN)) {
    const value = match[0].toLowerCase()
    if (value.includes('127.0.0.1')) found.add('127.0.0.1')
    else if (value.includes('localhost')) found.add('localhost')
    else found.add('0.0.0.0')
  }
  return [...found]
}

export function isLocalSiteUrl(siteUrl: string): boolean {
  return localUrlKinds(siteUrl).length > 0
}

/** Drop the footer Admin link from rendered HTML and the flight payload. */
export function stripAdminLink(text: string): string {
  return text
    .replace(/<a\b[^>]*href="\/admin"[^>]*>[\s\S]*?<\/a>/g, '')
    .replace(/\[\\"\$\\",\\"\$L[0-9A-Za-z]+\\",null,\{\\"href\\":\\"\/admin\\",\\"children\\":\\"Admin\\"\}\]/g, 'null')
    .replace(/\["\$","\$L[0-9A-Za-z]+",null,\{"href":"\/admin","children":"Admin"\}\]/g, 'null')
}

/** Replace loopback origins with the public site origin. Other hosts are left alone. */
export function toPublicOrigin(text: string, siteUrl: string): string {
  const target = siteUrl.trim().replace(/\/$/, '')
  if (!target || isLocalSiteUrl(target)) return text
  return text.replace(LOCAL_ORIGIN, target)
}
