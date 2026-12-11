import { createServer, request as httpRequest, type Server } from 'node:http'
import { describe, expect, it } from 'vitest'
import { DomainError } from '../../../domain/shared/errors'
import { asEventId, asUserId } from '../../../domain/shared/ids'
import { AT, aUser, anEvent } from '../../../application/testing/builders'
import { buildHarness, signInAs, type Harness } from '../testing/middlewareHarness'
import { notWiredUseCases } from '../testing/serverHarness'
import type { HttpUseCases } from '../useCases'
import { eventRoutes } from './eventRoutes'

/**
 * The host's two brand uploads (venue photograph, logo) put the guests' two upload guards ahead of
 * the multipart parser (security review 05/12, L4): a slot, so that slow parallel PUTs cannot each
 * hold up to `MAX_UPLOAD_BYTES` of heap, and a deadline, so that a body sent a byte at a time does
 * not hold that slot for ever. Same answers as the guest routes: `429 upload.busy` with
 * `Retry-After: 2`, and `408 upload.timedOut`. The guards' own behaviour is held in
 * `rateLimit.test.ts`; what is held here is that these two routes carry them, in this order.
 */

const OWNER = '11111111-1111-4111-8111-111111111111'
const SLUG_A = 'camille-et-sacha'
const SLUG_B = 'gala-annuel'
const MODERATOR = '22222222-2222-4222-8222-222222222222'
const OWNER_B = '33333333-3333-4333-8333-333333333333'

const ROUTES = [
  ['venue photograph', 'venue-photo', 'photo'],
  ['logo', 'logo', 'file'],
] as const

interface World {
  readonly harness: Harness
  /** Every upload that reached its use case and has not been answered yet. */
  readonly held: Array<() => void>
}

const buildWorld = (bodyTimeoutMs = 600_000): World => {
  const held: Array<() => void> = []
  const hold = (): Promise<{ ok: false; error: DomainError }> =>
    new Promise((resolve) => {
      held.push(() => resolve({ ok: false, error: DomainError.invalid('test.cleanup') }))
    })

  const harness = buildHarness({
    config: {
      uploads: {
        maxBytes: 25_000_000,
        maxFiles: 20,
        maxQueuedPhotoRequests: 1_000,
        maxConcurrentRequests: 4,
        maxConcurrentRequestsPerEvent: 3,
        maxConcurrentClipRequests: 4,
        maxConcurrentClipRequestsPerEvent: 3,
        bodyTimeoutMs,
      },
    },
    routes: (app, deps) => {
      app.post('/sign-in/owner', signInAs({ userId: OWNER, email: 'hote@example.test' }))
      app.post('/sign-in/moderator', signInAs({ userId: MODERATOR, email: 'mod@example.test' }))
      app.post('/sign-in/owner-b', signInAs({ userId: OWNER_B, email: 'gala@example.test' }))
      const usecases: HttpUseCases = {
        ...notWiredUseCases(),
        setVenuePhoto: hold,
        setEventLogo: hold,
      }
      app.use(
        '/api',
        eventRoutes({
          deps,
          usecases,
          presenter: {
            publicUrl: deps.config.publicUrl,
            uploadLimits: deps.config.uploads,
            clipLimits: {
              maxBytes: deps.config.clips.maxBytes,
              maxSeconds: deps.config.clips.maxSeconds,
              supported: deps.config.clips.supported,
            },
          },
          creationLimiter: (_req, _res, next) => next(),
        }),
      )
    },
  })
  harness.users.seed(
    aUser({ id: OWNER, email: 'hote@example.test' }),
    aUser({ id: MODERATOR, email: 'mod@example.test' }),
    aUser({ id: OWNER_B, email: 'gala@example.test' }),
  )
  harness.events.seed(
    anEvent({
      id: asEventId('evt-a'),
      ownerId: OWNER,
      slug: SLUG_A,
      joinCode: 'H7K2QM',
      status: 'live',
    }),
    anEvent({
      id: asEventId('evt-b'),
      ownerId: OWNER_B,
      slug: SLUG_B,
      joinCode: 'Z3N9PT',
      status: 'live',
    }),
  )
  harness.memberships.seed(
    { eventId: asEventId('evt-a'), userId: asUserId(MODERATOR), role: 'moderator', grantedAt: AT },
    { eventId: asEventId('evt-a'), userId: asUserId(OWNER), role: 'owner', grantedAt: AT },
    { eventId: asEventId('evt-b'), userId: asUserId(OWNER_B), role: 'owner', grantedAt: AT },
  )
  return { harness, held }
}

