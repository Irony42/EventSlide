import session from 'express-session'
import { describe, expect, it } from 'vitest'
import { AT, aUser } from '../../application/testing/builders'
import { FakeClock } from '../../application/testing/fakeClock'
import request from './testing/request'
import { buildServerHarness } from './testing/serverHarness'
import { setCookies, signInByAddress, signedInAs } from './testing/signIn'

/**
 * The attributes of the session cookie and the anonymous visitor (docs/SECURITY.md §2 and §6),
 * read off the assembled server: `server.ts` alone decides them.
 */

const OWNER = '11111111-1111-4111-8111-111111111111'
const TWELVE_HOURS_MS = 12 * 60 * 60 * 1000

const aServer = (config: Parameters<typeof buildServerHarness>[0] = {}) => {
  const sessionStore = new session.MemoryStore()
  const subject = buildServerHarness({
    clock: new FakeClock(AT),
    usecases: { authenticateUser: signInByAddress({ 'host@example.test': OWNER }) },
    sessionStore,
    ...config,
  })
  subject.users.seed(aUser({ id: OWNER, email: 'host@example.test' }))
  return { subject, sessionStore }
}

const sessionCookieOf = (headers: Readonly<Record<string, unknown>>): string | undefined =>
  setCookies(headers).find((cookie) => cookie.startsWith('es_session='))

const signIn = async (config: Parameters<typeof buildServerHarness>[0] = {}) => {
  const { subject } = aServer(config)
  const { agent } = await signedInAs(subject.app, 'host@example.test')
  // `rolling: true`: the next request re-issues the cookie, which is the one read here.
  const response = await agent.get('/api/auth/me')
  return sessionCookieOf(response.headers) ?? ''
}

describe('the session cookie, through buildServer', () => {
  it('is HttpOnly, SameSite=Lax, for the whole host and no Domain', async () => {
    const cookie = await signIn()

    expect(cookie).toMatch(/;\s*HttpOnly/i)
    expect(cookie).toMatch(/;\s*SameSite=Lax/i)
    expect(cookie).toMatch(/;\s*Path=\/(;|$)/i)
    expect(cookie).not.toMatch(/;\s*Domain=/i)
  })

  it('lives twelve hours from the last request: the idle timeout', async () => {
    const before = Date.now()
    const cookie = await signIn()
    const expires = Date.parse(/;\s*Expires=([^;]+)/i.exec(cookie)?.[1] ?? '')

    // express-session stamps the cookie with the wall clock, to the second.
    expect(expires - before).toBeGreaterThan(TWELVE_HOURS_MS - 2_000)
    expect(expires - Date.now()).toBeLessThanOrEqual(TWELVE_HOURS_MS)
  })

  it('is Secure when the box is served over https, and only then', async () => {
    // Secure cookies are sent only over https: the proxy in front says so.
    const { subject } = aServer({ config: { secureCookie: true, trustProxyHops: 1 } })
    const first = await request(subject.app).get('/api/auth/me').set('X-Forwarded-Proto', 'https')
    const csrf = setCookies(first.headers)
      .find((cookie) => cookie.startsWith('es_csrf='))
      ?.split(';')[0]
    const signedIn = await request(subject.app)
      .post('/api/auth/login')
      .set('X-Forwarded-Proto', 'https')
      .set('Cookie', csrf ?? '')
      .set('X-CSRF-Token', csrf?.slice('es_csrf='.length) ?? '')
      .send({ email: 'host@example.test', password: 'whatever-it-is' })

    expect(sessionCookieOf(signedIn.headers)).toMatch(/;\s*Secure/i)
    expect(await signIn()).not.toMatch(/;\s*Secure/i)
  })

  it('is not issued to an anonymous visitor, and nothing is stored for one', async () => {
    const { subject, sessionStore } = aServer()

    const response = await request(subject.app).get('/api/auth/me')

    expect(sessionCookieOf(response.headers)).toBeUndefined()
    const stored = await new Promise<number>((resolve, reject) => {
      sessionStore.length((error, count) => (error ? reject(error) : resolve(count ?? 0)))
    })
    expect(stored).toBe(0)
  })
})
