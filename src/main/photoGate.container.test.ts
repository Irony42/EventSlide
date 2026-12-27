import { mkdtemp, rm } from 'node:fs/promises'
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
 * **The photograph processing gate through the real composition root** (`MAX_CONCURRENT_PHOTO_PROCESSING`):
 * real multipart, real staged files, real `sharp`, real SQLite, and the one gate the container builds.
 *
 * What only the container can break is the wiring: the gate is built from the setting (and not from a
 * number), there is **one** of it, and the HTTP route and the Telegram drain both go through it. The image
 * processor is wrapped (`ContainerOptions.decorate`) to hold every photograph at its first step and count how
 * many are inside at once; the real gate is read for how many are parked behind it, which is how a test
 * knows the others have arrived, without a sleep.
 */

const OWNER = 'hote@example.org'
const PASSWORD = 'un-mot-de-passe-solide'
const TOKEN = '123456789:AAEhBP0av28dHx_2TaQ-9mPzK3l0QbCdEfG'
const GROUP = { id: -1001, type: 'supergroup', title: 'Mariage de Camille' }
const LEA = { id: 42, is_bot: false, first_name: 'Léa', last_name: 'Martin' }

let workDir: string | null = null
let container: Container | null = null
let server: FakeBotApiServer | null = null

afterEach(async () => {
  await container?.dispose()
  container = null
  await server?.stop()
  server = null
  if (workDir !== null) await rm(workDir, { recursive: true, force: true })
  workDir = null
})

/** Holds every photograph at its header until `releaseAll`, and counts how many are inside at once. */
const tapOn = () => {
  let release: () => void = () => undefined
  let open = new Promise<void>((resolve) => {
    release = resolve
  })
  const seen = new WeakMap<Uint8Array, number>()
  const tap = {
    /** Photographs between their header and their last render, now and at most. */
    inside: 0,
    peak: 0,
    /** Photographs held at their header now. */
    held: 0,
    releaseAll: () => {
      release()
      open = Promise.resolve()
    },
    decorate: (real: ImageProcessor): ImageProcessor => ({
      probe: async (bytes) => {
        tap.inside += 1
        tap.peak = Math.max(tap.peak, tap.inside)
        tap.held += 1
        await open
        tap.held -= 1
        return real.probe(bytes)
      },
      render: async (bytes, spec) => {
        const rendered = await real.render(bytes, spec)
        const done = (seen.get(bytes) ?? 0) + 1
        seen.set(bytes, done)
        // A photograph has three variants: after the third it has left the pipeline.
        if (done === 3) tap.inside -= 1
        return rendered
      },
    }),
  }
  return tap
}

