import { NextResponse, type NextRequest } from 'next/server'

export function proxy(_request: NextRequest) {
  const response = NextResponse.next()
  if (process.env.SITE_NOINDEX !== 'false') {
    response.headers.set('X-Robots-Tag', 'noindex, nofollow')
  }
  return response
}

export const config = {
  // Leave Next internals alone. Matching /_next/hmr turns the dev websocket
  // into a normal response, and the admin client then never hydrates.
  matcher: ['/((?!_next/|favicon.ico|icon.svg).*)'],
}
