import { EventEmitter } from 'node:events'
import http from 'node:http'
import { readdirSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { afterEach, describe, expect, it } from 'vitest'
import type { ImageProcessor } from '../application/ports/imageProcessor'
import type { PhotoProcessingGate } from '../application/ports/photoProcessingGate'
import { asUserId } from '../domain/shared/ids'
import { FakeBotApiServer } from '../infrastructure/channels/telegram/testing/fakeBotApiServer'
import { loadConfig } from '../infrastructure/config/env'
import { CSRF_COOKIE, CSRF_HEADER } from '../interface/http/middleware/csrf'
import request from '../interface/http/testing/request'
import { createContainer, type Container } from './container'

/**
 * **A full queue at the photograph gate refuses the next upload at admission**, through the real
 * composition root: real multipart on a real listener, real staged files, real `sharp`, real SQLite and
 * the one gate the container builds.
 *
 * The case it exists for: a client that sends its whole body and hangs up. Its slot is free the moment
 * the connection closes, its request keeps waiting at the gate with its files on disk. The image processor
 * is held at its first step (`ContainerOptions.decorate`), the gate is read for how many are parked behind
 * it, and the clients are real sockets that leave after the last byte.
 */

const OWNER = 'hote@example.org'
const PASSWORD = 'un-mot-de-passe-solide'
const TOKEN = '123456789:AAEhBP0av28dHx_2TaQ-9mPzK3l0QbCdEfG'
const GROUP = { id: -1001, type: 'supergroup', title: 'Mariage de Camille' }
const LEA = { id: 42, is_bot: false, first_name: 'Léa', last_name: 'Martin' }
const BOUNDARY = '----queuebound'

let workDir: string | null = null
let container: Container | null = null
let listener: http.Server | null = null
let server: FakeBotApiServer | null = null
const sockets: http.ClientRequest[] = []

afterEach(async () => {
  for (const open of sockets.splice(0)) open.destroy()
  listener?.closeAllConnections()
  await new Promise<void>((resolve) =>
    listener === null ? resolve() : listener.close(() => resolve()),
  )
  listener = null
  await container?.dispose()
  container = null
  await server?.stop()
  server = null
  if (workDir !== null) await rm(workDir, { recursive: true, force: true })
  workDir = null
})

/** Holds every photograph at its header until `releaseAll`. */
const tapOn = () => {
  let release: () => void = () => undefined
  let open = new Promise<void>((resolve) => {
    release = resolve
  })
  const tap = {
    held: 0,
    releaseAll: () => {
      release()
      open = Promise.resolve()
    },
    decorate: (real: ImageProcessor): ImageProcessor => ({
      probe: async (bytes) => {
        tap.held += 1
        await open
        tap.held -= 1
        return real.probe(bytes)
      },
      render: (bytes, spec) => real.render(bytes, spec),
    }),
  }
  return tap
}

const cookiesOf = (headers: Record<string, unknown>): string[] => {
  const raw = headers['set-cookie']
  return (Array.isArray(raw) ? raw.map(String) : typeof raw === 'string' ? [raw] : []).map(
    (cookie) => cookie.split(';')[0] ?? '',
  )
}

const aJpeg = (red: number): Promise<Buffer> =>
  sharp({
    create: {
      width: 320,
      height: 240,
      channels: 3,
      background: { r: red, g: 40, b: 90 },
      noise: { type: 'gaussian', mean: 128, sigma: 40 },
    },
  })
    .jpeg()
    .toBuffer()

const multipart = (photos: readonly Buffer[], name: string): Buffer =>
  Buffer.concat([
    ...photos.flatMap((photo, index) => [
      Buffer.from(
        `--${BOUNDARY}\r\nContent-Disposition: form-data; name="photos"; filename="${index}-${name}"\r\n` +
          `Content-Type: image/jpeg\r\n\r\n`,
      ),
      photo,
      Buffer.from('\r\n'),
    ]),
    Buffer.from(`--${BOUNDARY}--\r\n`),
  ])

const count = (booted: Container, sql: string): number =>
  (booted.db.prepare(sql).get() as { n: number }).n

interface Scene {
  readonly booted: Container
  readonly tap: ReturnType<typeof tapOn>
  readonly gate: () => PhotoProcessingGate
  readonly joinCode: string
  /** What is staged on disk now (every request's files stay there until its handler is done). */
  readonly staged: () => string[]
  /**
   * A whole upload of `files` photographs whose client leaves **once the server says the request is
   * parked** (`parked` turns true: the processor holds its first photograph, or the gate counts it
   * among the waiters), and resolves once the server has seen the connection close, which is when the
   * slot is free. No timer: the next request may only be sent after that, or it would meet the slot.
   */
  readonly sendAndHangUp: (red: number, parked: () => boolean, files?: number) => Promise<void>
  /** A complete upload to `route`, answered by whatever that route answers. Status only. */
  readonly sendWhole: (route: string) => Promise<number>
  /** A photograph upload that waits for its answer, as a phone that stays does. */
  readonly send: (red: number) => Promise<request.Response>
  /** Starts an upload and answers with the head of the response alone: no byte of its body is ever sent. */
  readonly sendNoBody: () => Promise<{
    readonly status: number
    readonly headers: http.IncomingHttpHeaders
    readonly body: { readonly error: { readonly code: string } }
  }>
}

const scene = async (extra: Record<string, string> = {}): Promise<Scene> => {
  workDir = await mkdtemp(join(tmpdir(), 'eventslide-queuebound-'))
  const tap = tapOn()
  let realGate: PhotoProcessingGate | null = null
  const booted = await createContainer(
    loadConfig({
      NODE_ENV: 'test',
      LOG_LEVEL: 'fatal',
      DATABASE_PATH: join(workDir, 'eventslide.sqlite'),
      MEDIA_ROOT: join(workDir, 'media'),
      FFMPEG_PATH: join(workDir, 'no-ffmpeg-here'),
      FFPROBE_PATH: join(workDir, 'no-ffprobe-here'),
      SITE_ADMIN: 'on',
      BOOTSTRAP_OWNER_EMAIL: OWNER,
      BOOTSTRAP_OWNER_PASSWORD: PASSWORD,
      // Two slots, so the bound is 4; one photograph processed at once.
      MAX_CONCURRENT_UPLOAD_REQUESTS: '2',
      MAX_CONCURRENT_UPLOAD_REQUESTS_PER_EVENT: '1',
      MAX_CONCURRENT_PHOTO_PROCESSING: '1',
      // Neither the clip bucket nor anything else may stand for the photograph total.
      MAX_CONCURRENT_CLIP_UPLOAD_REQUESTS: '5',
      MAX_CONCURRENT_CLIP_UPLOAD_REQUESTS_PER_EVENT: '5',
      UPLOAD_RATE_LIMIT_PER_MINUTE: '600',
      UPLOAD_RATE_LIMIT_PER_IP_PER_MINUTE: '600',
      ...extra,
    }),
    {
      decorate: {
        imageProcessor: tap.decorate,
        photoProcessingGate: (real) => {
          realGate = real
          return real
        },
      },
    },
  )
  container = booted
  booted.db.prepare('UPDATE users SET must_change_password = 0').run()
  const ownerId =
    booted.db
      .prepare<[string], { readonly id: string }>('SELECT id FROM users WHERE email = ?')
      .get(OWNER)?.id ?? ''
  const slug = 'mariage-de-camille'
  const created = await booted.usecases.createEvent({
    ownerId: asUserId(ownerId),
    name: slug,
    slug,
  })
  if (!created.ok) throw new Error(`fixture rejected: ${created.error.code}`)
  booted.db
    .prepare(
      `UPDATE events SET status = 'live', opened_at = ?, settings = json_set(settings, '$.moderation', 'auto', '$.allowTelegram', json('true')) WHERE id = ?`,
    )
    .run(new Date().toISOString(), created.value.id)

  const me = await request(booted.app).get('/api/auth/me')
  const jar = new Map<string, string>()
  const keep = (headers: Record<string, unknown>): void => {
    for (const pair of cookiesOf(headers)) jar.set(pair.split('=')[0] ?? '', pair)
  }
  keep(me.headers)
  const csrf = decodeURIComponent((jar.get(CSRF_COOKIE) ?? '').slice(CSRF_COOKIE.length + 1))
  const joined = await request(booted.app)
    .post('/api/join')
    .set('Cookie', [...jar.values()])
    .set(CSRF_HEADER, csrf)
    .send({ joinCode: created.value.joinCode.value, displayName: 'Léa' })
  expect(joined.status, JSON.stringify(joined.body)).toBe(200)
  keep(joined.headers)
  const cookie = [...jar.values()].join('; ')

  const live = http.createServer(booted.app)
  await new Promise<void>((resolve) => live.listen(0, '127.0.0.1', resolve))
  listener = live
  const port = (live.address() as AddressInfo).port
  const path = `/api/events/${slug}/photos`

  // The server's own word that a response is over: the slot limiter frees its slot from the same event.
  // Listeners run in turn, and whoever waits on this continues after all of them have run.
  const closes = new EventEmitter()
  live.on('request', (_req, res) => {
    res.once('close', () => closes.emit('closed'))
  })
  /** Resolves when the server has closed the next response to end: listen before it can happen. */
  const nextClose = (): Promise<void> => new Promise((resolve) => closes.once('closed', resolve))
  const hangUp = async (
    call: http.ClientRequest,
    closed: Promise<void> = nextClose(),
  ): Promise<void> => {
    call.destroy()
    await closed
  }

  const open = (route: string, length: number): http.ClientRequest => {
    const call = http.request({
      host: '127.0.0.1',
      port,
      method: 'POST',
      path: route,
      headers: {
        cookie,
        [CSRF_HEADER]: csrf,
        'content-type': `multipart/form-data; boundary=${BOUNDARY}`,
        'content-length': length,
      },
    })
    call.on('error', () => undefined)
    sockets.push(call)
    return call
  }

  return {
    booted,
    tap,
    gate: () => {
      if (realGate === null) throw new Error('the container never built its gate')
      return realGate
    },
    joinCode: created.value.joinCode.value,
    staged: () => {
      try {
        return readdirSync(join(workDir ?? '', 'media', '.uploads'))
      } catch {
        return []
      }
    },
    sendAndHangUp: async (red, parked, files = 1) => {
      const photos = await Promise.all(
        Array.from({ length: files }, (_, index) => aJpeg(red + index)),
      )
      const body = multipart(photos, `p${red}.jpg`)
      const call = open(path, body.length)
      call.end(body)
      await expect.poll(parked, { timeout: 20_000 }).toBe(true)
      await hangUp(call)
    },
    sendWhole: (route) =>
      new Promise((resolve, reject) => {
        const body = multipart([Buffer.from('not a clip')], 'x.bin')
        const call = open(route, body.length)
        call.on('response', (response) => {
          response.resume()
          response.on('end', () => resolve(response.statusCode ?? 0))
        })
        call.on('error', reject)
        call.end(body)
      }),
    send: async (red) => {
      const photo = await aJpeg(red)
      return request(booted.app)
        .post(path)
        .set('Cookie', cookie)
        .set(CSRF_HEADER, csrf)
        .attach('photos', photo, `p${red}.jpg`)
    },
    sendNoBody: () =>
      new Promise((resolve, reject) => {
        // A body of a megabyte is announced and not one byte of it is sent.
        const call = open(path, 1_000_000)
        // A refusal closes its response as soon as it is sent, before the client has read it.
        const closed = nextClose()
        call.on('response', (response) => {
          let text = ''
          response.on('data', (chunk: Buffer) => (text += chunk.toString()))
          response.on('end', () => {
            void hangUp(call, closed).then(() =>
              resolve({
                status: response.statusCode ?? 0,
                headers: response.headers,
                body: text === '' ? { error: { code: '' } } : JSON.parse(text),
              }),
            )
          })
        })
        call.on('error', reject)
        call.flushHeaders()
      }),
  }
}

/** Fills the queue: one photograph held at the gate and `waiters` hung-up requests behind it. */
const fill = async (s: Scene, waiters: number, files = 1): Promise<void> => {
  await s.sendAndHangUp(10, () => s.tap.held === 1, files)
  await expect.poll(() => [s.tap.held, s.gate().waiting()]).toEqual([1, 0])
  for (let k = 1; k <= waiters; k += 1) {
    await s.sendAndHangUp(10 + k * 20, () => s.gate().waiting() === k, files)
    await expect.poll(() => [s.tap.held, s.gate().waiting()]).toEqual([1, k])
  }
}

// Nothing here is decided by a timer; the ceiling is only for a machine under heavy load.
describe('a full photograph queue in the composition root', { timeout: 60_000 }, () => {
  it('piles up hung-up requests past the slots, then refuses the next upload before its body is read', async () => {
    const s = await scene()

    // Five requests, two slots: they can only all be waiting if each hung-up request gave its slot back.
    await fill(s, 4)
    expect(s.gate().waiting()).toBe(4)
    expect(s.gate().waiting()).toBeGreaterThan(2)
    const stagedBefore = s.staged()
    expect(stagedBefore).toHaveLength(5)

    const refused = await s.sendNoBody()

    expect(refused.status).toBe(429)
    expect(refused.body.error.code).toBe('upload.busy')
    expect(refused.headers['retry-after']).toBe('20')
    // Answered with no body sent, and nothing staged for it.
    expect(s.staged()).toEqual(stagedBefore)
    expect(s.gate().waiting()).toBe(4)
  })

  it('does not keep a slot for a request it refused', async () => {
    const s = await scene()
    await fill(s, 4)

    // More refusals than there are slots (2): a slot kept by each would leave none.
    for (let k = 0; k < 4; k += 1) expect((await s.sendNoBody()).status).toBe(429)

    s.tap.releaseAll()
    await expect.poll(() => s.gate().waiting()).toBe(0)
    await expect
      .poll(() => count(s.booted, 'SELECT COUNT(*) AS n FROM photos'), { timeout: 20_000 })
      .toBe(5)
    const accepted = await s.send(200)
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(201)
    expect(accepted.body.results.map((r: { status: string }) => r.status)).toEqual(['accepted'])
  })

  it('accepts uploads again as soon as the queue is below its bound', async () => {
    const s = await scene()
    await fill(s, 4)
    expect((await s.sendNoBody()).status).toBe(429)

    s.tap.releaseAll()
    await expect.poll(() => s.gate().waiting()).toBe(0)

    expect((await s.send(220)).status).toBe(201)
  })

  it('stops one request short of the bound: 3 waiting is admitted, 4 is not', async () => {
    const s = await scene()
    await fill(s, 3)

    // Below the bound: the next request is let in (and, its client leaving, waits too).
    await s.sendAndHangUp(150, () => s.gate().waiting() === 4)
    await expect.poll(() => s.gate().waiting()).toBe(4)
    expect((await s.sendNoBody()).status).toBe(429)
  })

  it('never refuses a clip or a voice message because photographs are queued', async () => {
    const s = await scene()
    await fill(s, 4)
    const base = '/api/events/mariage-de-camille'

    const clip = await s.sendWhole(`${base}/clips`)
    const voice = await s.sendWhole(`${base}/guestbook/voice`)

    // Complete requests, answered by the routes themselves, whatever they say to a file that is not a
    // clip: neither is the photograph queue's refusal, and both routes exist. Nothing here waits on a timer.
    expect([clip, voice]).not.toContain(429)
    expect([clip, voice]).not.toContain(404)
  })

  it('counts a request once while it waits, however many files it carries', async () => {
    const s = await scene()

    // Five requests of three photographs each: nine files are staged behind the one the processor holds,
    // and the queue holds four requests, not twelve photographs.
    await fill(s, 4, 3)

    expect(s.gate().waiting()).toBe(4)
    expect(s.booted.photoQueueDepth()).toBe(4)
    expect((await s.sendNoBody()).status).toBe(429)
  })

  it('admits a request that carries many files while the queue is below its bound', async () => {
    const s = await scene()
    await fill(s, 3, 3)

    // Three waiting requests of three files: the bound is 4 requests, so the next one is let in.
    await s.sendAndHangUp(150, () => s.gate().waiting() === 4, 3)

    expect(s.gate().waiting()).toBe(4)
  })

  it('counts the Telegram worker in the queue, and never refuses it', async () => {
    server = new FakeBotApiServer({ token: TOKEN })
    const baseUrl = await server.start()
    server.hold('big', await aJpeg(200))
    // One slot: the bound is 2.
    const s = await scene({
      MAX_CONCURRENT_UPLOAD_REQUESTS: '1',
      MAX_CONCURRENT_UPLOAD_REQUESTS_PER_EVENT: '1',
      MAX_CONCURRENT_CLIP_UPLOAD_REQUESTS: '1',
      MAX_CONCURRENT_CLIP_UPLOAD_REQUESTS_PER_EVENT: '1',
      TELEGRAM_BOT_TOKEN: TOKEN,
      TELEGRAM_API_BASE_URL: baseUrl,
    })
    server.push({
      message: { message_id: 1, chat: GROUP, from: LEA, text: `/soiree ${s.joinCode}` },
    })
    s.booted.telegram?.start()
    await expect
      .poll(() =>
        count(s.booted, 'SELECT COUNT(*) AS n FROM channel_bindings WHERE unbound_at IS NULL'),
      )
      .toBe(1)

    await s.sendAndHangUp(20, () => s.tap.held === 1)
    await expect.poll(() => [s.tap.held, s.gate().waiting()]).toEqual([1, 0])
    server.push({
      message: {
        message_id: 2,
        chat: GROUP,
        from: LEA,
        photo: [{ file_id: 'big', width: 320, height: 240, file_size: 500 }],
      },
    })
    await expect.poll(() => s.gate().waiting()).toBe(1)
    await s.sendAndHangUp(60, () => s.gate().waiting() === 2)
    await expect.poll(() => s.gate().waiting()).toBe(2)

    // The queue holds one photograph of the group and one of the web: the web is now refused...
    expect((await s.sendNoBody()).status).toBe(429)
    // ...and the group's photograph was not: all three end up stored.
    s.tap.releaseAll()
    await expect
      .poll(() => count(s.booted, 'SELECT COUNT(*) AS n FROM photos'), { timeout: 20_000 })
      .toBe(3)
  })

  it('reads the depth from the container, one function over the one gate', async () => {
    const s = await scene()
    expect(s.booted.photoQueueDepth()).toBe(0)

    await fill(s, 2)

    expect(s.booted.photoQueueDepth()).toBe(2)
    expect(s.booted.photoQueueDepth()).toBe(s.gate().waiting())
  })
})