const csrfOf = (headers: Record<string, unknown>): string | undefined => {
  const raw = headers['set-cookie']
  const cookies = Array.isArray(raw) ? raw.map(String) : typeof raw === 'string' ? [raw] : []
  const found = cookies.find((cookie) => cookie.startsWith(`${CSRF_COOKIE}=`))
  return found === undefined
    ? undefined
    : decodeURIComponent(found.slice(CSRF_COOKIE.length + 1).split(';')[0] ?? '')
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

const count = (booted: Container, sql: string): number =>
  (booted.db.prepare(sql).get() as { n: number }).n

interface Scene {
  readonly booted: Container
  readonly tap: ReturnType<typeof tapOn>
  /** The container's real gate, before any decoration. */
  readonly gate: () => PhotoProcessingGate
  readonly slug: string
  readonly joinCode: string
  /** One photograph in its own request, started now, answered when the request ends. */
  readonly send: (red: number) => Promise<request.Response>
}

const scene = async (extra: Record<string, string> = {}): Promise<Scene> => {
  workDir = await mkdtemp(join(tmpdir(), 'eventslide-photogate-'))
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
      // Room for every request to be admitted: the gate is what bounds the processing, not the slots.
      MAX_CONCURRENT_UPLOAD_REQUESTS: '12',
      MAX_CONCURRENT_UPLOAD_REQUESTS_PER_EVENT: '12',
      UPLOAD_RATE_LIMIT_PER_MINUTE: '100',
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

  // Three guests, sending in turn: one guest may hold only some of the upload places.
  const guests = await Promise.all(
    ['Léa', 'Noé', 'Zoé'].map(async (displayName) => {
      const agent = request.agent(booted.app)
      const csrf = csrfOf((await agent.get('/api/auth/me')).headers) ?? ''
      const joined = await agent
        .post('/api/join')
        .set(CSRF_HEADER, csrf)
        .send({ joinCode: created.value.joinCode.value, displayName })
      expect(joined.status, JSON.stringify(joined.body)).toBe(200)
      return { agent, csrf }
    }),
  )
  let sent = 0

  return {
    booted,
    tap,
    gate: () => {
      if (realGate === null) throw new Error('the container never built its gate')
      return realGate
    },
    slug,
    joinCode: created.value.joinCode.value,
    send: async (red) => {
      const { agent, csrf } = guests[sent++ % guests.length] as (typeof guests)[number]
      const photo = await aJpeg(red)
      return agent
        .post(`/api/events/${slug}/photos`)
        .set(CSRF_HEADER, csrf)
        .attach('photos', photo, `p${red}.jpg`)
    },
  }
}

describe('the photograph processing gate in the composition root', () => {
  it('lets two photographs be processed at once by default, parks the other four, and accepts all six', async () => {
    const s = await scene()

    const six = [10, 40, 70, 100, 130, 160].map((red) => s.send(red))
    await expect.poll(() => [s.tap.held, s.gate().waiting()]).toEqual([2, 4])

    // Held at the header: two inside, four parked behind the gate, and nothing else got in.
    expect(s.tap.peak).toBe(2)
    s.tap.releaseAll()
    const answers = await Promise.all(six)

    expect(answers.map((answer) => answer.status)).toEqual([201, 201, 201, 201, 201, 201])
    expect(answers.flatMap((a) => a.body.results.map((r: { status: string }) => r.status))).toEqual(
      ['accepted', 'accepted', 'accepted', 'accepted', 'accepted', 'accepted'],
    )
    expect(s.tap.peak).toBe(2)
    expect(s.tap.inside).toBe(0)
    expect(count(s.booted, 'SELECT COUNT(*) AS n FROM photos')).toBe(6)
  })

  it('is built from MAX_CONCURRENT_PHOTO_PROCESSING, not from a number of the container’s own', async () => {
    const s = await scene({ MAX_CONCURRENT_PHOTO_PROCESSING: '3' })

    const six = [10, 40, 70, 100, 130, 160].map((red) => s.send(red))
    await expect.poll(() => [s.tap.held, s.gate().waiting()]).toEqual([3, 3])

    expect(s.tap.peak).toBe(3)
    s.tap.releaseAll()
    expect((await Promise.all(six)).map((answer) => answer.status)).toEqual([
      201, 201, 201, 201, 201, 201,
    ])
    expect(s.tap.peak).toBe(3)
  })

  it('puts the HTTP route and the Telegram drain behind one gate, so together they never pass the setting', async () => {
    server = new FakeBotApiServer({ token: TOKEN })
    const baseUrl = await server.start()
    server.hold('big', await aJpeg(200))
    const s = await scene({
      MAX_CONCURRENT_PHOTO_PROCESSING: '1',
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

    // One photograph from the web holds the only permit...
    const web = s.send(20)
    await expect.poll(() => s.tap.held).toBe(1)
    // ...and one posted in the group arrives behind it, and waits at the same gate.
    server.push({
      message: {
        message_id: 2,
        chat: GROUP,
        from: LEA,
        photo: [{ file_id: 'big', width: 320, height: 240, file_size: 500 }],
      },
    })
    await expect.poll(() => s.gate().waiting()).toBe(1)

    expect(s.tap.held).toBe(1)
    expect(s.tap.peak).toBe(1)
    s.tap.releaseAll()
    expect((await web).status).toBe(201)
    await expect.poll(() => count(s.booted, 'SELECT COUNT(*) AS n FROM photos')).toBe(2)
    expect(s.tap.peak).toBe(1)
  })
})
