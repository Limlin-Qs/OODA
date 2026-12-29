import { describe, expect, it } from 'vitest'
import {
  createOpaqueToken,
  hashOpaqueToken,
  loginStateCookieNameFor,
  parseCookies,
  serializeCookie,
} from './session.js'

describe('opaque server sessions', () => {
  it('hashes a token without exposing the token in persistence values', () => {
    const token = createOpaqueToken()
    const hash = hashOpaqueToken(token)

    expect(hash).not.toBe(token)
    expect(hash).toHaveLength(64)
    expect(hashOpaqueToken(token)).toBe(hash)
  })

  it('parses and serializes HttpOnly cookies', () => {
    const cookie = serializeCookie('session', 'token/value', {
      maxAge: 3600,
      secure: true,
    })
    const parsed = parseCookies(`${cookie}; other=value`)

    expect(parsed.get('session')).toBe('token/value')
    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('Secure')
  })

  it('isolates login state cookies for concurrent browser tabs', () => {
    const first = loginStateCookieNameFor('first-state')
    const second = loginStateCookieNameFor('second-state')

    expect(first).toMatch(/^ooda_login_state_[a-f0-9]{64}$/)
    expect(loginStateCookieNameFor('first-state')).toBe(first)
    expect(second).not.toBe(first)
  })
})
