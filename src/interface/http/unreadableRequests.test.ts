import { mkdtemp, readdir, rm } from 'node:fs/promises'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { brotliCompressSync, gzipSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CapturingLogger } from '../../application/testing/capturingLogger'
import { aGuest, aUser, anEvent } from '../../application/testing/builders'
import { asEventId, asUserId } from '../../domain/shared/ids'
import { GUEST_COOKIE } from './middleware/authz'
import { CSRF_HEADER } from './middleware/csrf'
import request from './testing/request'
import { buildServerHarness, type ServerHarness } from './testing/serverHarness'
import { anonymousCaller, signedInAs, signInByAddress } from './testing/signIn'

/**
 * A request the server cannot read is the caller's mistake: `400`, logged as one. A disk that will
 * not take the bytes, or a bug of ours, is not: `500`, with its line in the error log. Both halves
 * are asked here through the real `buildServer`, so the middleware order is the one in production.
 */

const SLUG = 'mariage'
const OWNER = '11111111-1111-4111-8111-111111111111'

let staging: string
let logger: CapturingLogger
let server: ServerHarness

beforeEach(async () => {
  staging = await mkdtemp(join(tmpdir(), 'eventslide-unreadable-'))
  logger = new CapturingLogger()
  server = buildServerHarness({
    logger,
    config: {
      clips: { maxBytes: 80_000_000, maxSeconds: 15, supported: true, uploadTempDir: staging },
      voice: { maxBytes: 4_000_000, uploadTempDir: staging },
    },
    usecases: {
      recordEngagement: async () => {},
      authenticateUser: signInByAddress({ 'hote@example.test': OWNER }),
    },
  })
  server.events.seed(anEvent({ slug: SLUG }))
  server.guests.seed(aGuest({ id: 'guest-1', eventId: 'event-1' }))
  server.users.seed(aUser({ id: OWNER, email: 'hote@example.test' }))
  server.memberships.seed({
    eventId: asEventId('event-1'),
    userId: asUserId(OWNER),
    role: 'owner',
    grantedAt: server.clock.now(),
  })
})

afterEach(async () => {
  await rm(staging, { recursive: true, force: true })
})

const errorLines = () => logger.lines.filter((line) => line.level === 'error')

const UNREADABLE_BODIES: ReadonlyArray<readonly [string, string, Buffer]> = [
  ['a plain body declared gzip', 'gzip', Buffer.from('not compressed')],
  ['a plain body declared deflate', 'deflate', Buffer.from('not compressed')],
  ['a plain body declared br', 'br', Buffer.from('not compressed')],
  ['a plain body declared zstd', 'zstd', Buffer.from('not compressed')],
  ['a gzip body cut short', 'gzip', gzipSync('{"joinCode":"H7K2QM"}').subarray(0, 12)],
  ['a br body cut short', 'br', brotliCompressSync('{"joinCode":"H7K2QM"}').subarray(0, 6)],
]

describe('a compressed JSON body that does not decompress', () => {
  describe.each(['/api/join', '/api/auth/login', '/api/signup', '/api/i/abc/rsvp'])(
    'on %s',
    (path) => {
      it.each(UNREADABLE_BODIES)(
        'answers 400 to %s, and logs no error',
        async (_, encoding, body) => {
          const response = await request(server.app)
            .post(path)
            .set('Content-Type', 'application/json')
            .set('Content-Encoding', encoding)
            .serialize((value: Buffer) => value as unknown as string)
            .send(body)

          expect(response.status).toBe(400)
          expect(response.body.error.code).toBe('request.invalid')
          expect(errorLines()).toEqual([])
        },
      )
    },
  )
})

/** Each upload route, the part name it takes and who may call it. */
const UPLOAD_ROUTES = [
  { method: 'post', path: `/api/events/${SLUG}/photos`, field: 'photos', caller: 'guest' },
  { method: 'post', path: `/api/events/${SLUG}/clips`, field: 'clip', caller: 'guest' },
  { method: 'post', path: `/api/events/${SLUG}/guestbook/voice`, field: 'voice', caller: 'guest' },
  { method: 'put', path: `/api/events/${SLUG}/logo`, field: 'file', caller: 'owner' },
  { method: 'put', path: `/api/events/${SLUG}/venue-photo`, field: 'photo', caller: 'owner' },
] as const

