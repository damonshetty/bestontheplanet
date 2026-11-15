/**
 * Read-only portfolio mode (BOTP_READONLY). On unless the environment is
 * exactly 'off'. When on, public sign-up, voting, comments, submissions and
 * other public write endpoints are refused with 403 and their forms are hidden.
 * The Payload admin at /admin, and its /api routes, are not affected.
 * Read at request time so it can be switched with a restart, not a rebuild.
 */
export function isReadonly(env: Record<string, string | undefined> = process.env): boolean {
  return env.BOTP_READONLY !== 'off'
}

export const READONLY_MESSAGE =
  'Sorry, this is turned off. The site is in read-only portfolio mode, so sign-up, voting, comments and submissions are switched off. Nothing was saved.'

/**
 * Public paths that accept visitor writes (forms, or reserved names for
 * features that are not live yet). /admin and /api are deliberately absent.
 */
export const PUBLIC_WRITE_PATHS = [
  '/log-a-result',
  '/propose-a-category',
  '/signup',
  '/register',
  '/comments',
  '/comment',
  '/vote',
  '/votes',
] as const

function normalizePath(pathname: string): string {
  const path = pathname.split('?')[0] || '/'
  if (path.length > 1 && path.endsWith('/')) return path.slice(0, -1)
  return path
}

/** True when read-only mode must refuse this request. */
export function readonlyBlocks(
  method: string,
  pathname: string,
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (!isReadonly(env)) return false
  const verb = method.toUpperCase()
  if (verb === 'GET' || verb === 'HEAD' || verb === 'OPTIONS') return false
  const path = normalizePath(pathname)
  if (path === '/admin' || path.startsWith('/admin/')) return false
  if (path === '/api' || path.startsWith('/api/')) return false
  return (PUBLIC_WRITE_PATHS as readonly string[]).includes(path)
}

/** The refusal: JSON for fetch callers, HTML for ordinary form posts. Always 403. */
export function readonlyRefusal(wantsJson: boolean): Response {
  const headers = { 'x-robots-tag': 'noindex, nofollow', 'cache-control': 'no-store' }
  if (wantsJson) {
    return Response.json(
      { ok: false, readonly: true, error: READONLY_MESSAGE },
      { status: 403, headers },
    )
  }
  const html = `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="robots" content="noindex, nofollow"><title>Turned off in read-only mode | Best on the Planet</title></head><body><main><h1>Turned off in read-only mode</h1><p>${READONLY_MESSAGE}</p><p><a href="/">Back to the home page</a></p></main></body></html>`
  return new Response(html, { status: 403, headers: { ...headers, 'content-type': 'text/html; charset=utf-8' } })
}

/**
 * Call at the top of every public write server action. Returns a 403 Response
 * to throw, or null to carry on. This is the backstop for Next.js server
 * actions, which can be posted to a path other than the form page.
 */
export function refusePublicWrite(env: Record<string, string | undefined> = process.env): Response | null {
  if (!isReadonly(env)) return null
  return readonlyRefusal(true)
}
