import { describe, expect, it } from 'vitest'

import { resolveClientIp, SOCKET_IP_HEADER, trustedProxy } from './server'

const from = (h: Record<string, string>) => (name: string) => h[name] ?? null

describe('rate-limit address', () => {
  const spoofed = { 'x-forwarded-for': '203.0.113.9, 10.0.0.1', 'x-real-ip': '203.0.113.10', [SOCKET_IP_HEADER]: '198.51.100.7' }

  it('TRUSTED_PROXY is off by default and only "on" turns it on', () => {
    expect(trustedProxy({})).toBe(false)
    expect(trustedProxy({ TRUSTED_PROXY: 'true' })).toBe(false)
    expect(trustedProxy({ TRUSTED_PROXY: 'on' })).toBe(true)
  })

  it('ignores x-forwarded-for and x-real-ip when no proxy is trusted, and uses the socket', () => {
    expect(resolveClientIp(from(spoofed), false)).toBe('198.51.100.7')
  })

  it('a visitor changing x-forwarded-for does not get a new bucket', () => {
    const a = resolveClientIp(from({ ...spoofed, 'x-forwarded-for': '1.1.1.1' }), false)
    const b = resolveClientIp(from({ ...spoofed, 'x-forwarded-for': '2.2.2.2' }), false)
    expect(a).toBe(b)
  })

  it('falls back to one shared bucket when the socket is unknown', () => {
    expect(resolveClientIp(from({ 'x-forwarded-for': '203.0.113.9' }), false)).toBe('unknown')
  })

  it('uses the first x-forwarded-for entry behind a trusted proxy', () => {
    expect(resolveClientIp(from(spoofed), true)).toBe('203.0.113.9')
    expect(resolveClientIp(from({ [SOCKET_IP_HEADER]: '198.51.100.7' }), true)).toBe('198.51.100.7')
  })
})
