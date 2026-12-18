import { mkdtemp, readdir, rm } from 'node:fs/promises'
import http from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Express } from 'express'
import request from '../testing/request'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { clipRoutes } from './clipRoutes'
import { GUEST_COOKIE } from '../middleware/authz'
import { buildHarness, type Harness } from '../testing/middlewareHarness'
import type { HttpConfig } from '../types'
import {
  AT,
  aClient,
  aClipJob,
  aGuest,
  aMission,
  anEvent,
} from '../../../application/testing/builders'
import { FakeClipJobRepository } from '../../../application/testing/fakeClipJobRepository'
import { FakeMissionRepository } from '../../../application/testing/fakeMissionRepository'
import { FakePhotoRepository } from '../../../application/testing/fakePhotoRepository'
import {
  FakeVideoTranscoder,
  fakeClipBytes,
} from '../../../application/testing/fakeVideoTranscoder'
import { InMemoryMediaStore } from '../../../application/testing/inMemoryMediaStore'
import { SequentialIdGenerator } from '../../../application/testing/sequentialIdGenerator'
import { makeGetClipJob } from '../../../application/usecases/clips/getClipJob'
import { makeUploadClip } from '../../../application/usecases/clips/uploadClip'
import type { ContentHasher } from '../../../application/ports/contentHasher'
import type { ClientCeilingsProps } from '../../../domain/clients/clientCeilings'
import type { EventSettingsPatch } from '../../../domain/events/eventSettings'
import { DomainError } from '../../../domain/shared/errors'
import { err } from '../../../domain/shared/result'
import { asEventId } from '../../../domain/shared/ids'

/**
 * The clip surface, through a real Express app with a real multer on real disk.
 *
 * Everything below the controller is the production code path: the use cases are the
 * real ones over in-memory fakes, so the rules these routes must respect are decided by
 * the domain here exactly as they are in production. What only this ring can answer is
 * the wire: that a clip goes to **disk** and not to the heap, that the temp file is gone
 * whatever happened, that a full queue is a `429` with a `Retry-After` and never the
 * quota's `413`, and that a guest cannot poll another guest's clip.
 */

const WEDDING = 'wedding-id'
const GALA = 'gala-id'
const GUEST = 'guest-1'
const OTHER_GUEST = 'guest-2'
const GALA_GUEST = 'guest-3'

const BASE = '/api/events/mariage'

/** A digest of the bytes, so the same upload twice collides as it would in production. */
const hasher: ContentHasher = {
  sha256Hex: (bytes: Uint8Array): string => {
    let state = 2166136261
    let digest = ''
    while (digest.length < 64) {
      for (const byte of bytes) state = Math.imul(state ^ byte, 16777619) >>> 0
      state = Math.imul(state ^ digest.length, 16777619) >>> 0
      digest += state.toString(16).padStart(8, '0')
    }
    return digest.slice(0, 64)
  },
}

const aClipBody = (seed = 'one', byteSize = 200_000): Buffer =>
  Buffer.from(
    fakeClipBytes({ width: 1920, height: 1080, durationMs: 9_000, byteSize }).map((byte, index) =>
      index === 40 ? seed.charCodeAt(0) : byte,
    ),
  )

interface Subject {
  readonly harness: Harness
  readonly app: Express
  readonly clips: FakeClipJobRepository
  readonly photos: FakePhotoRepository
  readonly missions: FakeMissionRepository
  readonly media: InMemoryMediaStore
  readonly tempDir: string
  readonly token: string
  readonly galaToken: string
}

interface SubjectOptions {
  readonly settings?: EventSettingsPatch
  readonly maxQueuedClips?: number
  readonly maxQueuedClipsPerEvent?: number
  readonly maxClipBytes?: number
  readonly quotaBytes?: number
  /**
   * The ceilings of a client the wedding belongs to (roadmap §10.5 / G2-05). Absent means the
   * wedding has no client, which is every event on a box that has none.
   */
  readonly clientCeilings?: Partial<ClientCeilingsProps>
  /** Models a deployment with no ffmpeg on it, which the Null Object adapter is. */
  readonly transcoderUnavailable?: boolean
  readonly config?: Partial<HttpConfig>
}

let tempRoot: string

