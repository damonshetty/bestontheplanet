import { headers } from 'next/headers'
import { createHash } from 'node:crypto'

export function intakeSecret(): string {
  const s = process.env.PAYLOAD_SECRET
  if (!s) throw new Error('PAYLOAD_SECRET is not set')
  return s
}

export async function clientIp(): Promise<string> {
  const h = await headers()
  return (h.get('x-forwarded-for') ?? '').split(',')[0].trim() || h.get('x-real-ip') || 'unknown'
}

/** Stable, one-way key for a contributor. The email itself is never stored. */
export function contributorKey(email: string): string {
  return createHash('sha256').update(`${intakeSecret()}|contributor|${email.trim().toLowerCase()}`).digest('hex').slice(0, 32)
}

/** A signed form-load time and today's date, read once per request. */
export function formClock(sign: (secret: string, at: number) => string): { stamp: string; today: string } {
  const at = Date.now()
  return { stamp: sign(intakeSecret(), at), today: new Date(at).toISOString().slice(0, 10) }
}
