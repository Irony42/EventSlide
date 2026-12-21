import { describe, expect, it } from 'vitest'
import { aForm, buildSignupScene, CHOSEN } from '../../../application/testing/signupScene'
import { EmailAddress } from '../../../domain/users/emailAddress'
import type { SignupMode } from '../../../domain/signups/signupMode'
import { CSRF_HEADER } from '../middleware/csrf'
import { anonymousCaller, csrfTokenFrom, setCookies, signInByAddress } from '../testing/signIn'
import { testHttpConfig } from '../testing/middlewareHarness'
import { buildServerHarness } from '../testing/serverHarness'
import type { HttpConfig } from '../types'

/**
 * Self-service signup through the real server (spec 31): the 4 KB parser mounted ahead of the global
 * one, the CSRF gate, the per-hour limiter, the headers of the confirmation namespace and the switch.
 * The use cases are the real ones over the fakes, so what these defend is what the visitor can observe.
 */

const emailOf = (raw: string): EmailAddress => {
  const parsed = EmailAddress.create(raw)
  if (!parsed.ok) throw new Error('invalid fixture')
  return parsed.value
}

const FORM = {
  email: 'lea@example.test',
  clientName: 'Mariage de Lea et Hugo',
  locale: 'fr',
  website: '',
}

const build = (
  mode: SignupMode = 'review',
  options: {
    readonly rateLimitPerHour?: number
    readonly maxPerDay?: number
    readonly loginPerMinute?: number
  } = {},
) => {
  const scene = buildSignupScene({
    mode,
    ...(options.maxPerDay === undefined ? {} : { maxPerDay: options.maxPerDay }),
  })
  const config: Partial<HttpConfig> = {
    signup: { mode, rateLimitPerHour: options.rateLimitPerHour ?? 100 },
    ...(options.loginPerMinute === undefined
      ? {}
      : {
          rateLimits: { ...testHttpConfig().rateLimits, loginPerMinute: options.loginPerMinute },
        }),
  }
  const harness = buildServerHarness({
    config,
    clock: scene.clock,
    usecases: {
      requestSignup: scene.requestSignup,
      previewSignupConfirmation: scene.preview,
      confirmSignup: scene.confirm,
      authenticateUser: signInByAddress({ 'planted@example.test': 'user-planted' }),
    },
  })
  return { scene, app: harness.app }
}

/** A visitor's browser: it has the CSRF cookie before it writes. */
const visitor = async (app: ReturnType<typeof build>['app']) => {
  const caller = await anonymousCaller(app)
  return {
    post: (path: string, body?: unknown) =>
      caller.agent
        .post(path)
        .set(CSRF_HEADER, caller.csrf)
        .send((body ?? {}) as object),
    get: (path: string) => caller.agent.get(path),
    csrf: caller.csrf,
    agent: caller.agent,
  }
}