const buildSubject = (options: SubjectOptions = {}): Subject => {
  const clips = new FakeClipJobRepository()
  const photos = new FakePhotoRepository().chargeStagedBytesFrom(clips)
  const missions = new FakeMissionRepository(photos)
  // Both directions: the album counts the queue, and staging is judged against the
  // album. One statement in the SQLite adapter; two wired fakes here.
  clips.chargePhotoBytesFrom(photos)
  const media = new InMemoryMediaStore()
  const ids = new SequentialIdGenerator()
  const transcoder = new FakeVideoTranscoder()
  if (options.transcoderUnavailable === true) transcoder.unavailable()
  // Under a per-test directory, standing in for MEDIA_ROOT — never `os.tmpdir()` in
  // production, because the container is read-only with a tmpfs on the memory cgroup.
  const tempDir = join(tempRoot, '.uploads')

  const harness = buildHarness({
    ...(options.config === undefined ? {} : { config: options.config }),
    routes: (app, deps, world) => {
      // The two repositories read the clients through the world's one link, as a SQLite
      // adapter reads `events.client_id` from one database.
      photos.chargeClientBytesFrom(world.clients)
      clips.chargeClientEventsFrom(world.clients)
      app.use(
        '/api',
        clipRoutes({
          deps,
          uploadTempDir: tempDir,
          maxClipBytes: options.maxClipBytes ?? 5_000_000,
          usecases: {
            recordEngagement: async () => {},
            uploadClip: makeUploadClip({
              events: deps.events,
              clients: world.clients,
              clips,
              photos,
              missions,
              media,
              transcoder,
              hasher,
              bus: deps.bus,
              clock: deps.clock,
              ids,
              logger: deps.logger,
              limits: {
                maxQueuedClips: options.maxQueuedClips ?? 20,
                maxDurationMs: 15_000,
                maxQueuedClipsPerEvent:
                  options.maxQueuedClipsPerEvent ?? options.maxQueuedClips ?? 20,
              },
            }),
            getClipJob: makeGetClipJob({ clips }),
          },
        }),
      )
    },
  })

  if (options.clientCeilings !== undefined) {
    harness.clients.seed(aClient({ id: 'client-1', ceilings: options.clientCeilings }))
  }
  harness.events.seed(
    anEvent({
      id: WEDDING,
      slug: 'mariage',
      joinCode: 'H7K2QM',
      ...(options.clientCeilings === undefined ? {} : { clientId: 'client-1' }),
      ...(options.quotaBytes === undefined ? {} : { quotaBytes: options.quotaBytes }),
      ...(options.settings === undefined ? {} : { settings: options.settings }),
    }),
    anEvent({ id: GALA, slug: 'gala', joinCode: 'B4N9PT' }),
  )
  harness.guests.seed(
    aGuest({ id: GUEST, eventId: WEDDING, displayName: 'Léa' }),
    aGuest({ id: OTHER_GUEST, eventId: WEDDING, displayName: 'Sacha' }),
    aGuest({ id: GALA_GUEST, eventId: GALA, displayName: 'Sam' }),
  )

  return {
    harness,
    app: harness.app,
    clips,
    photos,
    missions,
    media,
    tempDir,
    token: harness.issueGuestToken(WEDDING, GUEST),
    galaToken: harness.issueGuestToken(GALA, GALA_GUEST),
  }
}

const cookie = (token: string): string => `${GUEST_COOKIE}=${token}`

beforeEach(async () => {
  tempRoot = await mkdtemp(join(tmpdir(), 'eventslide-cliproutes-'))
})

afterEach(async () => {
  await rm(tempRoot, { recursive: true, force: true })
})

