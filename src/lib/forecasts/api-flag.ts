/**
 * The hosted forecast API stays off unless a build sets the flag exactly to
 * "on" and an https origin. The address is read on the server and passed down
 * only then, so an unset build keeps the baked snapshot.
 */
type Env = Record<string, string | undefined>

const FLAG = 'BOTP_FORECAST_API'
const URL_KEY = 'NEXT_PUBLIC_' + 'FORECAST_API'

export function forecastApiEnabled(env: Env = process.env): boolean {
  return env[FLAG] === 'on'
}

/** Origin of the hosted forecast API, or an empty string when the flag is off. */
export function forecastApiBase(env: Env = process.env): string {
  if (!forecastApiEnabled(env)) return ''
  const value = (env[URL_KEY] ?? '').trim().replace(/\/$/, '')
  if (!value.startsWith('https://')) return ''
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return ''
    if (url.pathname !== '' && url.pathname !== '/') return ''
    return url.origin
  } catch {
    return ''
  }
}
