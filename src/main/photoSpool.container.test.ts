import { createHash } from 'node:crypto'
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import sharp from 'sharp'
import request from '../interface/http/testing/request'
import { afterEach, describe, expect, it } from 'vitest'
import { asEventId, asGuestId, asUserId } from '../domain/shared/ids'
import { loadConfig } from '../infrastructure/config/env'
import { CSRF_COOKIE, CSRF_HEADER } from '../interface/http/middleware/csrf'
import { toUploadResponseDto } from '../interface/http/presenters/presenters'
import { createContainer, type Container } from './container'

/**
 * **The photo upload through the real composition root**: real multipart, real files staged under
 * `MEDIA_ROOT/.uploads`, real `sharp`, real SQLite, real media files.
 *
 * What the spool must not change, held against the path that never touches the disk: a file
 * handed to the use case as bytes (`{ bytes }`, what the route did before it staged).
 *
 * - a mixed batch answers what the same batch answers when it is handed over as bytes;
 * - the files stored for `original`, `display` and `thumb` are the same bytes, so the same
 *   content hash, under the same names;
 * - and no staged file is left behind by either.
 */

const OWNER = 'hote@example.org'
const PASSWORD = 'un-mot-de-passe-solide'

let workDir: string | null = null
let container: Container | null = null

afterEach(async () => {
  await container?.dispose()
  container = null
  if (workDir !== null) await rm(workDir, { recursive: true, force: true })
  workDir = null
})

const csrfOf = (headers: Record<string, unknown>): string | undefined => {
  const raw = headers['set-cookie']
  const cookies = Array.isArray(raw) ? raw.map(String) : typeof raw === 'string' ? [raw] : []
  const found = cookies.find((cookie) => cookie.startsWith(`${CSRF_COOKIE}=`))
  return found === undefined
    ? undefined
    : decodeURIComponent(found.slice(CSRF_COOKIE.length + 1).split(';')[0] ?? '')
}

const aBrowser = async (booted: Container) => {
  const agent = request.agent(booted.app)
  let csrf = csrfOf((await agent.get('/api/auth/me')).headers) ?? ''
  const note = (response: request.Response): request.Response => {
    csrf = csrfOf(response.headers) ?? csrf
    return response
  }
  return {
    post: async (path: string, body: object = {}) =>
      note(await agent.post(path).set(CSRF_HEADER, csrf).send(body)),
    upload: async (path: string, files: ReadonlyArray<readonly [Buffer, string]>) => {
      const call = agent.post(path).set(CSRF_HEADER, csrf)
      for (const [bytes, name] of files) call.attach('photos', bytes, name)
      return note(await call)
    },
  }
}

const SLUGS = ['mariage-de-camille', 'gala-annuel'] as const

const scene = async () => {
  workDir = await mkdtemp(join(tmpdir(), 'eventslide-photospool-'))
  const mediaRoot = join(workDir, 'media')
  const booted = await createContainer(
    loadConfig({
      NODE_ENV: 'test',
      LOG_LEVEL: 'fatal',
      DATABASE_PATH: join(workDir, 'eventslide.sqlite'),
      MEDIA_ROOT: mediaRoot,
      FFMPEG_PATH: join(workDir, 'no-ffmpeg-here'),
      FFPROBE_PATH: join(workDir, 'no-ffprobe-here'),
      SITE_ADMIN: 'on',
      BOOTSTRAP_OWNER_EMAIL: OWNER,
      BOOTSTRAP_OWNER_PASSWORD: PASSWORD,
    }),
  )
  container = booted
  booted.db.prepare('UPDATE users SET must_change_password = 0').run()
  const ownerId =
    booted.db
      .prepare<[string], { readonly id: string }>('SELECT id FROM users WHERE email = ?')
      .get(OWNER)?.id ?? ''
  const at = new Date().toISOString()

  const events = []
  for (const slug of SLUGS) {
    const created = await booted.usecases.createEvent({
      ownerId: asUserId(ownerId),
      name: slug,
      slug,
    })
    if (!created.ok) throw new Error(`fixture rejected: ${created.error.code}`)
    booted.db
      .prepare(
        `UPDATE events SET status = 'live', opened_at = ?, settings = json_set(settings, '$.moderation', 'auto') WHERE id = ?`,
      )
      .run(at, created.value.id)
    const guest = await aBrowser(booted)
    const joined = await guest.post('/api/join', {
      joinCode: created.value.joinCode.value,
      displayName: 'Léa',
    })
    expect(joined.status, JSON.stringify(joined.body)).toBe(200)
    const guestId =
      booted.db
        .prepare<[string], { readonly id: string }>('SELECT id FROM guests WHERE event_id = ?')
        .get(created.value.id)?.id ?? ''
    events.push({ slug, eventId: asEventId(created.value.id), guestId: asGuestId(guestId), guest })
  }
  const [first, second] = events
  if (first === undefined || second === undefined) throw new Error('two events expected')
  return { booted, mediaRoot, first, second }
}