const listen = async (world: World): Promise<{ server: Server; port: number }> => {
  const server = createServer(world.harness.app)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return { server, port: (server.address() as { port: number }).port }
}

const signIn = async (port: number, who: string): Promise<string> =>
  new Promise((resolve, reject) => {
    const outgoing = httpRequest(
      { host: '127.0.0.1', port, path: `/sign-in/${who}`, method: 'POST', agent: false },
      (incoming) => {
        incoming.resume()
        const cookie = incoming.headers['set-cookie']?.[0]?.split(';')[0]
        if (cookie === undefined) reject(new Error('no session cookie'))
        else resolve(cookie)
      },
    )
    outgoing.on('error', reject)
    outgoing.end()
  })

interface Answer {
  readonly status: number
  readonly headers: Record<string, string | string[] | undefined>
  readonly body: string
}

/** A multipart PUT that promises 5000 bytes. With `finish`, it sends a complete small body. */
const put = (
  port: number,
  cookie: string,
  slug: string,
  path: string,
  field: string,
  finish: boolean,
): Promise<Answer> =>
  new Promise((resolve, reject) => {
    const head = `--xx\r\nContent-Disposition: form-data; name="${field}"; filename="a.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`
    const tail = '\r\n--xx--\r\n'
    const outgoing = httpRequest(
      {
        host: '127.0.0.1',
        port,
        path: `/api/events/${slug}/${path}`,
        method: 'PUT',
        agent: false,
        headers: {
          cookie,
          'content-type': 'multipart/form-data; boundary=xx',
          ...(finish
            ? { 'content-length': String(head.length + 3 + tail.length) }
            : { 'content-length': '5000' }),
        },
      },
      (incoming) => {
        let body = ''
        incoming.setEncoding('utf8')
        incoming.on('data', (chunk: string) => {
          body += chunk
        })
        incoming.on('end', () =>
          resolve({ status: incoming.statusCode ?? 0, headers: incoming.headers, body }),
        )
      },
    )
    outgoing.on('error', reject)
    outgoing.write(head)
    if (finish) outgoing.end(`abc${tail}`)
  })

/** Long enough for the poll below on a loaded runner, short enough to keep the file quick. */
const POLL = { timeout: 5_000 }

const stop = async (server: Server): Promise<void> => {
  server.closeAllConnections()
  await new Promise<void>((resolve) => server.close(() => resolve()))
}

