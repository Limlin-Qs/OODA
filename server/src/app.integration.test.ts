import { randomUUID } from 'node:crypto'
import { Pool } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildApp } from './app.js'
import type { LoginRequest, OidcClient } from './auth/oidc.js'
import { ensureMemberForIdentity, createSession, withTransaction } from './auth/store.js'
import { createOpaqueToken, hashOpaqueToken, serializeCookie, sessionCookieName } from './auth/session.js'

const databaseUrl = process.env.TEST_DATABASE_URL
if (!databaseUrl) {
  throw new Error('TEST_DATABASE_URL is required for PostgreSQL integration tests.')
}

const pool = new Pool({ connectionString: databaseUrl })

beforeAll(async () => {
  await pool.query('SELECT 1')
})

afterAll(async () => {
  await pool.end()
})

async function createAuthenticatedMember(role: 'admin' | 'member') {
  const member = await withTransaction(pool, (client) =>
    ensureMemberForIdentity(client, {
      subject: `api-${role}-${randomUUID()}`,
      displayName: `API ${role}`,
    }),
  )
  await pool.query('UPDATE members SET role = $2 WHERE id = $1', [member.id, role])
  const token = createOpaqueToken()
  await withTransaction(pool, (client) =>
    createSession(client, member.id, hashOpaqueToken(token), new Date(Date.now() + 60_000)),
  )
  return serializeCookie(sessionCookieName, token)
}

describe('protected member API', () => {
  it('uses the session member and ignores a spoofed user id', async () => {
    const app = buildApp({ pool })
    const cookie = await createAuthenticatedMember('member')
    const response = await app.inject({
      method: 'GET',
      url: '/api/me?userId=admin-id',
      headers: { cookie },
    })

    expect(response.statusCode).toBe(200)
    expect(response.json().role).toBe('member')
    await app.close()
  })

  it('rejects a member from the administrator member list', async () => {
    const app = buildApp({ pool })
    const cookie = await createAuthenticatedMember('member')
    const response = await app.inject({
      method: 'GET',
      url: '/api/admin/members',
      headers: { cookie },
    })

    expect(response.statusCode).toBe(403)
    await app.close()
  })

  it('allows an active administrator to read the member list', async () => {
    const app = buildApp({ pool })
    const cookie = await createAuthenticatedMember('admin')
    const response = await app.inject({
      method: 'GET',
      url: '/api/admin/members',
      headers: { cookie },
    })

    expect(response.statusCode).toBe(200)
    expect(response.json().some((entry: { role: string }) => entry.role === 'admin')).toBe(true)
    await app.close()
  })

  it('returns a stable forbidden response for an inactive administrator', async () => {
    const app = buildApp({ pool })
    const cookie = await createAuthenticatedMember('admin')
    const session = cookie.split('=')[1].split(';')[0]
    await pool.query(
      `UPDATE members SET status = 'inactive'
       WHERE id = (SELECT member_id FROM sessions WHERE token_hash = $1)`,
      [hashOpaqueToken(session)],
    )
    const response = await app.inject({
      method: 'GET',
      url: '/api/admin/members',
      headers: { cookie },
    })

    expect(response.statusCode).toBe(403)
    expect(response.json()).toEqual({ error: 'inactive_member' })
    await app.close()
  })

  it('exposes audit entries only to administrators and has no mutation route', async () => {
    const app = buildApp({ pool })
    const adminCookie = await createAuthenticatedMember('admin')
    const memberCookie = await createAuthenticatedMember('member')
    const adminResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/audit',
      headers: { cookie: adminCookie },
    })
    const memberResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/audit',
      headers: { cookie: memberCookie },
    })

    expect(adminResponse.statusCode).toBe(200)
    expect(adminResponse.json()).toEqual(expect.any(Array))
    expect(memberResponse.statusCode).toBe(403)
    expect(
      (await app.inject({
        method: 'DELETE',
        url: '/api/admin/audit/some-entry',
        headers: { cookie: adminCookie },
      })).statusCode,
    ).toBe(404)
    await app.close()
  })
})


function createFakeOidc() {
  const exchangedCodes: string[] = []
  const loginPrompts: Array<'login' | undefined> = []
  const client = {
    createLoginRequest: async (options: { prompt?: 'login' } = {}): Promise<LoginRequest> => {
      loginPrompts.push(options.prompt)
      const state = `login-${randomUUID()}`
      return {
        state,
        nonce: `nonce-${state}`,
        codeVerifier: 'test-code-verifier',
        authorizationUrl: `http://oidc.test/authorize?state=${state}`,
      }
    },
    exchangeCode: async (code: string, request: LoginRequest) => {
      exchangedCodes.push(code)
      return {
        subject: `callback-${request.state}`,
        displayName: 'Callback Member',
      }
    },
  } as unknown as OidcClient
  return { client, exchangedCodes, loginPrompts }
}

async function beginLogin(app: ReturnType<typeof buildApp>, cookie?: string) {
  const response = await app.inject({
    method: 'GET',
    url: '/auth/login',
    ...(cookie ? { headers: { cookie } } : {}),
  })
  const location = response.headers.location
  const setCookie = response.headers['set-cookie']
  if (response.statusCode !== 302 || !location || typeof setCookie !== 'string') {
    throw new Error('The fake login flow did not start correctly.')
  }
  const state = new URL(location).searchParams.get('state')
  if (!state) throw new Error('The fake login flow did not return a state.')
  return { state, cookie: setCookie.split(';')[0] }
}

