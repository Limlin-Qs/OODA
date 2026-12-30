import { afterEach, describe, expect, it, vi } from 'vitest'
import { OidcClient } from './oidc.js'

const metadata = {
  authorization_endpoint: 'http://oidc.test/authorize',
  token_endpoint: 'http://oidc.test/token',
  jwks_uri: 'http://oidc.test/jwks',
  issuer: 'http://oidc.test',
}

function createClient(): OidcClient {
  vi.stubGlobal('fetch', vi.fn(async () => ({
    ok: true,
    json: async () => metadata,
  })))
  return new OidcClient({
    issuerUrl: 'http://oidc.test',
    clientId: 'ooda-web',
    clientSecret: 'test-only-secret',
    redirectUri: 'http://ooda.test/auth/callback',
  })
}

afterEach(() => vi.unstubAllGlobals())

describe('OIDC login requests', () => {
  it('preserves single sign-on by default', async () => {
    const login = await createClient().createLoginRequest()
    const authorizationUrl = new URL(login.authorizationUrl)

    expect(authorizationUrl.searchParams.get('prompt')).toBeNull()
    expect(authorizationUrl.searchParams.get('state')).toBe(login.state)
  })

  it('can require credentials for one explicit reauthentication', async () => {
    const login = await createClient().createLoginRequest({ prompt: 'login' })
    const authorizationUrl = new URL(login.authorizationUrl)

    expect(authorizationUrl.searchParams.get('prompt')).toBe('login')
    expect(authorizationUrl.searchParams.get('state')).toBe(login.state)
  })
})