describe.each(ROUTES)('the %s upload guards (review L4)', (_name, path, field) => {
  it('cuts a body that stalls past the deadline with 408 upload.timedOut, as the guest routes do, and frees the slot', async () => {
    const world = buildWorld(300)
    const { server, port } = await listen(world)
    try {
      const cookie = await signIn(port, 'owner')

      const stalled = await put(port, cookie, SLUG_A, path, field, false)

      expect(stalled.status).toBe(408)
      expect(JSON.parse(stalled.body).error.code).toBe('upload.timedOut')

      // The slot went back with the response: two complete uploads (the event's whole share) now
      // reach the use case instead of 429.
      const next = [
        put(port, cookie, SLUG_A, path, field, true),
        put(port, cookie, SLUG_A, path, field, true),
      ]
      await expect.poll(() => world.held.length, POLL).toBe(2)
      world.held.forEach((release) => release())
      for (const answer of await Promise.all(next)) expect(answer.status).not.toBe(429)
    } finally {
      await stop(server)
    }
  })

  it('refuses an upload past the event slots with 429 upload.busy and Retry-After, as the guest routes do', async () => {
    const world = buildWorld()
    const { server, port } = await listen(world)
    try {
      const cookie = await signIn(port, 'owner')

      const held = [
        put(port, cookie, SLUG_A, path, field, true),
        put(port, cookie, SLUG_A, path, field, true),
      ]
      await expect.poll(() => world.held.length, POLL).toBe(2)

      const third = await put(port, cookie, SLUG_A, path, field, true)

      expect(third.status).toBe(429)
      expect(JSON.parse(third.body).error.code).toBe('upload.busy')
      expect(third.headers['retry-after']).toBe('2')

      world.held.forEach((release) => release())
      await Promise.all(held)
    } finally {
      await stop(server)
    }
  })

  it('answers a caller who may not send it from auth, without taking a slot, while the slots are held', async () => {
    const world = buildWorld()
    const { server, port } = await listen(world)
    try {
      const cookie = await signIn(port, 'owner')
      const moderator = await signIn(port, 'moderator')

      const held = [
        put(port, cookie, SLUG_A, path, field, true),
        put(port, cookie, SLUG_A, path, field, true),
      ]
      await expect.poll(() => world.held.length, POLL).toBe(2)

      // Authorisation comes first: with both of the event's slots taken, a moderator is `403`
      // and a stranger `401`, not `429`.
      const asModerator = await put(port, moderator, SLUG_A, path, field, true)
      const anonymous = await put(port, '', SLUG_A, path, field, true)
      expect(asModerator.status).toBe(403)
      expect(anonymous.status).toBe(401)

      // And they took nothing: one slot given back is enough for the owner's next upload.
      world.held.shift()?.()
      await held[0]
      const next = put(port, cookie, SLUG_A, path, field, true)
      await expect.poll(() => world.held.length, POLL).toBe(2)

      world.held.forEach((release) => release())
      await Promise.all([held[1], next])
    } finally {
      await stop(server)
    }
  })

  it('gives its slot back when the disk guard refuses the upload', async () => {
    const world = buildWorld()
    world.harness.diskSpaceChecker.set('/media', 0)
    const { server, port } = await listen(world)
    try {
      const cookie = await signIn(port, 'owner')

      // Three in a row, one more than the event's two slots: a refusal that kept its slot would
      // turn the third into a 429.
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const refused = await put(port, cookie, SLUG_A, path, field, true)
        expect(refused.status).toBe(413)
        expect(JSON.parse(refused.body).error.code).toBe('storage.boxFull')
      }
    } finally {
      await stop(server)
    }
  })
})

describe('the brand upload pool', () => {
  it('is shared by both routes of an event, so a host can send both at once and not a third', async () => {
    const world = buildWorld()
    const { server, port } = await listen(world)
    try {
      const cookie = await signIn(port, 'owner')

      const photo = put(port, cookie, SLUG_A, 'venue-photo', 'photo', true)
      const logo = put(port, cookie, SLUG_A, 'logo', 'file', true)
      await expect.poll(() => world.held.length, POLL).toBe(2)

      // One pool for both routes, not one each: a third, of either, is refused.
      const third = await put(port, cookie, SLUG_A, 'logo', 'file', true)
      expect(third.status).toBe(429)

      world.held.forEach((release) => release())
      await Promise.all([photo, logo])
    } finally {
      await stop(server)
    }
  })

  it('is four slots box-wide, so one event holding its two leaves another its own', async () => {
    const world = buildWorld()
    const { server, port } = await listen(world)
    try {
      const cookie = await signIn(port, 'owner')
      const cookieB = await signIn(port, 'owner-b')

      const ofA = [
        put(port, cookie, SLUG_A, 'logo', 'file', true),
        put(port, cookie, SLUG_A, 'venue-photo', 'photo', true),
      ]
      await expect.poll(() => world.held.length, POLL).toBe(2)

      const ofB = [
        put(port, cookieB, SLUG_B, 'logo', 'file', true),
        put(port, cookieB, SLUG_B, 'venue-photo', 'photo', true),
      ]
      await expect.poll(() => world.held.length, POLL).toBe(4)

      world.held.forEach((release) => release())
      await Promise.all([...ofA, ...ofB])
    } finally {
      await stop(server)
    }
  })
})