describe('OIDC callback lifecycle', () => {
  it('keeps concurrent login tabs independent and consumes each state once', async () => {
    const oidc = createFakeOidc()
    const app = buildApp({ pool, oidc: oidc.client })
    const first = await beginLogin(app)
    const second = await beginLogin(app)

    expect(second.cookie).not.toBe(first.cookie)
    const firstCallback = await app.inject({
      method: 'GET',
      url: `/auth/callback?code=first-code&state=${encodeURIComponent(first.state)}`,
      headers: { cookie: first.cookie },
    })
    expect(firstCallback.statusCode).toBe(302)
    expect(firstCallback.headers.location).toBe('/')

    const replay = await app.inject({
      method: 'GET',
      url: `/auth/callback?code=replayed-code&state=${encodeURIComponent(first.state)}`,
      headers: { cookie: first.cookie },
    })
    expect(replay.statusCode).toBe(302)
    expect(replay.headers.location).toBe('/?auth_error=expired_callback')

    const secondCallback = await app.inject({
      method: 'GET',
      url: `/auth/callback?code=second-code&state=${encodeURIComponent(second.state)}`,
      headers: { cookie: second.cookie },
    })
    expect(secondCallback.statusCode).toBe(302)
    expect(secondCallback.headers.location).toBe('/')
    expect(oidc.exchangedCodes).toEqual(['first-code', 'second-code'])

    const responseCookies = firstCallback.headers['set-cookie']
    const sessionCookie = Array.isArray(responseCookies)
      ? responseCookies.find((cookie) => cookie.startsWith('ooda_session='))?.split(';')[0]
      : undefined
    expect(sessionCookie).toBeDefined()
    const me = await app.inject({
      method: 'GET',
      url: '/api/me',
      headers: { cookie: sessionCookie },
    })
    expect(me.statusCode).toBe(200)
    await app.close()
  })

  it('rejects a mismatched state without consuming the valid login', async () => {
    const oidc = createFakeOidc()
    const app = buildApp({ pool, oidc: oidc.client })
    const first = await beginLogin(app)
    const second = await beginLogin(app)

    const rejected = await app.inject({
      method: 'GET',
      url: `/auth/callback?code=wrong-code&state=${encodeURIComponent(first.state)}`,
      headers: { cookie: second.cookie },
    })
    expect(rejected.statusCode).toBe(302)
    expect(rejected.headers.location).toBe('/?auth_error=invalid_callback_state')
    expect(oidc.exchangedCodes).toEqual([])

    const accepted = await app.inject({
      method: 'GET',
      url: `/auth/callback?code=correct-code&state=${encodeURIComponent(first.state)}`,
      headers: { cookie: first.cookie },
    })
    expect(accepted.statusCode).toBe(302)
    expect(accepted.headers.location).toBe('/')
    expect(oidc.exchangedCodes).toEqual(['correct-code'])
    await app.close()
  })

  it('expires a login state and returns an actionable application redirect', async () => {
    const oidc = createFakeOidc()
    const app = buildApp({ pool, oidc: oidc.client })
    const login = await beginLogin(app)
    await pool.query(
      `UPDATE oidc_login_states SET expires_at = CURRENT_TIMESTAMP - INTERVAL '1 minute'
       WHERE state = $1`,
      [login.state],
    )

    const response = await app.inject({
      method: 'GET',
      url: `/auth/callback?code=expired-code&state=${encodeURIComponent(login.state)}`,
      headers: { cookie: login.cookie },
    })
    expect(response.statusCode).toBe(302)
    expect(response.headers.location).toBe('/?auth_error=expired_callback')
    expect(oidc.exchangedCodes).toEqual([])
    const remaining = await pool.query(
      'SELECT state FROM oidc_login_states WHERE state = $1',
      [login.state],
    )
    expect(remaining.rowCount).toBe(0)
    await app.close()
  })

  it('requires credentials once after logout without ending the provider session', async () => {
    const oidc = createFakeOidc()
    const app = buildApp({ pool, oidc: oidc.client })
    const sessionCookie = await createAuthenticatedMember('member')
    const logout = await app.inject({
      method: 'POST',
      url: '/auth/logout',
      headers: { cookie: sessionCookie },
    })
    expect(logout.statusCode).toBe(204)

    const rawLogoutCookies = logout.headers['set-cookie']
    const logoutCookies = Array.isArray(rawLogoutCookies) ? rawLogoutCookies : []
    expect(logoutCookies).toHaveLength(2)
    const reauthenticationCookie = logoutCookies.find((cookie) =>
      cookie.startsWith('ooda_reauth=login'),
    )
    expect(reauthenticationCookie).toContain('HttpOnly')

    const login = await beginLogin(app, reauthenticationCookie?.split(';')[0])
    expect(oidc.loginPrompts).toEqual(['login'])
    const callback = await app.inject({
      method: 'GET',
      url: `/auth/callback?code=reauthenticated-code&state=${encodeURIComponent(login.state)}`,
      headers: { cookie: `${login.cookie}; ${reauthenticationCookie?.split(';')[0]}` },
    })
    expect(callback.statusCode).toBe(302)

    const rawCallbackCookies = callback.headers['set-cookie']
    const callbackCookies = Array.isArray(rawCallbackCookies) ? rawCallbackCookies : []
    const clearedReauthenticationCookie = callbackCookies.find((cookie) =>
      cookie.startsWith('ooda_reauth='),
    )
    expect(clearedReauthenticationCookie).toContain('Max-Age=0')

    await beginLogin(app)
    expect(oidc.loginPrompts).toEqual(['login', undefined])
    await app.close()
  })
})
