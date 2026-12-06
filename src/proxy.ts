import { NextResponse, type NextRequest } from 'next/server'

import { pathIsIndexable, REQUEST_PATH_HEADER } from './lib/indexing-policy'
import { pathForcesNoindex } from './lib/monitoring/paths'
import { readonlyBlocks, readonlyRefusal } from './lib/readonly'

export function proxy(request: NextRequest) {
  if (readonlyBlocks(request.method, request.nextUrl.pathname)) {
    const accept = request.headers.get('accept') || ''
    const contentType = request.headers.get('content-type') || ''
    const wantsJson =
      accept.includes('application/json') || contentType.includes('application/json') || request.headers.has('next-action')
    return readonlyRefusal(wantsJson)
  }
  const requestHeaders = new Headers(request.headers)
  requestHeaders.set(REQUEST_PATH_HEADER, request.nextUrl.pathname)
  const response = NextResponse.next({ request: { headers: requestHeaders } })
  if (!pathIsIndexable(request.nextUrl.pathname) || pathForcesNoindex(request.nextUrl.pathname)) {
    response.headers.set('X-Robots-Tag', 'noindex, nofollow')
  }
  return response
}

export const config = {
  // Leave Next internals alone. Matching /_next/hmr turns the dev websocket
  // into a normal response, and the admin client then never hydrates.
  matcher: ['/((?!_next/|favicon.ico|icon.svg).*)'],
}