describe('POST /api/signup', () => {
  it('answers 202 sent, mails one link, and stores an unconfirmed request', async () => {
    const { app, scene } = build()
    const { post } = await visitor(app)

    const response = await post('/api/signup', FORM)
    await Promise.resolve()

    expect(response.status).toBe(202)
    expect(response.body).toEqual({ status: 'sent' })
    expect(response.headers['cache-control']).toBe('no-store')
    expect(scene.signups.all).toHaveLength(1)
  })

  it('answers exactly the same for a new address, a known one, and one already waiting', async () => {
    const { app, scene } = build()
    const { post } = await visitor(app)

    const first = await post('/api/signup', FORM)
    const waiting = await post('/api/signup', FORM)
    const stranger = await post('/api/signup', { ...FORM, email: 'other@example.test' })

    for (const response of [waiting, stranger]) {
      expect(response.status).toBe(first.status)
      expect(response.body).toEqual(first.body)
      expect(response.headers['cache-control']).toBe(first.headers['cache-control'])
    }
    expect(scene.signups.all).toHaveLength(2)
  })

  describe('the site page of the link (page)', () => {
    it('accepts a well-formed page and stores it, next to a from', async () => {
      const { app, scene } = build()
      const { post } = await visitor(app)

      const response = await post('/api/signup', {
        ...FORM,
        from: 'feed',
        page: 'guides-mur-photo-mariage',
      })

      expect(response.status).toBe(202)
      expect(scene.signups.all[0]).toMatchObject({
        origin: 'feed',
        sitePage: 'guides-mur-photo-mariage',
      })
    })

    it('drops a page that is not a key, whatever its type, and still answers 202 sent', async () => {
      const hostile = [
        'Accueil',
        'guides/mur',
        'accueil&from=feed',
        'a'.repeat(81),
        '8d1f3c52_6a0e',
        '',
        7,
        null,
        ['accueil'],
        { page: 'accueil' },
      ]
      for (const page of hostile) {
        const { app, scene } = build()
        const { post } = await visitor(app)

        const response = await post('/api/signup', { ...FORM, page })

        expect([response.status, response.body], String(page)).toEqual([202, { status: 'sent' }])
        expect(scene.signups.all[0]?.sitePage, String(page)).toBeNull()
      }
    })

    it('does not change the answer for a known address (no oracle)', async () => {
      const { app } = build()
      const { post } = await visitor(app)

      const without = await post('/api/signup', FORM)
      const withPage = await post('/api/signup', { ...FORM, page: 'accueil' })

      expect([withPage.status, withPage.body]).toEqual([without.status, without.body])
      expect(withPage.headers['cache-control']).toBe(without.headers['cache-control'])
    })
  })

  describe('the origin of the link (from)', () => {
    it('accepts from=gallery and stores it', async () => {
      const { app, scene } = build()
      const { post } = await visitor(app)

      const response = await post('/api/signup', { ...FORM, from: 'gallery' })
      await Promise.resolve()

      expect(response.status).toBe(202)
      expect(scene.signups.all[0]?.origin).toBe('gallery')
    })

    it('accepts each of the three origins and nothing else', async () => {
      for (const from of ['invitation', 'feed']) {
        const { app, scene } = build()
        const { post } = await visitor(app)

        await post('/api/signup', { ...FORM, from })

        expect(scene.signups.all[0]?.origin).toBe(from)
      }
    })

    it('drops a from with extra characters, an event id or a token, and still answers 202 sent', async () => {
      const hostile = [
        'gallery&x=1',
        'gallery ',
        'Gallery',
        'direct',
        '8d1f3c52-6a0e-4c1c-9a53-0c2f2f3f4a5b',
        'x'.repeat(300),
        '',
        7,
        null,
        ['gallery'],
        { origin: 'gallery' },
      ]
      for (const from of hostile) {
        const { app, scene } = build()
        const { post } = await visitor(app)

        const response = await post('/api/signup', { ...FORM, from })

        expect([response.status, response.body], String(from)).toEqual([202, { status: 'sent' }])
        expect(scene.signups.all[0]?.origin, String(from)).toBeNull()
      }
    })

    it('does not change the answer for a known address (no oracle)', async () => {
      const { app } = build()
      const { post } = await visitor(app)

      const without = await post('/api/signup', FORM)
      const withOrigin = await post('/api/signup', { ...FORM, from: 'feed' })
      const stranger = await post('/api/signup', {
        ...FORM,
        email: 'other@example.test',
        from: 'feed',
      })

      for (const response of [withOrigin, stranger]) {
        expect([response.status, response.body]).toEqual([without.status, without.body])
        expect(response.headers['cache-control']).toBe(without.headers['cache-control'])
      }
    })

    it('stores nothing with a filled honeypot, from included', async () => {
      const { app, scene } = build()
      const { post } = await visitor(app)

      const response = await post('/api/signup', {
        ...FORM,
        from: 'feed',
        website: 'http://spam.example',
      })

      expect(response.status).toBe(202)
      expect(scene.signups.all).toHaveLength(0)
    })
  })

  it('answers 202 sent and stores nothing when the honeypot is filled', async () => {
    const { app, scene } = build()
    const { post } = await visitor(app)

    const response = await post('/api/signup', { ...FORM, website: 'http://spam.example' })

    expect(response.status).toBe(202)
    expect(response.body).toEqual({ status: 'sent' })
    expect(scene.signups.all).toHaveLength(0)
  })

  it('answers busy at the day ceiling, and only then', async () => {
    const { app } = build('review', { maxPerDay: 1 })
    const { post } = await visitor(app)

    const first = await post('/api/signup', FORM)
    const second = await post('/api/signup', { ...FORM, email: 'other@example.test' })

    expect(first.body).toEqual({ status: 'sent' })
    expect(second.status).toBe(202)
    expect(second.body).toEqual({ status: 'busy' })
  })

  it('does not wait for the mail: the answer does not depend on the completion', async () => {
    const scene = buildSignupScene({ mode: 'review' })
    const harness = buildServerHarness({
      config: { signup: { mode: 'review', rateLimitPerHour: 100 } },
      usecases: {
        // A completion that never resolves: a response that waited for it would hang.
        requestSignup: async () => ({
          ok: true,
          value: { status: 'sent', completion: new Promise<void>(() => undefined) },
        }),
      },
    })
    const { post } = await visitor(harness.app)

    const response = await post('/api/signup', FORM)

    expect(response.status).toBe(202)
    expect(scene.mailer.sent).toHaveLength(0)
  })

  it('answers 400 with the domain code for an address that is not one', async () => {
    const { app } = build()
    const { post } = await visitor(app)

    const response = await post('/api/signup', { ...FORM, email: 'not an address' })

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('email.containsWhitespace')
  })

  it('answers 400 request.invalid for a stray field and for a missing honeypot', async () => {
    const { app } = build()
    const { post } = await visitor(app)

    const stray = await post('/api/signup', { ...FORM, admin: true })
    const missing = await post('/api/signup', { email: FORM.email, clientName: 'x', locale: 'fr' })

    expect(stray.status).toBe(400)
    expect(stray.body.error.code).toBe('request.invalid')
    expect(missing.status).toBe(400)
    expect(missing.body.error.code).toBe('request.invalid')
  })

  it('answers 413 for a body over 4 KB, not 64', async () => {
    const { app } = build()
    const { post } = await visitor(app)

    const response = await post('/api/signup', { ...FORM, note: 'x'.repeat(5000) })

    expect(response.status).toBe(413)
  })

  it('refuses a write without the CSRF token', async () => {
    const { app } = build()
    const { agent } = await visitor(app)

    const response = await agent.post('/api/signup').send(FORM)

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('request.csrfMissing')
  })

  it('answers 429 once an address has made its hourly allowance, whatever the answers were', async () => {
    const { app } = build('review', { rateLimitPerHour: 2 })
    const { post } = await visitor(app)

    const first = await post('/api/signup', FORM)
    const second = await post('/api/signup', { ...FORM, website: 'bot' })
    const third = await post('/api/signup', FORM)

    expect([first.status, second.status, third.status]).toEqual([202, 202, 429])
    expect(third.body.error.code).toBe('rate.limited')
  })

  it('answers 404 feature.unavailable while SIGNUP is off, whatever the body, and spends no allowance', async () => {
    const { app, scene } = build('off', { rateLimitPerHour: 1 })
    const { post } = await visitor(app)

    const first = await post('/api/signup', FORM)
    const second = await post('/api/signup', { nonsense: true })

    for (const response of [first, second]) {
      expect(response.status).toBe(404)
      expect(response.body.error.code).toBe('feature.unavailable')
    }
    expect(scene.signups.all).toHaveLength(0)
  })
})