const aJpeg = (red: number, width = 640, height = 480): Promise<Buffer> =>
  sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: red, g: 40, b: 90 },
      noise: { type: 'gaussian', mean: 128, sigma: 40 },
    },
  })
    .jpeg()
    .toBuffer()

/** Every file under an event's media directory, by path relative to it, with its digest. */
const mediaOf = async (mediaRoot: string, eventId: string): Promise<Record<string, string>> => {
  const out: Record<string, string> = {}
  const walk = async (directory: string): Promise<void> => {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name)
      if (entry.isDirectory()) await walk(path)
      else
        out[relative(join(mediaRoot, eventId), path)] = createHash('sha256')
          .update(await readFile(path))
          .digest('hex')
    }
  }
  await walk(join(mediaRoot, eventId))
  return out
}

const normalised = (body: { results: ReadonlyArray<Record<string, unknown>> }) =>
  body.results.map((result) => ({
    ...result,
    ...(typeof result['photoId'] === 'string' ? { photoId: '<id>' } : {}),
  }))

describe('the photo upload through the real composition root', () => {
  it('answers a mixed batch as it does when the bytes are handed over directly, and stores the same files', async () => {
    const s = await scene()
    const [a, b, c] = [await aJpeg(200), await aJpeg(30), await aJpeg(120, 1200, 900)]
    const notAnImage = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n')
    const batch = [
      [a, 'a.jpg'],
      [b, 'b.jpg'],
      [notAnImage, 'invoice-renamed.jpg'],
      [c, 'c.jpg'],
      [a, 'a-again.jpg'],
    ] as const

    // Through the route: staged on disk, read back one file at a time.
    const viaDisk = await s.first.guest.upload(`/api/events/${s.first.slug}/photos`, batch)
    // Through the use case with the bytes in hand: the path the route used before it staged.
    const direct = await s.booted.usecases.uploadPhotos({
      eventId: s.second.eventId,
      author: { kind: 'guest', guestId: s.second.guestId },
      files: batch.map(([bytes, name]) => ({ bytes, declaredName: name })),
    })

    expect(viaDisk.status).toBe(201)
    if (!direct.ok) throw new Error(`direct upload failed: ${direct.error.code}`)
    expect(normalised(viaDisk.body)).toEqual(normalised(toUploadResponseDto(direct.value)))
    expect(viaDisk.body.results.map((r: { status: string }) => r.status)).toEqual([
      'accepted',
      'accepted',
      'rejected',
      'accepted',
      'duplicate',
    ])

    // The same content hashes, sizes and dimensions on the rows...
    const rows = (eventId: string) =>
      s.booted.db
        .prepare<[string], Record<string, unknown>>(
          'SELECT content_hash, byte_size, width, height, status FROM photos WHERE event_id = ? ORDER BY content_hash',
        )
        .all(eventId)
    expect(rows(s.first.eventId)).toHaveLength(3)
    expect(rows(s.first.eventId)).toEqual(rows(s.second.eventId))

    // ...and the same bytes on disk for original, display and thumb, under the same names.
    const stored = await mediaOf(s.mediaRoot, s.first.eventId)
    expect(Object.keys(stored)).toHaveLength(9)
    expect(stored).toEqual(await mediaOf(s.mediaRoot, s.second.eventId))
  })

  it('leaves the staging directory empty after a request, whatever it answered', async () => {
    const s = await scene()
    const staging = join(s.mediaRoot, '.uploads')

    const accepted = await s.first.guest.upload(`/api/events/${s.first.slug}/photos`, [
      [await aJpeg(10), 'ok.jpg'],
    ])
    const refused = await s.first.guest.upload(`/api/events/${s.first.slug}/photos`, [
      [Buffer.from('not an image at all'), 'x.jpg'],
    ])

    expect(accepted.status).toBe(201)
    expect(refused.status).toBe(201)
    expect(refused.body.results[0].status).toBe('rejected')
    expect(await readdir(staging)).toEqual([])
  })
})