type UploadRoute = (typeof UPLOAD_ROUTES)[number]

const send = async (route: UploadRoute, contentType: string, body: Buffer) => {
  const caller =
    route.caller === 'owner'
      ? await signedInAs(server.app, 'hote@example.test')
      : await anonymousCaller(server.app)
  const call = caller.agent[route.method](route.path)
    .set(CSRF_HEADER, caller.csrf)
    .set('Content-Type', contentType)
    .serialize((value: Buffer) => value as unknown as string)
  if (route.caller === 'guest') {
    const token = server.issueGuestToken('event-1', 'guest-1')
    void call.set('Cookie', [`${GUEST_COOKIE}=${token}`, `es_csrf=${caller.csrf}`].join('; '))
  }
  return call.send(body)
}

const part = (disposition: string, content = 'abc'): Buffer =>
  Buffer.from(`--x\r\n${disposition}\r\n\r\n${content}\r\n--x--\r\n`, 'latin1')

const MALFORMED: ReadonlyArray<readonly [string, string, (route: UploadRoute) => Buffer]> = [
  ['no boundary', 'multipart/form-data', () => Buffer.from('abc')],
  ['a body cut short', 'multipart/form-data; boundary=x', () => Buffer.from('--x\r\ngarbage')],
  [
    'a file cut short',
    'multipart/form-data; boundary=x',
    (route) =>
      Buffer.from(
        `--x\r\nContent-Disposition: form-data; name="${route.field}"; filename="a.jpg"\r\n\r\nabc`,
      ),
  ],
  [
    'a zero byte in a part header',
    'multipart/form-data; boundary=x',
    (route) => part(`Content-Disposition: form-data; name="${route.field}"; filename="a\0.jpg"`),
  ],
  [
    'a part with no name',
    'multipart/form-data; boundary=x',
    () => part('Content-Disposition: form-data; filename="a.jpg"'),
  ],
  ['another multipart type', 'multipart/mixed; boundary=x', () => Buffer.from('abc')],
]

describe.each(UPLOAD_ROUTES)('a malformed multipart body on $method $path', (route) => {
  it.each(MALFORMED)('answers 400 to %s, and keeps no file', async (_, contentType, body) => {
    const response = await send(route, contentType, body(route))

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('upload.rejected')
    expect(errorLines()).toEqual([])
    expect(await readdir(staging)).toEqual([])
  })
})

describe('an upload whose sender hangs up', () => {
  it('is logged as abandoned, not as a body we could not read', async () => {
    const listener = server.app.listen(0, '127.0.0.1')
    await new Promise<void>((resolve) => listener.once('listening', () => resolve()))
    try {
      const caller = await anonymousCaller(server.app)
      const token = server.issueGuestToken('event-1', 'guest-1')
      const outgoing = http.request({
        port: (listener.address() as AddressInfo).port,
        host: '127.0.0.1',
        method: 'POST',
        path: `/api/events/${SLUG}/clips`,
        headers: {
          [CSRF_HEADER]: caller.csrf,
          Cookie: `${GUEST_COOKIE}=${token}; es_csrf=${caller.csrf}`,
          'Content-Type': 'multipart/form-data; boundary=x',
          'Content-Length': '1000',
        },
      })
      outgoing.on('error', () => {})
      outgoing.write(
        '--x\r\nContent-Disposition: form-data; name="clip"; filename="a.mp4"\r\n\r\nabc',
      )
      // The part is being staged, so the server is in the middle of reading it.
      await vi.waitFor(async () => expect(await readdir(staging)).toHaveLength(1))
      outgoing.destroy()

      await vi.waitFor(() =>
        expect(logger.messages('info')).toContain('request abandoned by client'),
      )
      expect(errorLines()).toEqual([])
    } finally {
      listener.close()
    }
  })
})

describe('an upload the disk cannot take', () => {
  it('stays a logged 500', async () => {
    await rm(staging, { recursive: true, force: true })

    const response = await send(
      UPLOAD_ROUTES[1],
      'multipart/form-data; boundary=x',
      part('Content-Disposition: form-data; name="clip"; filename="a.mp4"'),
    )

    expect(response.status).toBe(500)
    expect(response.body.error.code).toBe('server.unexpected')
    expect(logger.messages('error')).toContain('unhandled error')
  })
})