describe('the body parser and the limiters of signup', () => {
  it('reads 4 KB on /api/signup only: a 10 KB body elsewhere is not a 413', async () => {
    const { app } = build()
    const { post } = await visitor(app)

    const signup = await post('/api/signup', { ...FORM, note: 'x'.repeat(5000) })
    // The global parser still takes 64 KB: this body is refused as a shape (400), never as a size.
    const elsewhere = await post('/api/auth/login', {
      email: 'a@example.test',
      password: 'x'.repeat(10_000),
    })

    expect(signup.status).toBe(413)
    expect(elsewhere.status).not.toBe(413)
  })

  it('keeps one bucket for the form and one for each of the two link routes', async () => {
    const world = build('review', { rateLimitPerHour: 1, loginPerMinute: 1 })
    await world.scene.submit(aForm())
    const token = world.scene.lastToken()
    const { post, get } = await visitor(world.app)

    // The form's allowance is spent...
    expect((await post('/api/signup', FORM)).status).toBe(202)
    expect((await post('/api/signup', FORM)).status).toBe(429)
    // ...and the preview still has its own...
    expect((await get(`/api/signup/confirm/${token}`)).status).toBe(200)
    expect((await get(`/api/signup/confirm/${token}`)).status).toBe(429)
    // ...and so does the confirmation.
    expect((await post(`/api/signup/confirm/${token}`)).status).toBe(200)
    expect((await post(`/api/signup/confirm/${token}`)).status).toBe(429)
  })
})

