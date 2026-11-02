import { headers } from 'next/headers'
import { createHash } from 'node:crypto'
import { ukToday } from '../format'

export function intakeSecret(): string {
  const s = process.env.PAYLOAD_SECRET
  if (!s) throw new Error('PAYLOAD_SECRET is not set')
  return s
}

/** Set by server.mjs from the TCP socket. Any copy sent by a visitor is removed before it gets here. */
export const SOCKET_IP_HEADER = 'x-botp-socket-ip'

/** Only trust x-forwarded-for when the site sits behind a proxy that sets it. Off unless TRUSTED_PROXY=on. */
export function trustedProxy(env: Record<string, string | undefined> = process.env): boolean {
  return env.TRUSTED_PROXY === 'on'
}

/**
 * The address used for rate limits. Without a trusted proxy, x-forwarded-for and x-real-ip are ignored,
 * because anyone can send them. If the socket address is unknown (the app was started without server.mjs)
 * every visitor shares one 'unknown' bucket, which is stricter, not looser.
 */
export function resolveClientIp(get: (name: string) => string | null | undefined, trusted: boolean): string {
  const socket = get(SOCKET_IP_HEADER)?.trim() || ''
  if (trusted) {
    const forwarded = (get('x-forwarded-for') ?? '').split(',')[0].trim()
    return forwarded || get('x-real-ip')?.trim() || socket || 'unknown'
  }
  return socket || 'unknown'
}

export async function clientIp(): Promise<string> {
  const h = await headers()
  return resolveClientIp((name) => h.get(name), trustedProxy())
}

/** Stable, one-way key for a contributor. The email itself is never stored. */
export function contributorKey(email: string): string {
  return createHash('sha256').update(`${intakeSecret()}|contributor|${email.trim().toLowerCase()}`).digest('hex').slice(0, 32)
}

/** A signed form-load time and today's date, read once per request. */
export function formClock(sign: (secret: string, at: number) => string): { stamp: string; today: string } {
  const at = Date.now()
  return { stamp: sign(intakeSecret(), at), today: ukToday(at) }
}
