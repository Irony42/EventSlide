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
        maxConcurrentRequests: 4,
        maxConcurrentRequestsPerEvent: 3,
        bodyTimeoutMs,
      },
    },
    routes: (app, deps) => {
      app.post('/sign-in/owner', signInAs({ userId: OWNER, email: 'hote@example.test' }))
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

describe.each(ROUTES)('the %s upload guards (review L4)', (_name, path, field) => {
  it('cuts a body that stalls past the deadline with 408 upload.timedOut, as the guest routes do, and frees the slot', async () => {
    const world = buildWorld(150)
    const { server, port } = await listen(world)
    try {
      const cookie = await signIn(port, 'owner')

      const stalled = await put(port, cookie, SLUG_A, path, field, false)

      expect(stalled.status).toBe(408)
      expect(JSON.parse(stalled.body).error.code).toBe('upload.timedOut')

      // The slot went back with the response: a complete upload now reaches the use case.
      const next = put(port, cookie, SLUG_A, path, field, true)
      await expect.poll(() => world.held.length).toBe(1)
      world.held.forEach((release) => release())
      expect((await next).status).not.toBe(429)
    } finally {
      server.closeAllConnections()
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })

  it('refuses an upload past the event slot with 429 upload.busy and Retry-After, as the guest routes do', async () => {
    const world = buildWorld()
    const { server, port } = await listen(world)
    try {
      const cookie = await signIn(port, 'owner')

      const first = put(port, cookie, SLUG_A, path, field, true)
      await expect.poll(() => world.held.length).toBe(1)

      const second = await put(port, cookie, SLUG_A, path, field, true)

      expect(second.status).toBe(429)
      expect(JSON.parse(second.body).error.code).toBe('upload.busy')
      expect(second.headers['retry-after']).toBe('2')

      world.held.forEach((release) => release())
      await first
    } finally {
      server.closeAllConnections()
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })
})

describe('the brand upload pool', () => {
  it('is shared by both routes of an event, and does not starve another event', async () => {
    const world = buildWorld()
    // The venue photograph holds the event's slot, so the logo of the same event is refused: one
    // pool for both routes, not one each.
    const { server, port } = await listen(world)
    try {
      const cookie = await signIn(port, 'owner')
      const cookieB = await signIn(port, 'owner-b')

      const photo = put(port, cookie, SLUG_A, 'venue-photo', 'photo', true)
      await expect.poll(() => world.held.length).toBe(1)

      const logo = await put(port, cookie, SLUG_A, 'logo', 'file', true)
      expect(logo.status).toBe(429)

      // Another event is not starved by it.
      const other = put(port, cookieB, SLUG_B, 'logo', 'file', true)
      await expect.poll(() => world.held.length).toBe(2)

      world.held.forEach((release) => release())
      await Promise.all([photo, other])
    } finally {
      server.closeAllConnections()
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })
})