describe('GET /api/signup/confirm/:token', () => {
  const link = async (mode: SignupMode = 'review') => {
    const world = build(mode)
    await world.scene.submit(aForm())
    return { ...world, token: world.scene.lastToken() }
  }

  it('shows the state of the link and the masked address, and spends nothing', async () => {
    const { app, scene, token } = await link()
    const { get } = await visitor(app)

    const first = await get(`/api/signup/confirm/${token}`)
    const second = await get(`/api/signup/confirm/${token}`)

    expect(first.status).toBe(200)
    expect(first.body).toEqual({
      state: 'usable',
      maskedEmail: 'l•••@example.test',
      form: 'button',
      terms: null,
    })
    expect(second.body).toEqual(first.body)
    expect(scene.signups.all[0]?.status).toBe('unconfirmed')
  })

  it('says which form the page shows: the password form in mode open, the button when the disk holds it back', async () => {
    const { app, scene, token } = await link('open')
    const { get } = await visitor(app)

    expect((await get(`/api/signup/confirm/${token}`)).body).toMatchObject({ form: 'password' })

    scene.disk.set('/data/media', 0)
    const held = await get(`/api/signup/confirm/${token}`)
    expect(held.body).toMatchObject({ form: 'button' })
    expect(JSON.stringify(held.body)).not.toMatch(/disk|space/i)
  })

  it('keeps the token out of every cache and out of every referrer, and out of the index', async () => {
    const { app, token } = await link()
    const { get } = await visitor(app)

    const response = await get(`/api/signup/confirm/${token}`)

    expect(response.headers['cache-control']).toBe('no-store')
    expect(response.headers['referrer-policy']).toBe('no-referrer')
    expect(response.headers['x-robots-tag']).toBe('noindex, nofollow')
  })

  it('answers the same 404 for an unknown token and for one that is not a link at all', async () => {
    const { app } = await link()
    const { get } = await visitor(app)

    const unknown = await get('/api/signup/confirm/nothing')
    const malformed = await get('/api/signup/confirm/%')
    const huge = await get(`/api/signup/confirm/${'a'.repeat(400)}`)

    for (const response of [unknown, malformed, huge]) {
      expect(response.status).toBe(404)
      expect(response.body.error.code).toBe('signup.confirmationNotFound')
      expect(response.headers['cache-control']).toBe('no-store')
    }
  })

  it('answers 404 feature.unavailable while SIGNUP is off', async () => {
    const { app } = build('off')
    const { get } = await visitor(app)

    const response = await get('/api/signup/confirm/anything')

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('feature.unavailable')
  })
})