describe('POST /api/events/:eventSlug/clips', () => {
  it('accepts a clip and answers 202 with the job to watch', async () => {
    // 202, not 201: nothing exists that a moderator could act on. A clip that is still
    // transcoding has no `photos` row at all.
    const subject = buildSubject()

    const response = await request(subject.app)
      .post(`${BASE}/clips`)
      .set('Cookie', cookie(subject.token))
      .attach('clip', aClipBody(), 'IMG_4021.MOV')

    expect(response.status).toBe(202)
    expect(response.body).toEqual({
      clipJobId: 'clip-job-1',
      status: 'queued',
      photoId: 'photo-1',
      failureCode: null,
    })
  })

  it('answers 413 storage.boxFull when the free-disk-space guard reports insufficient room (G3-06)', async () => {
    const subject = buildSubject()
    subject.harness.diskSpaceChecker.set('/media', 0)

    const response = await request(subject.app)
      .post(`${BASE}/clips`)
      .set('Cookie', cookie(subject.token))
      .attach('clip', aClipBody(), 'IMG_4021.MOV')

    expect(response.status).toBe(413)
    expect(response.body.error.code).toBe('storage.boxFull')
    expect(subject.clips.all).toHaveLength(0)
  })

  it('takes no upload slot for a request without a valid guest token, whatever the cap', async () => {
    // Review S2: with a cap of zero any request that reaches the semaphore is refused 429,
    // so a 401 proves a tokenless clip never got that far.
    const subject = buildSubject({
      config: {
        uploads: {
          maxBytes: 25_000_000,
          maxFiles: 20,
          maxQueuedPhotoRequests: 1_000,
          maxConcurrentRequests: 0,
          maxConcurrentRequestsPerEvent: 1_000,
          maxConcurrentClipRequests: 0,
          maxConcurrentClipRequestsPerEvent: 1_000,
          bodyTimeoutMs: 600_000,
        },
      },
    })

    const response = await request(subject.app)
      .post(`${BASE}/clips`)
      .attach('clip', aClipBody(), 'IMG_4021.MOV')

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('auth.required')
  })

  it('answers 429 upload.busy once the shared upload concurrency cap is reached (G3-06)', async () => {
    // Sharing the *instance* with the photo route is proven at `server.ts` wiring
    // level; what is under test here is only that this route is behind the cap at all.
    const subject = buildSubject({
      config: {
        uploads: {
          maxBytes: 25_000_000,
          maxFiles: 20,
          maxQueuedPhotoRequests: 1_000,
          maxConcurrentRequests: 0,
          maxConcurrentRequestsPerEvent: 1_000,
          maxConcurrentClipRequests: 0,
          maxConcurrentClipRequestsPerEvent: 1_000,
          bodyTimeoutMs: 600_000,
        },
      },
    })

    const response = await request(subject.app)
      .post(`${BASE}/clips`)
      .set('Cookie', cookie(subject.token))
      .attach('clip', aClipBody(), 'IMG_4021.MOV')

    expect(response.status).toBe(429)
    expect(response.body.error.code).toBe('upload.busy')
    expect(response.headers['retry-after']).toBe('2')
  })

  it('creates no photo row, which is the whole point of the queue', async () => {
    const subject = buildSubject()

    await request(subject.app)
      .post(`${BASE}/clips`)
      .set('Cookie', cookie(subject.token))
      .attach('clip', aClipBody(), 'IMG_4021.MOV')

    expect((await subject.photos.list(asEventId(WEDDING))).items).toEqual([])
  })

  it('carries the caption through the queue', async () => {
    const subject = buildSubject()

    await request(subject.app)
      .post(`${BASE}/clips`)
      .set('Cookie', cookie(subject.token))
      .field('caption', 'Le premier slow')
      .attach('clip', aClipBody(), 'IMG_4021.MOV')

    expect(subject.clips.all[0]?.caption?.value).toBe('Le premier slow')
  })

  describe('the mission a clip is filed under', () => {
    const MISSION = '3f2b8c1e-6a4d-4e0b-9d7a-1c5e8f2a9b60'
    const GALA_MISSION = '8a1d4c7e-2b9f-4f63-a0e5-7d3c6b1f9e24'
    const send = (subject: Subject, fields: Record<string, string>) => {
      let req = request(subject.app).post(`${BASE}/clips`).set('Cookie', cookie(subject.token))
      for (const [name, value] of Object.entries(fields)) req = req.field(name, value)
      return req.attach('clip', aClipBody(), 'IMG_4021.MOV')
    }

    it('queues the clip under a mission of this event', async () => {
      const subject = buildSubject()
      subject.missions.seed(aMission({ id: MISSION, eventId: WEDDING }))

      const response = await send(subject, { missionId: MISSION })

      expect(response.status).toBe(202)
      expect(subject.clips.all[0]?.missionId).toBe(MISSION)
    })

    it('queues the clip untagged when no mission is sent', async () => {
      const subject = buildSubject()

      await send(subject, {})

      expect(subject.clips.all[0]?.missionId).toBeNull()
    })

    it('stores the clip untagged, and still answers 202, for a mission of another event', async () => {
      const subject = buildSubject()
      subject.missions.seed(aMission({ id: GALA_MISSION, eventId: GALA }))

      const response = await send(subject, { missionId: GALA_MISSION })

      expect(response.status).toBe(202)
      expect(subject.clips.all[0]?.missionId).toBeNull()
    })

    it('stores the clip untagged for a mission that does not exist', async () => {
      const subject = buildSubject()

      const response = await send(subject, { missionId: MISSION })

      expect(response.status).toBe(202)
      expect(subject.clips.all[0]?.missionId).toBeNull()
    })

    it('answers 400 request.invalid for a mission id that is not a uuid, and queues nothing', async () => {
      const subject = buildSubject()

      const response = await send(subject, { missionId: 'not-a-uuid' })

      expect(response.status).toBe(400)
      expect(response.body.error.code).toBe('request.invalid')
      expect(subject.clips.all).toHaveLength(0)
    })
  })

  describe('the range a guest kept (spec 16)', () => {
    const send = (subject: ReturnType<typeof buildSubject>, fields: Record<string, string>) => {
      let req = request(subject.app).post(`${BASE}/clips`).set('Cookie', cookie(subject.token))
      for (const [name, value] of Object.entries(fields)) req = req.field(name, value)
      return req.attach('clip', aClipBody(), 'IMG_4021.MOV')
    }

    it('queues the range with the job', async () => {
      const subject = buildSubject()

      const response = await send(subject, { startMs: '12000', endMs: '24000' })

      expect(response.status).toBe(202)
      expect(subject.clips.all[0]?.trim?.startMs).toBe(12_000)
      expect(subject.clips.all[0]?.trim?.endMs).toBe(24_000)
    })

    it('queues no range when none is sent', async () => {
      const subject = buildSubject()

      await send(subject, {})

      expect(subject.clips.all[0]?.trim).toBeNull()
    })

    it.each([
      ['only a start', { startMs: '1000' }],
      ['only an end', { endMs: '5000' }],
      ['a bound that is not digits', { startMs: '1e3', endMs: '5000' }],
      ['a negative bound', { startMs: '-1', endMs: '5000' }],
      ['a bound of ten digits', { startMs: '0', endMs: '1000000000' }],
    ])('answers 400 request.invalid for %s, and queues nothing', async (_name, fields) => {
      const subject = buildSubject()

      const response = await send(subject, fields)

      expect(response.status).toBe(400)
      expect(response.body.error.code).toBe('request.invalid')
      expect(subject.clips.all).toHaveLength(0)
    })

    it.each([
      ['a range over the cap', { startMs: '0', endMs: '15001' }, 'clip.tooLong'],
      ['a range under a second', { startMs: '5000', endMs: '5500' }, 'clip.tooShort'],
      [
        'a range that ends before it starts',
        { startMs: '9000', endMs: '4000' },
        'clip.trimInvalid',
      ],
    ])('answers 400 %s with the domain code', async (_name, fields, code) => {
      const subject = buildSubject()

      const response = await send(subject, fields)

      expect(response.status).toBe(400)
      expect(response.body.error.code).toBe(code)
      expect(subject.clips.all).toHaveLength(0)
    })
  })

  it('leaves no temp file behind, on the path that works', async () => {
    // Disk storage means every exit path owns a file, and "cleanup on every exit path"
    // is exactly what 1.0 leaked.
    const subject = buildSubject()

    await request(subject.app)
      .post(`${BASE}/clips`)
      .set('Cookie', cookie(subject.token))
      .attach('clip', aClipBody(), 'IMG_4021.MOV')

    expect(await readdir(subject.tempDir)).toEqual([])
  })

  it('leaves no temp file behind on the path that refuses', async () => {
    const subject = buildSubject()

    const response = await request(subject.app)
      .post(`${BASE}/clips`)
      .set('Cookie', cookie(subject.token))
      .attach('clip', Buffer.from('%PDF-1.7 not a clip at all'), 'invoice.pdf')

    expect(response.status).toBe(400)
    expect(await readdir(subject.tempDir)).toEqual([])
  })

  it('leaves no temp file behind when the handler throws before it reads the file', async () => {
    // The wrapper's own backstop: a caption over the bound is refused by the schema, ahead
    // of the line that removes the file, so only the `finally` of `withGuest` is left to do it.
    const subject = buildSubject()

    const response = await request(subject.app)
      .post(`${BASE}/clips`)
      .set('Cookie', cookie(subject.token))
      .field('caption', 'x'.repeat(1_001))
      .attach('clip', aClipBody(), 'IMG_4021.MOV')

    expect(response.status).toBe(400)
    expect(await readdir(subject.tempDir)).toEqual([])
  })

  it('refuses a file that is not a video, from its signature', async () => {
    const subject = buildSubject()

    const response = await request(subject.app)
      .post(`${BASE}/clips`)
      .set('Cookie', cookie(subject.token))
      .attach('clip', Buffer.from('%PDF-1.7 not a clip at all'), 'clip.mp4')

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('clip.unsupportedFormat')
  })

  it('refuses a request that carried no file at all', async () => {
    const subject = buildSubject()

    const response = await request(subject.app)
      .post(`${BASE}/clips`)
      .set('Cookie', cookie(subject.token))
      .field('caption', 'nothing attached')

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('upload.noFiles')
  })

  it('refuses a clip larger than the clip limit', async () => {
    // A limit of its own. Raising `MAX_UPLOAD_BYTES` instead would raise the per-request
    // heap ceiling `guestRoutes.ts` derives from it.
    const subject = buildSubject({ maxClipBytes: 1_000 })

    const response = await request(subject.app)
      .post(`${BASE}/clips`)
      .set('Cookie', cookie(subject.token))
      .attach('clip', aClipBody('one', 50_000), 'IMG_4021.MOV')

    expect(response.status).toBe(413)
    expect(subject.clips.all).toEqual([])
  })

  it('refuses a guest over their upload budget before the clip body is read (review S1)', async () => {
    // Both clips are over the clip limit, which multer answers 413 as it reads the body. The first
    // spends the guest's one hit that way; a 429 on the second proves the guest limiter ran ahead of
    // the parser, so an over-budget guest streams nothing to disk.
    const subject = buildSubject({
      maxClipBytes: 1_000,
      config: {
        rateLimits: {
          uploadPerMinute: 1,
          uploadPerIpPerMinute: 300,
          joinPerMinute: 20,
          guestInvitePerMinute: 200,
          guestRsvpWritePerMinute: 30,
          loginPerMinute: 10,
          reactionPerMinute: 30,
          reactionPerIpPerMinute: 600,
          guestWritePerMinute: 300,
          galleryPerMinute: 60,
          galleryMediaPerMinute: 600,
          galleryUnlockPerClient: 10,
          galleryUnlockPerLink: 50,
          eventCreationPerHour: 20,
          invitationsPerHour: 30,
          venuePhotosPerHour: 10,
          bookRequestsPerHour: 20,
          logosPerHour: 10,
        },
      },
    })
    const send = () =>
      request(subject.app)
        .post(`${BASE}/clips`)
        .set('Cookie', cookie(subject.token))
        .attach('clip', aClipBody('one', 50_000), 'IMG_4021.MOV')

    expect((await send()).status).toBe(413)

    const second = await send()

    expect(second.status).toBe(429)
    expect(second.headers['retry-after']).toBe('60')
  })

  it('refuses a second file in one request', async () => {
    const subject = buildSubject()

    const response = await request(subject.app)
      .post(`${BASE}/clips`)
      .set('Cookie', cookie(subject.token))
      .attach('clip', aClipBody('one'), 'one.mov')
      .attach('clip', aClipBody('two'), 'two.mov')

    expect(response.status).toBeGreaterThanOrEqual(400)
    expect(subject.clips.all).toEqual([])
  })

  it('refuses a file sent under a field name this route does not accept', async () => {
    const subject = buildSubject()

    const response = await request(subject.app)
      .post(`${BASE}/clips`)
      .set('Cookie', cookie(subject.token))
      .attach('photos', aClipBody(), 'IMG_4021.MOV')

    expect(response.status).toBeGreaterThanOrEqual(400)
  })

  describe('backpressure', () => {
    it('answers a full queue with 429 and a Retry-After, never the quota 413', async () => {
      // `event.quotaExceeded` reads in French as "the gallery is full, find the
      // organiser" — for a condition that clears in ninety seconds.
      const subject = buildSubject({ maxQueuedClips: 1 })
      await request(subject.app)
        .post(`${BASE}/clips`)
        .set('Cookie', cookie(subject.token))
        .attach('clip', aClipBody('one'), 'one.mov')

      const response = await request(subject.app)
        .post(`${BASE}/clips`)
        .set('Cookie', cookie(subject.token))
        .attach('clip', aClipBody('two'), 'two.mov')

      expect(response.status).toBe(429)
      expect(response.body.error.code).toBe('clip.queueFull')
      expect(response.headers['retry-after']).toBe('10')
    })

    it('stages nothing when the queue is full', async () => {
      const subject = buildSubject({ maxQueuedClips: 1 })
      await request(subject.app)
        .post(`${BASE}/clips`)
        .set('Cookie', cookie(subject.token))
        .attach('clip', aClipBody('one'), 'one.mov')
      const staged = subject.media.objectCount

      await request(subject.app)
        .post(`${BASE}/clips`)
        .set('Cookie', cookie(subject.token))
        .attach('clip', aClipBody('two'), 'two.mov')

      expect(subject.media.objectCount).toBe(staged)
      expect(await readdir(subject.tempDir)).toEqual([])
    })

    it('refuses one event at its own cap without making another event wait behind it', async () => {
      // The per-event cap's whole point: a wedding stuck at its own ceiling must not
      // spend any of a gala's room on the same box. `maxQueuedClips` stays generous, so
      // only `maxQueuedClipsPerEvent` can be the reason either response is what it is.
      const subject = buildSubject({ maxQueuedClips: 10, maxQueuedClipsPerEvent: 1 })
      await request(subject.app)
        .post(`${BASE}/clips`)
        .set('Cookie', cookie(subject.token))
        .attach('clip', aClipBody('one'), 'one.mov')

      const refused = await request(subject.app)
        .post(`${BASE}/clips`)
        .set('Cookie', cookie(subject.token))
        .attach('clip', aClipBody('two'), 'two.mov')

      const otherEvent = await request(subject.app)
        .post(`/api/events/gala/clips`)
        .set('Cookie', cookie(subject.galaToken))
        .attach('clip', aClipBody('three'), 'three.mov')

      expect(refused.status).toBe(429)
      expect(otherEvent.status).toBe(202)
    })
  })

  describe('the quota', () => {
    it('answers 413 when the event genuinely has no room left', async () => {
      const subject = buildSubject({ quotaBytes: 1_000 })

      const response = await request(subject.app)
        .post(`${BASE}/clips`)
        .set('Cookie', cookie(subject.token))
        .attach('clip', aClipBody('one', 50_000), 'IMG_4021.MOV')

      expect(response.status).toBe(413)
      expect(response.body.error.code).toBe('event.quotaExceeded')
      expect(response.headers['retry-after']).toBeUndefined()
    })
  })

  describe('a client’s ceilings', () => {
    it('answers 413 client.storageFull when the client has no room left, without a Retry-After', async () => {
      const subject = buildSubject({ clientCeilings: { maxTotalBytes: 1_000 } })

      const response = await request(subject.app)
        .post(`${BASE}/clips`)
        .set('Cookie', cookie(subject.token))
        .attach('clip', aClipBody('one', 50_000), 'IMG_4021.MOV')

      expect(response.status).toBe(413)
      expect(response.body.error.code).toBe('client.storageFull')
      expect(response.body.error.details).toEqual({ required: 50_000 })
      expect(response.headers['retry-after']).toBeUndefined()
      expect(subject.clips.all).toEqual([])
    })

    it('accepts the same clip when the ceiling has room for it', async () => {
      const subject = buildSubject({ clientCeilings: { maxTotalBytes: 10_000_000 } })

      const response = await request(subject.app)
        .post(`${BASE}/clips`)
        .set('Cookie', cookie(subject.token))
        .attach('clip', aClipBody('one', 50_000), 'IMG_4021.MOV')

      expect(response.status).toBe(202)
    })

    it('answers 403 event.clipsNotAllowed when the client has no clips, whatever the event says', async () => {
      const subject = buildSubject({ clientCeilings: { clipsAllowed: false } })

      const response = await request(subject.app)
        .post(`${BASE}/clips`)
        .set('Cookie', cookie(subject.token))
        .attach('clip', aClipBody(), 'IMG_4021.MOV')

      expect(response.status).toBe(403)
      expect(response.body.error.code).toBe('event.clipsNotAllowed')
    })

    it('leaves an event with no client alone', async () => {
      const subject = buildSubject()

      const response = await request(subject.app)
        .post(`${BASE}/clips`)
        .set('Cookie', cookie(subject.token))
        .attach('clip', aClipBody(), 'IMG_4021.MOV')

      expect(response.status).toBe(202)
    })
  })

  describe('authorization', () => {
    it('refuses a caller with no device token', async () => {
      const subject = buildSubject()

      const response = await request(subject.app)
        .post(`${BASE}/clips`)
        .attach('clip', aClipBody(), 'IMG_4021.MOV')

      expect(response.status).toBe(401)
      expect(subject.clips.all).toEqual([])
    })

    it('refuses a token issued for another event', async () => {
      // The cross-event attack: a guest at one wedding pointing their own cookie at
      // another event's upload endpoint.
      const subject = buildSubject()

      const response = await request(subject.app)
        .post(`${BASE}/clips`)
        .set('Cookie', cookie(subject.galaToken))
        .attach('clip', aClipBody(), 'IMG_4021.MOV')

      expect(response.status).toBe(404)
      expect(response.body.error.code).toBe('event.notFound')
      expect(subject.clips.all).toEqual([])
    })

    it('refuses a clip when the host turned video off for this event', async () => {
      const subject = buildSubject({ settings: { allowClips: false } })

      const response = await request(subject.app)
        .post(`${BASE}/clips`)
        .set('Cookie', cookie(subject.token))
        .attach('clip', aClipBody(), 'IMG_4021.MOV')

      expect(response.status).toBe(403)
      expect(response.body.error.code).toBe('event.clipsNotAllowed')
    })

    it('answers 500 when this deployment has no video encoder, and keeps nothing', async () => {
      // `docs/API.md` documents this status on this route, and until the capability was
      // asked on the request path it could not happen: the box answered 202, queued the
      // clip, and the guest found out by polling. The temp file still goes, because the
      // `finally` owns it on every exit path.
      const subject = buildSubject({ transcoderUnavailable: true })

      const response = await request(subject.app)
        .post(`${BASE}/clips`)
        .set('Cookie', cookie(subject.token))
        .attach('clip', aClipBody(), 'IMG_4021.MOV')

      expect(response.status).toBe(500)
      expect(response.body.error.code).toBe('clip.transcoderUnavailable')
      expect(subject.clips.all).toEqual([])
      expect(await readdir(subject.tempDir)).toEqual([])
    })

    it('refuses a clip for an event that is not taking uploads', async () => {
      const subject = buildSubject()
      subject.harness.events.seed(
        anEvent({ id: WEDDING, slug: 'mariage', joinCode: 'H7K2QM', status: 'closed' }),
      )

      const response = await request(subject.app)
        .post(`${BASE}/clips`)
        .set('Cookie', cookie(subject.token))
        .attach('clip', aClipBody(), 'IMG_4021.MOV')

      expect(response.status).toBe(409)
      expect(response.body.error.code).toBe('event.notAcceptingUploads')
    })
  })

  it('answers a retried upload with the job it already has', async () => {
    // The retry on venue Wi-Fi. Two jobs would be two transcodes and two slides.
    const subject = buildSubject()
    const body = aClipBody()

    const first = await request(subject.app)
      .post(`${BASE}/clips`)
      .set('Cookie', cookie(subject.token))
      .attach('clip', body, 'IMG_4021.MOV')
    const second = await request(subject.app)
      .post(`${BASE}/clips`)
      .set('Cookie', cookie(subject.token))
      .attach('clip', body, 'IMG_4021.MOV')

    expect(second.status).toBe(202)
    expect(second.body.clipJobId).toBe(first.body.clipJobId)
    expect(subject.clips.all).toHaveLength(1)
  })
})