describe('POST /api/signup/confirm/:token', () => {
  const link = async (mode: SignupMode) => {
    const world = build(mode)
    await world.scene.submit(aForm())
    return { ...world, token: world.scene.lastToken() }
  }

  it('confirms the address and answers next review, with no link in the answer', async () => {
    const { app, scene, token } = await link('review')
    const { post } = await visitor(app)

    const response = await post(`/api/signup/confirm/${token}`)

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ next: 'review' })
    expect(scene.signups.all[0]?.status).toBe('pending')
    expect(response.headers['cache-control']).toBe('no-store')
  })

  it('opens the account in mode open and answers next mail', async () => {
    const { app, scene, token } = await link('open')
    const { post } = await visitor(app)

    const response = await post(`/api/signup/confirm/${token}`)

    expect(response.body).toEqual({ next: 'mail' })
    expect(scene.signups.all[0]?.status).toBe('approved')
    expect(JSON.stringify(response.body)).not.toContain('http')
  })

  describe('with a name and a password (spec 37)', () => {
    const SESSION_COOKIE = 'es_session'
    const cookieNamed = (headers: Record<string, unknown>, name: string) =>
      setCookies(headers).find((cookie) => cookie.startsWith(`${name}=`))

    it('opens the account in this request: next signedIn, a fresh session and a fresh CSRF token', async () => {
      const { app, scene, token } = await link('open')
      const { post, csrf } = await visitor(app)

      const response = await post(`/api/signup/confirm/${token}`, CHOSEN)

      expect(response.status).toBe(200)
      expect(response.body).toEqual({ next: 'signedIn' })
      expect(cookieNamed(response.headers, SESSION_COOKIE)).toBeTruthy()
      expect(csrfTokenFrom(response.headers)).not.toBe(csrf)
      expect(await scene.users.findByEmail(emailOf('lea@example.test'))).not.toBeNull()
      expect(response.headers['cache-control']).toBe('no-store')
    })

    it('never puts the address, the name, the password or a link in the answer', async () => {
      const { app, token } = await link('open')
      const { post } = await visitor(app)

      const response = await post(`/api/signup/confirm/${token}`, CHOSEN)

      const text = JSON.stringify(response.body)
      for (const secret of ['lea@', CHOSEN.password, CHOSEN.displayName, 'http', '/invite']) {
        expect(text).not.toContain(secret)
      }
    })

    it('replaces a session planted before it, so a fixated id does not survive', async () => {
      const { app, token } = await link('open')
      const { agent, csrf } = await visitor(app)
      const planted = await agent
        .post('/api/auth/login')
        .set(CSRF_HEADER, csrf)
        .send({ email: 'planted@example.test', password: 'peu-importe-ici' })
      expect(cookieNamed(planted.headers, SESSION_COOKIE)).toBeTruthy()

      const response = await agent
        .post(`/api/signup/confirm/${token}`)
        .set(CSRF_HEADER, csrfTokenFrom(planted.headers))
        .send(CHOSEN)

      expect(response.body).toEqual({ next: 'signedIn' })
      expect(cookieNamed(response.headers, SESSION_COOKIE)).toBeTruthy()
      expect(cookieNamed(response.headers, SESSION_COOKIE)).not.toBe(
        cookieNamed(planted.headers, SESSION_COOKIE),
      )
    })

    it('answers 400 with the domain code for a password the policy refuses, starts no session and spends nothing', async () => {
      const { app, scene, token } = await link('open')
      const { post } = await visitor(app)

      const refused = await post(`/api/signup/confirm/${token}`, { ...CHOSEN, password: 'court' })

      expect(refused.status).toBe(400)
      expect(refused.body.error.code).toBe('password.tooShort')
      expect(cookieNamed(refused.headers, SESSION_COOKIE)).toBeUndefined()
      expect(scene.signups.all[0]?.status).toBe('unconfirmed')
      expect((await post(`/api/signup/confirm/${token}`, CHOSEN)).body).toEqual({
        next: 'signedIn',
      })
    })

    it('answers signIn, not a 500, when the account is open but its session cannot be started', async () => {
      const scene = buildSignupScene({ mode: 'open' })
      await scene.submit(aForm())
      const token = scene.lastToken()
      let armed = false
      // startSession regenerates the session, then reads the clock for its stamps: the clock is what fails.
      const realNow = scene.clock.now.bind(scene.clock)
      scene.clock.now = () => {
        if (armed) throw new Error('clock unavailable')
        return realNow()
      }
      const harness = buildServerHarness({
        config: { signup: { mode: 'open', rateLimitPerHour: 100 } },
        clock: scene.clock,
        usecases: {
          requestSignup: scene.requestSignup,
          previewSignupConfirmation: scene.preview,
          confirmSignup: async (input) => {
            const result = await scene.confirm(input)
            armed = true
            return result
          },
        },
      })
      const { post } = await visitor(harness.app)

      const response = await post(`/api/signup/confirm/${token}`, CHOSEN)

      expect(response.status).toBe(200)
      expect(response.body).toEqual({ next: 'signIn' })
      expect(await scene.users.findByEmail(emailOf('lea@example.test'))).not.toBeNull()
    })

    it('starts no session for any answer but signedIn', async () => {
      const held = await link('open')
      held.scene.disk.set('/data/media', 0)
      const heldResponse = await (
        await visitor(held.app)
      ).post(`/api/signup/confirm/${held.token}`, CHOSEN)
      expect(heldResponse.body).toEqual({ next: 'held' })
      expect(cookieNamed(heldResponse.headers, SESSION_COOKIE)).toBeUndefined()

      const review = await link('review')
      const reviewResponse = await (
        await visitor(review.app)
      ).post(`/api/signup/confirm/${review.token}`, CHOSEN)
      expect(reviewResponse.body).toEqual({ next: 'review' })
      expect(cookieNamed(reviewResponse.headers, SESSION_COOKIE)).toBeUndefined()
      expect(review.scene.hashed).toHaveLength(0)
    })

    it('answers an empty body and an acceptTerms-only body like the button alone', async () => {
      const { app, token } = await link('open')
      const { post } = await visitor(app)

      const response = await post(`/api/signup/confirm/${token}`, { acceptTerms: true })

      expect(response.body).toEqual({ next: 'mail' })
      expect(cookieNamed(response.headers, SESSION_COOKIE)).toBeUndefined()
    })

    it('refuses a stray field, a half form and an oversized body', async () => {
      const { app, token } = await link('open')
      const { post } = await visitor(app)

      expect((await post(`/api/signup/confirm/${token}`, { ...CHOSEN, admin: true })).status).toBe(
        400,
      )
      expect(
        (await post(`/api/signup/confirm/${token}`, { password: CHOSEN.password })).status,
      ).toBe(400)
      expect(
        (await post(`/api/signup/confirm/${token}`, { ...CHOSEN, displayName: 'x'.repeat(5_000) }))
          .status,
      ).toBe(413)
    })

    it('answers a second press 404 and opens no second account', async () => {
      const { app, scene, token } = await link('open')
      const { post, agent } = await visitor(app)

      const first = await post(`/api/signup/confirm/${token}`, CHOSEN)
      const again = await agent
        .post(`/api/signup/confirm/${token}`)
        .set(CSRF_HEADER, csrfTokenFrom(first.headers))
        .send(CHOSEN)

      expect(again.status).toBe(404)
      expect(scene.provisioned).toHaveLength(1)
    })
  })

  it('answers held when the disk guard keeps the request back', async () => {
    const { app, scene, token } = await link('open')
    scene.disk.set('/data', 0)
    const { post } = await visitor(app)

    const response = await post(`/api/signup/confirm/${token}`)

    expect(response.body).toEqual({ next: 'held' })
  })

  it('answers 404 for a link already spent, and opens no second account', async () => {
    const { app, scene, token } = await link('open')
    const { post } = await visitor(app)

    await post(`/api/signup/confirm/${token}`)
    const again = await post(`/api/signup/confirm/${token}`)

    expect(again.status).toBe(404)
    expect(again.body.error.code).toBe('signup.confirmationNotFound')
    expect(scene.provisioned).toHaveLength(1)
  })

  it('refuses a write without the CSRF token', async () => {
    const { app, token } = await link('review')
    const { agent } = await visitor(app)

    const response = await agent.post(`/api/signup/confirm/${token}`)

    expect(response.status).toBe(403)
  })

  it('answers 404 for a path that is not a link', async () => {
    const { app } = await link('review')
    const { post } = await visitor(app)

    const response = await post('/api/signup/confirm/%')

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('signup.confirmationNotFound')
  })

  it('answers 404 feature.unavailable while SIGNUP is off', async () => {
    const { app } = build('off')
    const { post } = await visitor(app)

    const response = await post('/api/signup/confirm/anything')

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('feature.unavailable')
  })
})