describe('GET /api/events/:eventSlug/clips/:clipJobId', () => {
  const JOB = '11111111-1111-4111-8111-111111111111'
  const OTHERS = '22222222-2222-4222-8222-222222222222'

  const seedJobs = (subject: Subject): void => {
    subject.clips.seed(
      aClipJob({ id: JOB, eventId: WEDDING, author: { kind: 'guest', id: GUEST }, createdAt: AT }),
      aClipJob({
        id: OTHERS,
        eventId: WEDDING,
        author: { kind: 'guest', id: OTHER_GUEST },
        createdAt: AT,
      }),
    )
  }

  it('tells a guest where their own clip has got to', async () => {
    const subject = buildSubject()
    seedJobs(subject)

    const response = await request(subject.app)
      .get(`${BASE}/clips/${JOB}`)
      .set('Cookie', cookie(subject.token))

    expect(response.status).toBe(200)
    expect(response.body).toEqual({
      clipJobId: JOB,
      status: 'queued',
      photoId: `${JOB}-photo`,
      failureCode: null,
    })
  })

  it('is never cached: it is the one view whose purpose is to change', async () => {
    const subject = buildSubject()
    seedJobs(subject)

    const response = await request(subject.app)
      .get(`${BASE}/clips/${JOB}`)
      .set('Cookie', cookie(subject.token))

    expect(response.headers['cache-control']).toBe('no-store')
  })

  it('lets a guest poll a job staged by another guest at the same event', async () => {
    // Authorized by event membership, not authorship. The dedupe is event-scoped, so the
    // second guest to send the same video from the group chat is handed the first's job
    // id in a `202` — and an authorship check then answered their next poll with
    // "cette vidéo n'existe plus", about an upload the server had just accepted.
    const subject = buildSubject()
    seedJobs(subject)

    const response = await request(subject.app)
      .get(`${BASE}/clips/${OTHERS}`)
      .set('Cookie', cookie(subject.token))

    expect(response.status).toBe(200)
    expect(response.body.clipJobId).toBe(OTHERS)
  })

  it('answers 404 for a job that does not exist', async () => {
    const subject = buildSubject()

    const response = await request(subject.app)
      .get(`${BASE}/clips/${JOB}`)
      .set('Cookie', cookie(subject.token))

    expect(response.status).toBe(404)
  })

  it('cannot be used to reach a job that belongs to another event', async () => {
    // The scoped read is what makes another evening's clip invisible rather than merely
    // forbidden: the id is real, the guest is real, and the event in the path is not its.
    const subject = buildSubject()
    const elsewhere = '33333333-3333-4333-8333-333333333333'
    subject.clips.seed(
      aClipJob({ id: elsewhere, eventId: GALA, author: { kind: 'guest', id: GUEST } }),
    )

    const response = await request(subject.app)
      .get(`${BASE}/clips/${elsewhere}`)
      .set('Cookie', cookie(subject.token))

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('clipJob.notFound')
  })

  it('refuses a caller with no device token', async () => {
    const subject = buildSubject()
    seedJobs(subject)

    const response = await request(subject.app).get(`${BASE}/clips/${JOB}`)

    expect(response.status).toBe(401)
  })

  it('refuses a job id that is not an opaque id at all', async () => {
    const subject = buildSubject()

    const response = await request(subject.app)
      .get(`${BASE}/clips/1`)
      .set('Cookie', cookie(subject.token))

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('request.invalid')
  })

  it('reports the code behind a clip that was given up on', async () => {
    const subject = buildSubject()
    subject.clips.seed(
      aClipJob({
        id: JOB,
        eventId: WEDDING,
        author: { kind: 'guest', id: GUEST },
        status: 'failed',
        failureCode: 'clip.noVideoStream',
      }),
    )

    const response = await request(subject.app)
      .get(`${BASE}/clips/${JOB}`)
      .set('Cookie', cookie(subject.token))

    expect(response.body.failureCode).toBe('clip.noVideoStream')
  })
})

/**
 * The router's **own** default limiter, the one it builds when `server.ts` injects none (a router
 * mounted alone). It must be sized by the clip pair: with every other test injecting nothing or
 * the photo pair, a default built from the photo pair stayed green. Each case gives the two pairs
 * different sizes, holds a clip inside the use case, and sends a second.
 */
describe('POST /api/events/:eventSlug/clips, with the limiter the router builds itself', () => {
  const sizes = (photo: number, clip: number): Partial<HttpConfig> => ({
    uploads: {
      maxBytes: 25_000_000,
      maxFiles: 20,
      maxQueuedPhotoRequests: 1_000,
      maxConcurrentRequests: photo,
      maxConcurrentRequestsPerEvent: photo,
      maxConcurrentClipRequests: clip,
      maxConcurrentClipRequestsPerEvent: clip,
      bodyTimeoutMs: 600_000,
    },
  })

  /** Two concurrent clips against a router with the given pairs; resolves the status of the second. */
  const secondClipStatus = async (photo: number, clip: number): Promise<number> => {
    let reached = 0
    const releases: Array<() => void> = []
    const harness = buildHarness({
      config: sizes(photo, clip),
      routes: (app, deps) => {
        app.use(
          '/api',
          clipRoutes({
            deps,
            uploadTempDir: join(tempRoot, '.uploads'),
            maxClipBytes: 5_000_000,
            usecases: {
              recordEngagement: async () => {},
              uploadClip: () => {
                reached += 1
                return new Promise((resolve) => {
                  releases.push(() => resolve(err(DomainError.invalid('test.cleanup'))))
                })
              },
              getClipJob: () => Promise.reject(new Error('not used')),
            },
          }),
        )
      },
    })
    harness.events.seed(anEvent({ id: WEDDING, slug: 'mariage', joinCode: 'H7K2QM' }))
    harness.guests.seed(aGuest({ id: GUEST, eventId: WEDDING }))
    const token = harness.issueGuestToken(WEDDING, GUEST)
    const server = http.createServer(harness.app)
    try {
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
      const send = (): Promise<request.Response> =>
        new Promise((resolve, reject) => {
          request(server)
            .post(`${BASE}/clips`)
            .set('Cookie', cookie(token))
            .attach('clip', aClipBody(), 'IMG_4021.MOV')
            .end((error, response) => (error ? reject(error) : resolve(response)))
        })
      const first = send()
      await expect.poll(() => reached).toBe(1)
      const second = send()
      let refusedWith: number | undefined
      void second.then((response) => {
        refusedWith = response.status
      })
      // Either refused at once, or reaching the use case: both are the answer, and the signal.
      await expect.poll(() => refusedWith !== undefined || reached === 2).toBe(true)
      const outcome = refusedWith ?? 202
      for (const release of releases.splice(0)) release()
      await Promise.all([first, second])
      return outcome
    } finally {
      for (const release of releases.splice(0)) release()
      server.closeAllConnections()
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  }

  it('is sized by the clip pair: a clip bucket of 1 refuses the second concurrent clip, whatever the photo pair', async () => {
    expect(await secondClipStatus(1_000, 1)).toBe(429)
  })

  it('is sized by the clip pair: a clip bucket of 1000 admits the second concurrent clip, whatever the photo pair', async () => {
    expect(await secondClipStatus(1, 1_000)).toBe(202)
  })
})
