import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Express } from 'express'
import request from '../testing/request'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { guestRoutes } from './guestRoutes'
import { GUEST_COOKIE, requireCapability } from '../middleware/authz'
import { sendNoContent } from '../presenters/send'
import { buildHarness, signInAs, type Harness } from '../testing/middlewareHarness'
import type { HttpConfig } from '../types'
import {
  aMission,
  AT,
  aGuest,
  aPhoto,
  aReaction,
  anEvent,
  atPlus,
} from '../../../application/testing/builders'
import { FakeChallengeRepository } from '../../../application/testing/fakeChallengeRepository'
import { FakeMissionRepository } from '../../../application/testing/fakeMissionRepository'
import { FakePhotoRepository } from '../../../application/testing/fakePhotoRepository'
import { FakeReactionRepository } from '../../../application/testing/fakeReactionRepository'
import { SequentialIdGenerator } from '../../../application/testing/sequentialIdGenerator'
import { FakeGuestbookRepository } from '../../../application/testing/fakeGuestbookRepository'
import { FakeGuestbookVoiceRepository } from '../../../application/testing/fakeGuestbookVoiceRepository'
import { FakeClipJobRepository } from '../../../application/testing/fakeClipJobRepository'
import { makeDeletePhoto } from '../../../application/usecases/photos/deletePhoto'
import { makeListGuestPhotos } from '../../../application/usecases/photos/listGuestPhotos'
import { makeSetPhotoCaption } from '../../../application/usecases/photos/setPhotoCaption'
import type {
  UploadOutcome,
  UploadPhotos,
  UploadPhotosInput,
  UploadPhotosResult,
} from '../../../application/usecases/photos/uploadPhotos'
import { makeGetGuestChecklist } from '../../../application/usecases/missions/getGuestChecklist'
import { makeSaveGuestPhoto } from '../../../application/usecases/photos/saveGuestPhoto'
import { makeGetPhotoReactions } from '../../../application/usecases/reactions/getPhotoReactions'
import {
  makeReactToPhoto,
  type ReactionBudgetPolicy,
} from '../../../application/usecases/reactions/reactToPhoto'
import { makeWithdrawReaction } from '../../../application/usecases/reactions/withdrawReaction'
import { makeEraseGuestContribution } from '../../../application/usecases/guests/eraseGuestContribution'
import { makeRenameGuest } from '../../../application/usecases/guests/renameGuest'
import type { EventSettingsPatch } from '../../../domain/events/eventSettings'
import { DomainError } from '../../../domain/shared/errors'
import { Challenge } from '../../../domain/challenges/challenge'
import { MissionPrompt } from '../../../domain/missions/missionPrompt'
import {
  asChallengeId,
  asEventId,
  asGuestId,
  asMissionId,
  asPhotoId,
  asUserId,
} from '../../../domain/shared/ids'
import { ok, type Result } from '../../../domain/shared/result'
import { InMemoryMediaStore } from '../../../application/testing/inMemoryMediaStore'

/**
 * The guest surface, driven through a real Express app.
 *
 * The use cases are the real ones, built from the in-memory fakes, so the rules these
 * routes must respect — a published photo is the host's to pull, another guest's photo
 * is not yours, another event's photo does not exist — are decided by the domain here
 * exactly as they are in production. Only `uploadPhotos` is scripted, for the reason
 * given on {@link ScriptedUploadPhotos}.
 */

const WEDDING = 'wedding-id'
const GALA = 'gala-id'
/** UUIDs because `guestParams` says so, and `PATCH /guests/:guestId` carries one in the path. */
const GUEST = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const OTHER_GUEST = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
/** A moderator of the wedding, for the one path the host surface also owns. */
const MODERATOR = '99999999-9999-4999-8999-999999999999'
const MODERATOR_EMAIL = 'moderateur@example.test'
/** A signed-in account with no role at the wedding. */
const OUTSIDER = '88888888-8888-4888-8888-888888888888'

/**
 * Photo ids are UUIDs because `photoParams` says so — the ids in a URL are opaque and
 * unguessable, unlike 1.0's autoincrementing integers.
 */
const PENDING = '11111111-1111-4111-8111-111111111111'
const PUBLISHED = '22222222-2222-4222-8222-222222222222'
const REJECTED = '33333333-3333-4333-8333-333333333333'
const ANOTHER_GUESTS = '44444444-4444-4444-8444-444444444444'
/** On the wall, and not the token's guest's own: the one a reaction can be given to. */
const OTHERS_PUBLISHED = '66666666-6666-4666-8666-666666666666'
/** Lives in the gala. Reachable only if tenant scoping is broken. */
const GALA_PHOTO = '55555555-5555-4555-8555-555555555555'

const BASE = '/api/events/mariage'

/** An empty cookie is what a cleared or never-set device token looks like on the wire. */
const NO_TOKEN = ''

/**
 * What the route tables below issue their request through.
 *
 * `request(app)` for a one-shot call and `request.agent(app)` when the session cookie
 * has to survive a sign-in; supertest returns the same type for both, so one table can
 * be walked by a signed-in caller and an anonymous one alike.
 */
type Client = ReturnType<typeof request>

// ------------------------------------------------------------- test doubles --

/**
 * A programmable `uploadPhotos`.
 *
 * The real ingest needs an image processor, a media store and a hasher, and its own
 * suite already proves what it decides about a batch. What is under test here is the
 * controller: that multer is wired to the `photos` field with memory storage, that the
 * event and the author come from the resolved token rather than from the path, and that
 * every outcome reaches the wire in order. Scripting the result is the only way to
 * produce a refusal and a duplicate deterministically, and `calls` is what proves the
 * controller handed over the bytes it was given rather than a filename.
 */
class ScriptedUploadPhotos {
  readonly calls: UploadPhotosInput[] = []
  /**
   * What each call's files held **when the use case asked for them**. The route hands the lazy
   * form, whose staged file is gone once the request is answered, so a test that wants the bytes
   * reads them here, inside the call, as the real use case does.
   */
  readonly received: Array<Array<{ readonly text: string; readonly declaredName: string }>> = []

  private result: Result<UploadPhotosResult, DomainError> = ok({ outcomes: [], published: [] })

  succeedsWith(...outcomes: readonly UploadOutcome[]): this {
    this.result = ok({ outcomes, published: [] })
    return this
  }

  failsWith(error: DomainError): this {
    this.result = { ok: false, error }
    return this
  }

  readonly run: UploadPhotos = async (input) => {
    this.calls.push(input)
    const files: Array<{ readonly text: string; readonly declaredName: string }> = []
    for (const file of input.files) {
      const bytes = file.read === undefined ? file.bytes : await file.read()
      files.push({ text: Buffer.from(bytes).toString(), declaredName: file.declaredName })
    }
    this.received.push(files)
    return this.result
  }
}

const stored = (index: number, photoId: string): UploadOutcome => ({
  index,
  declaredName: `photo-${index}.jpg`,
  kind: 'stored',
  photoId: asPhotoId(photoId),
})

const duplicate = (index: number, photoId: string): UploadOutcome => ({
  index,
  declaredName: `photo-${index}.jpg`,
  kind: 'duplicate',
  photoId: asPhotoId(photoId),
})

const refused = (index: number, error: DomainError): UploadOutcome => ({
  index,
  declaredName: `photo-${index}.jpg`,
  kind: 'refused',
  error,
})

// ------------------------------------------------------------------ harness --

interface Subject {
  readonly harness: Harness
  readonly app: Express
  readonly photos: FakePhotoRepository
  readonly reactions: FakeReactionRepository
  readonly media: InMemoryMediaStore
  readonly missions: FakeMissionRepository
  readonly challenges: FakeChallengeRepository
  readonly upload: ScriptedUploadPhotos
  /** The directory the photographs are staged in; empty whenever no request is in flight. */
  readonly tempDir: string
  /** Paths the stand-in moderator handler answered, so a deferral is observable. */
  readonly hostHandlerReached: readonly string[]
  /** What the route asked to count (spec 44): the refusals it answered with. */
  readonly engagements: readonly {
    readonly eventId: string
    readonly metric: string
    readonly delta: number
  }[]
  /** A valid token for the wedding, which is the event in every path below. */
  readonly token: string
  /** A valid token naming the gala: the cross-event attack. */
  readonly galaToken: string
}

interface SubjectOptions {
  readonly settings?: EventSettingsPatch
  readonly budget?: ReactionBudgetPolicy
  readonly config?: Partial<HttpConfig>
  readonly revoked?: boolean
  /** The aggregate upload bound, in bytes a test can actually send. */
  readonly maxUploadBytesPerRequest?: number
}

/**
 * The wedding, the gala, two guests and five photos, behind the seven guest routes.
 *
 * The `usecases` bag is built here rather than in the shared harness because the shared
 * harness is being used by every other route module at the same time. It holds exactly
 * the seven `guestRoutes` declares, which is what `GuestRouteDeps` being a `Pick` buys.
 */
const tempRoots: string[] = []
afterAll(() => {
  for (const root of tempRoots) rmSync(root, { recursive: true, force: true })
})

const buildSubject = (options: SubjectOptions = {}): Subject => {
  const tempDir = mkdtempSync(join(tmpdir(), 'eventslide-guestroutes-'))
  tempRoots.push(tempDir)
  const photos = new FakePhotoRepository()
  const missions = new FakeMissionRepository(photos)
  const challenges = new FakeChallengeRepository(photos)
  const reactions = new FakeReactionRepository()
  const media = new InMemoryMediaStore().forbidEnumeration('the guest surface')
  const upload = new ScriptedUploadPhotos()
  const ids = new SequentialIdGenerator()
  const budget = options.budget ?? { windowMs: 60_000, maxPerWindow: 30 }
  const hostHandlerReached: string[] = []
  const engagements: { eventId: string; metric: string; delta: number }[] = []

  const harness = buildHarness({
    ...(options.config === undefined ? {} : { config: options.config }),
    routes: (app, deps, base) => {
      app.use(
        '/api',
        guestRoutes({
          deps,
          uploadTempDir: tempDir,
          ...(options.maxUploadBytesPerRequest === undefined
            ? {}
            : { maxUploadBytesPerRequest: options.maxUploadBytesPerRequest }),
          usecases: {
            uploadPhotos: upload.run,
            recordEngagement: async (entry) => {
              engagements.push(entry)
            },
            listGuestPhotos: makeListGuestPhotos({
              events: deps.events,
              photos,
              missions,
              clock: deps.clock,
            }),
            deletePhoto: makeDeletePhoto({
              events: deps.events,
              photos,
              clips: new FakeClipJobRepository(),
              media,
              bus: deps.bus,
              clock: deps.clock,
            }),
            setPhotoCaption: makeSetPhotoCaption({
              events: deps.events,
              photos,
              bus: deps.bus,
              clock: deps.clock,
            }),
            reactToPhoto: makeReactToPhoto({
              events: deps.events,
              photos,
              reactions,
              bus: deps.bus,
              clock: deps.clock,
              ids,
              budget,
            }),
            withdrawReaction: makeWithdrawReaction({ reactions }),
            renameGuest: makeRenameGuest({ guests: base.guests, events: deps.events }),
            eraseGuestContribution: makeEraseGuestContribution({
              events: deps.events,
              guests: base.guests,
              photos,
              reactions,
              clips: new FakeClipJobRepository(),
              guestbook: new FakeGuestbookRepository(),
              voices: new FakeGuestbookVoiceRepository(new FakeGuestbookRepository()),
              media,
              bus: deps.bus,
              clock: deps.clock,
            }),
            getPhotoReactions: makeGetPhotoReactions({
              events: deps.events,
              photos,
              reactions,
              clock: deps.clock,
            }),
            saveGuestPhoto: makeSaveGuestPhoto({
              events: deps.events,
              photos,
              media,
              engagement: async () => undefined,
              clock: deps.clock,
            }),
            getGuestChecklist: makeGetGuestChecklist({
              events: deps.events,
              missions,
              challenges,
              clock: deps.clock,
            }),
          },
        }),
      )

      // Stands in for `moderationRoutes`, which owns the same `DELETE` for a moderator
      // and which `server.ts` mounts after this router. Real `requireCapability`, so what a
      // deferred request meets here is what it meets in production; the handler only
      // records that it was reached, since deleting is the other module's test.
      app.delete(
        '/api/events/:eventSlug/photos/:photoId',
        requireCapability('moderate', deps),
        (req, res) => {
          hostHandlerReached.push(req.path)
          sendNoContent(res)
        },
      )
      app.post('/sign-in/moderator', signInAs({ userId: MODERATOR, email: MODERATOR_EMAIL }))
      app.post('/sign-in/outsider', signInAs({ userId: OUTSIDER, email: 'autre@example.test' }))
    },
  })

  harness.events.seed(
    anEvent({
      id: WEDDING,
      slug: 'mariage',
      joinCode: 'H7K2QM',
      ...(options.settings === undefined ? {} : { settings: options.settings }),
    }),
    anEvent({ id: GALA, slug: 'gala', joinCode: 'B4N9PT' }),
  )

  harness.guests.seed(
    aGuest({
      id: GUEST,
      eventId: WEDDING,
      displayName: 'Léa',
      ...(options.revoked === true ? { revokedAt: AT } : {}),
    }),
    aGuest({ id: OTHER_GUEST, eventId: WEDDING, displayName: 'Sacha' }),
  )

  harness.memberships.seed({
    eventId: asEventId(WEDDING),
    userId: asUserId(MODERATOR),
    role: 'moderator',
    grantedAt: AT,
  })

  photos.seed(
    aPhoto({ id: PENDING, eventId: WEDDING, author: { kind: 'guest', id: GUEST } }),
    aPhoto({
      id: PUBLISHED,
      eventId: WEDDING,
      status: 'published',
      author: { kind: 'guest', id: GUEST },
    }),
    aPhoto({
      id: REJECTED,
      eventId: WEDDING,
      status: 'rejected',
      author: { kind: 'guest', id: GUEST },
    }),
    aPhoto({
      id: ANOTHER_GUESTS,
      eventId: WEDDING,
      author: { kind: 'guest', id: OTHER_GUEST },
    }),
    aPhoto({
      id: OTHERS_PUBLISHED,
      eventId: WEDDING,
      status: 'published',
      author: { kind: 'guest', id: OTHER_GUEST },
    }),
    aPhoto({
      id: GALA_PHOTO,
      eventId: GALA,
      status: 'published',
      author: { kind: 'guest', id: GUEST },
    }),
  )

  return {
    harness,
    app: harness.app,
    photos,
    reactions,
    media,
    missions,
    challenges,
    upload,
    tempDir,
    hostHandlerReached,
    engagements,
    token: harness.issueGuestToken(WEDDING, GUEST),
    galaToken: harness.issueGuestToken(GALA, GUEST),
  }
}

const cookie = (token: string): string => `${GUEST_COOKIE}=${token}`

// ------------------------------------------------------ upload: POST /photos --

describe('POST /api/events/:eventSlug/photos', () => {
  it('answers 201 with one outcome per file, in the order they were submitted', async () => {
    const subject = buildSubject()
    subject.upload.succeedsWith(stored(0, PENDING), stored(1, PUBLISHED))

    const response = await request(subject.app)
      .post(`${BASE}/photos`)
      .set('Cookie', cookie(subject.token))
      .field('caption', 'Les confettis')
      .attach('photos', Buffer.from('first-bytes'), 'first.jpg')
      .attach('photos', Buffer.from('second-bytes'), 'second.jpg')

    expect(response.status).toBe(201)
    expect(response.body.results).toEqual([
      { index: 0, status: 'accepted', photoId: PENDING },
      { index: 1, status: 'accepted', photoId: PUBLISHED },
    ])
  })

  it('answers 413 storage.boxFull when the free-disk-space guard reports insufficient room (G3-06)', async () => {
    // Below the floor on either checked path refuses the whole request before multer
    // reads a single byte — proven by the use case never being reached at all.
    const subject = buildSubject()
    subject.harness.diskSpaceChecker.set('/media', 0)

    const response = await request(subject.app)
      .post(`${BASE}/photos`)
      .set('Cookie', cookie(subject.token))
      .attach('photos', Buffer.from('first-bytes'), 'first.jpg')

    expect(response.status).toBe(413)
    expect(response.body.error.code).toBe('storage.boxFull')
    expect(subject.upload.calls).toHaveLength(0)
  })

  it('answers 429 upload.busy once the shared upload concurrency cap is reached (G3-06)', async () => {
    // The semaphore runs after `requireGuest`, so this request carries a valid token;
    // what is under test here is only the cap itself, at a limit this test can
    // actually reach. A route-level mutation (sharing this limiter with the clip
    // route) is covered at `server.ts` wiring level, not here.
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
      .post(`${BASE}/photos`)
      .set('Cookie', cookie(subject.token))
      .attach('photos', Buffer.from('first-bytes'), 'first.jpg')

    expect(response.status).toBe(429)
    expect(response.body.error.code).toBe('upload.busy')
    expect(response.headers['retry-after']).toBe('2')
    await vi.waitFor(() =>
      expect(subject.engagements).toEqual([{ eventId: WEDDING, metric: 'uploadBusy', delta: 1 }]),
    )
  })

  it('takes no upload slot for a request without a valid guest token, whatever the cap', async () => {
    // Review S2: the slot used to be taken before `requireGuest`, so anyone, with no token
    // at all, could hold one. With a cap of zero every request that reaches the semaphore is
    // refused 429, so a 401 here proves the request never got that far.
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
      .post(`${BASE}/photos`)
      .attach('photos', Buffer.from('first-bytes'), 'first.jpg')

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('auth.required')
  })

  it('hands the use case the received bytes, the resolved event and the guest author', async () => {
    // The event and the author come from the verified token, never from the path — the
    // 1.0 upload endpoint took its event from a query parameter.
    const subject = buildSubject()
    subject.upload.succeedsWith(stored(0, PENDING))

    await request(subject.app)
      .post(`${BASE}/photos`)
      .set('Cookie', cookie(subject.token))
      .field('caption', 'Les confettis')
      .attach('photos', Buffer.from('first-bytes'), 'first.jpg')
      .expect(201)

    const call = subject.upload.calls[0]
    expect(call?.eventId).toBe(WEDDING)
    expect(call?.author).toEqual({ kind: 'guest', guestId: GUEST })
    expect(call?.files).toHaveLength(1)
    // The bytes are read through the file's reader while the use case runs (see `received`).
    expect(subject.upload.received[0]).toEqual([{ text: 'first-bytes', declaredName: 'first.jpg' }])
    expect(call?.caption).toBe('Les confettis')
  })

  it('omits the caption entirely when the form sent none', async () => {
    // Absent and "cleared" are different intents under exactOptionalPropertyTypes, and
    // only the second may reach the domain as a value.
    const subject = buildSubject()
    subject.upload.succeedsWith(stored(0, PENDING))

    await request(subject.app)
      .post(`${BASE}/photos`)
      .set('Cookie', cookie(subject.token))
      .attach('photos', Buffer.from('first-bytes'), 'first.jpg')
      .expect(201)

    expect(subject.upload.calls.map((call) => 'caption' in call)).toEqual([false])
  })

  it('reports a duplicate as a success, because a retry is not a failure', async () => {
    // A double-tapped "Envoyer" or a reconnect mid-upload. 1.0 answered it with a
    // second identical slide on the wall.
    const subject = buildSubject()
    subject.upload.succeedsWith(duplicate(0, PENDING))

    const response = await request(subject.app)
      .post(`${BASE}/photos`)
      .set('Cookie', cookie(subject.token))
      .attach('photos', Buffer.from('same-bytes'), 'again.jpg')

    expect(response.status).toBe(201)
    expect(response.body.results).toEqual([{ index: 0, status: 'duplicate', photoId: PENDING }])
  })

  it('names the one refused file and still accepts the others', async () => {
    // A guest who selected five photos and one screenshot must not have to re-pick all
    // six on venue Wi-Fi.
    const subject = buildSubject()
    subject.upload.succeedsWith(
      stored(0, PENDING),
      refused(1, DomainError.quotaExceeded('photo.pixelBudgetExceeded')),
      stored(2, PUBLISHED),
    )

    const response = await request(subject.app)
      .post(`${BASE}/photos`)
      .set('Cookie', cookie(subject.token))
      .attach('photos', Buffer.from('one'), 'one.jpg')
      .attach('photos', Buffer.from('two'), 'two.jpg')
      .attach('photos', Buffer.from('three'), 'three.jpg')

    expect(response.status).toBe(201)
    expect(response.body.results).toEqual([
      { index: 0, status: 'accepted', photoId: PENDING },
      { index: 1, status: 'rejected', code: 'photo.pixelBudgetExceeded' },
      { index: 2, status: 'accepted', photoId: PUBLISHED },
    ])
  })

  it('answers 400 for a multipart request carrying no file at all', async () => {
    const subject = buildSubject()

    const response = await request(subject.app)
      .post(`${BASE}/photos`)
      .set('Cookie', cookie(subject.token))
      .field('caption', 'sans photo')

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('upload.noFiles')
    expect(subject.upload.calls).toHaveLength(0)
  })

  it('answers 400 when the request was not multipart at all', async () => {
    const subject = buildSubject()

    const response = await request(subject.app)
      .post(`${BASE}/photos`)
      .set('Cookie', cookie(subject.token))
      .send({ photos: 'not-a-file' })

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('upload.noFiles')
  })

  it('answers 400 for a text field this contract does not define', async () => {
    const subject = buildSubject()

    const response = await request(subject.app)
      .post(`${BASE}/photos`)
      .set('Cookie', cookie(subject.token))
      .field('nickname', 'Léa')
      .attach('photos', Buffer.from('one'), 'one.jpg')

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('request.invalid')
    expect(subject.upload.calls).toHaveLength(0)
  })

  it('answers 400 for a file sent under a field name that is not photos', async () => {
    // `LIMIT_UNEXPECTED_FILE` from multer, translated once in the error handler.
    const subject = buildSubject()

    const response = await request(subject.app)
      .post(`${BASE}/photos`)
      .set('Cookie', cookie(subject.token))
      .attach('image', Buffer.from('one'), 'one.jpg')

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('upload.unexpectedField')
  })

  it('answers 413 for a file over the configured byte limit', async () => {
    const subject = buildSubject({
      config: {
        uploads: {
          maxBytes: 8,
          maxFiles: 20,
          maxQueuedPhotoRequests: 1_000,
          maxConcurrentRequests: 1000,
          maxConcurrentRequestsPerEvent: 1_000,
          maxConcurrentClipRequests: 1000,
          maxConcurrentClipRequestsPerEvent: 1_000,
          bodyTimeoutMs: 600_000,
        },
      },
    })

    const response = await request(subject.app)
      .post(`${BASE}/photos`)
      .set('Cookie', cookie(subject.token))
      .attach('photos', Buffer.alloc(64, 0x41), 'huge.jpg')

    expect(response.status).toBe(413)
    expect(response.body.error.code).toBe('upload.tooLarge')
    await vi.waitFor(() =>
      expect(subject.engagements).toEqual([
        { eventId: WEDDING, metric: 'uploadTooLarge', delta: 1 },
      ]),
    )
  })

  it('counts nothing for a refusal that is not the box being busy or the file being too large', async () => {
    const subject = buildSubject({
      config: {
        uploads: {
          maxBytes: 8,
          maxFiles: 20,
          maxQueuedPhotoRequests: 1_000,
          maxConcurrentRequests: 1000,
          maxConcurrentRequestsPerEvent: 1_000,
          maxConcurrentClipRequests: 1000,
          maxConcurrentClipRequestsPerEvent: 1_000,
          bodyTimeoutMs: 600_000,
        },
      },
    })

    const response = await request(subject.app)
      .post(`${BASE}/photos`)
      .set('Cookie', cookie(subject.token))

    expect(response.status).toBe(400)
    // A counted refusal sent afterwards: once it is in, anything the first one counted is too.
    const tooLarge = await request(subject.app)
      .post(`${BASE}/photos`)
      .set('Cookie', cookie(subject.token))
      .attach('photos', Buffer.alloc(64, 0x41), 'huge.jpg')
    expect(tooLarge.status).toBe(413)
    await vi.waitFor(() =>
      expect(subject.engagements).toContainEqual({
        eventId: WEDDING,
        metric: 'uploadTooLarge',
        delta: 1,
      }),
    )
    expect(subject.engagements).toEqual([{ eventId: WEDDING, metric: 'uploadTooLarge', delta: 1 }])
  })

  it('answers 413 for a batch whose files are each inside the per-file limit but together are not', async () => {
    // The defect this covers: multer bounds a file and a count, never the total, so at
    // the shipped defaults one request could buffer 20 x 25 MB = 500 MB into a
    // container given 1 GB. Both files here are well under `maxBytes`, which is exactly
    // why nothing refused them before.
    const subject = buildSubject({
      config: {
        uploads: {
          maxBytes: 64,
          maxFiles: 20,
          maxQueuedPhotoRequests: 1_000,
          maxConcurrentRequests: 1000,
          maxConcurrentRequestsPerEvent: 1_000,
          maxConcurrentClipRequests: 1000,
          maxConcurrentClipRequestsPerEvent: 1_000,
          bodyTimeoutMs: 600_000,
        },
      },
      maxUploadBytesPerRequest: 100,
    })

    const response = await request(subject.app)
      .post(`${BASE}/photos`)
      .set('Cookie', cookie(subject.token))
      .attach('photos', Buffer.alloc(64, 0x41), 'first.jpg')
      .attach('photos', Buffer.alloc(64, 0x42), 'second.jpg')

    expect(response.status).toBe(413)
    // A code `web/src/lib/i18n/fr.ts` answers in French, not a dropped connection.
    expect(response.body.error.code).toBe('upload.tooLarge')
    // The bound stopped the request while it was being read: the use case never ran,
    // so nothing was hashed, decoded or written for a batch that was never going to be
    // accepted.
    expect(subject.upload.calls).toHaveLength(0)
  })

  it('accepts a batch that fills the per-request budget exactly, so the bound is a ceiling and not a fence', async () => {
    const subject = buildSubject({
      config: {
        uploads: {
          maxBytes: 64,
          maxFiles: 20,
          maxQueuedPhotoRequests: 1_000,
          maxConcurrentRequests: 1000,
          maxConcurrentRequestsPerEvent: 1_000,
          maxConcurrentClipRequests: 1000,
          maxConcurrentClipRequestsPerEvent: 1_000,
          bodyTimeoutMs: 600_000,
        },
      },
      maxUploadBytesPerRequest: 128,
    })
    subject.upload.succeedsWith(stored(0, PENDING), stored(1, PUBLISHED))

    const response = await request(subject.app)
      .post(`${BASE}/photos`)
      .set('Cookie', cookie(subject.token))
      .attach('photos', Buffer.alloc(64, 0x41), 'first.jpg')
      .attach('photos', Buffer.alloc(64, 0x42), 'second.jpg')

    expect(response.status).toBe(201)
    expect(subject.upload.calls[0]?.files).toHaveLength(2)
  })

  it('never refuses a single file MAX_UPLOAD_BYTES allows, even when the aggregate ceiling is smaller', async () => {
    // A per-request ceiling under `MAX_UPLOAD_BYTES` would be a configuration arguing
    // with itself: the guest refused at a size the same operator had just permitted,
    // with no way to send one photo at all.
    const subject = buildSubject({
      config: {
        uploads: {
          maxBytes: 64,
          maxFiles: 20,
          maxQueuedPhotoRequests: 1_000,
          maxConcurrentRequests: 1000,
          maxConcurrentRequestsPerEvent: 1_000,
          maxConcurrentClipRequests: 1000,
          maxConcurrentClipRequestsPerEvent: 1_000,
          bodyTimeoutMs: 600_000,
        },
      },
      maxUploadBytesPerRequest: 8,
    })
    subject.upload.succeedsWith(stored(0, PENDING))

    const response = await request(subject.app)
      .post(`${BASE}/photos`)
      .set('Cookie', cookie(subject.token))
      .attach('photos', Buffer.alloc(64, 0x41), 'only.jpg')

    expect(response.status).toBe(201)
  })

  it('answers 400 for more files than the deployment allows in one request', async () => {
    const subject = buildSubject({
      config: {
        uploads: {
          maxBytes: 25_000_000,
          maxFiles: 1,
          maxQueuedPhotoRequests: 1_000,
          maxConcurrentRequests: 1000,
          maxConcurrentRequestsPerEvent: 1_000,
          maxConcurrentClipRequests: 1000,
          maxConcurrentClipRequestsPerEvent: 1_000,
          bodyTimeoutMs: 600_000,
        },
      },
    })

    const response = await request(subject.app)
      .post(`${BASE}/photos`)
      .set('Cookie', cookie(subject.token))
      .attach('photos', Buffer.from('one'), 'one.jpg')
      .attach('photos', Buffer.from('two'), 'two.jpg')

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('upload.tooManyFiles')
  })

  it('answers 404 event.notFound for a token issued for another event', async () => {
    // The cross-event attack: a guest at the gala pointing their own cookie at the
    // wedding's upload endpoint.
    const subject = buildSubject()

    const response = await request(subject.app)
      .post(`${BASE}/photos`)
      .set('Cookie', cookie(subject.galaToken))
      .attach('photos', Buffer.from('one'), 'one.jpg')

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('event.notFound')
    expect(subject.upload.calls).toHaveLength(0)
  })

  it('answers 403 guest.revoked for a guest the host removed', async () => {
    const subject = buildSubject({ revoked: true })

    const response = await request(subject.app)
      .post(`${BASE}/photos`)
      .set('Cookie', cookie(subject.token))
      .attach('photos', Buffer.from('one'), 'one.jpg')

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('guest.revoked')
  })

  it('answers 401 with no cookie at all', async () => {
    const subject = buildSubject()

    const response = await request(subject.app)
      .post(`${BASE}/photos`)
      .attach('photos', Buffer.from('one'), 'one.jpg')

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('auth.required')
  })

  it('passes a domain refusal through at its own status', async () => {
    const subject = buildSubject()
    subject.upload.failsWith(DomainError.conflict('event.notAcceptingUploads'))

    const response = await request(subject.app)
      .post(`${BASE}/photos`)
      .set('Cookie', cookie(subject.token))
      .attach('photos', Buffer.from('one'), 'one.jpg')

    expect(response.status).toBe(409)
    expect(response.body.error.code).toBe('event.notAcceptingUploads')
  })

  it("answers 429 once this guest's per-minute upload budget is spent", async () => {
    const subject = buildSubject({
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
    subject.upload.succeedsWith(stored(0, PENDING))

    await request(subject.app)
      .post(`${BASE}/photos`)
      .set('Cookie', cookie(subject.token))
      .attach('photos', Buffer.from('one'), 'one.jpg')
      .expect(201)

    const response = await request(subject.app)
      .post(`${BASE}/photos`)
      .set('Cookie', cookie(subject.token))
      .attach('photos', Buffer.from('two'), 'two.jpg')

    expect(response.status).toBe(429)
    expect(response.body.error.code).toBe('rate.limited')
  })
})

describe('POST /api/events/:slug/photos: the two rate stages (review S1)', () => {
  const limits = (uploadPerMinute: number, uploadPerIpPerMinute: number) => ({
    rateLimits: {
      uploadPerMinute,
      uploadPerIpPerMinute,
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
  })

  const send = (subject: Subject, token: string, name: string) =>
    request(subject.app)
      .post(`${BASE}/photos`)
      .set('Cookie', cookie(token))
      .attach('photos', Buffer.from(name), `${name}.jpg`)

  it('gives a second guest behind the same address a budget of their own', async () => {
    const subject = buildSubject({ config: limits(1, 300) })
    subject.upload.succeedsWith(stored(0, PENDING))
    const other = subject.harness.issueGuestToken(WEDDING, OTHER_GUEST)

    await send(subject, subject.token, 'one').expect(201)
    expect((await send(subject, subject.token, 'two')).status).toBe(429)

    expect((await send(subject, other, 'three')).status).toBe(201)
  })

  it('holds the per-address ceiling even when the guests behind it change', async () => {
    const subject = buildSubject({ config: limits(12, 1) })
    subject.upload.succeedsWith(stored(0, PENDING))
    const other = subject.harness.issueGuestToken(WEDDING, OTHER_GUEST)

    await send(subject, subject.token, 'one').expect(201)
    const second = await send(subject, other, 'two')

    expect(second.status).toBe(429)
    expect(second.body.error.code).toBe('rate.limited')
  })

  it('refuses a guest over their budget before the body is read', async () => {
    // The batch below is over the per-request byte bound, which multer answers 413 while it reads
    // the body (see the test above). A 429 here is the proof that the guest's limiter ran first.
    const subject = buildSubject({
      config: {
        ...limits(1, 300),
        uploads: {
          maxBytes: 64,
          maxFiles: 20,
          maxQueuedPhotoRequests: 1_000,
          maxConcurrentRequests: 1000,
          maxConcurrentRequestsPerEvent: 1000,
          maxConcurrentClipRequests: 1000,
          maxConcurrentClipRequestsPerEvent: 1000,
          bodyTimeoutMs: 600_000,
        },
      },
      maxUploadBytesPerRequest: 100,
    })
    subject.upload.succeedsWith(stored(0, PENDING))
    await send(subject, subject.token, 'one').expect(201)

    const response = await request(subject.app)
      .post(`${BASE}/photos`)
      .set('Cookie', cookie(subject.token))
      .attach('photos', Buffer.alloc(64, 0x41), 'first.jpg')
      .attach('photos', Buffer.alloc(64, 0x42), 'second.jpg')

    expect(response.status).toBe(429)
    expect(response.headers['retry-after']).toBe('60')
  })
})

// ------------------------------------------------- mine: GET /photos/mine --

describe('GET /api/events/:eventSlug/photos/mine', () => {
  it('returns the guest own photos whatever their status', async () => {
    // A guest who cannot see that a photo is awaiting moderation sends it again, and
    // the host moderates the same photo twice.
    const subject = buildSubject()

    const response = await request(subject.app)
      .get(`${BASE}/photos/mine`)
      .set('Cookie', cookie(subject.token))

    expect(response.status).toBe(200)
    // Sorted, because what this route promises is *which* photos come back and not the
    // order they arrive in: the three fixtures share a timestamp, so their order is the
    // repository's tie-break, which `photoRepositoryContract` asserts on its own terms.
    // Pinning it here as well made this test fail for a change it is not about.
    expect(response.body.items.map((item: { status: string }) => item.status).sort()).toEqual([
      'pending',
      'published',
      'rejected',
    ])
  })

  it('names the mission a photo was filed under, and only for the guest that sent it', async () => {
    const subject = buildSubject()
    subject.missions.seed(aMission({ id: 'm1', eventId: WEDDING, prompt: 'un selfie' }))
    subject.photos.seed(
      aPhoto({
        id: 'filed',
        eventId: WEDDING,
        author: { kind: 'guest', id: GUEST },
        missionId: 'm1',
        challengeId: 'c1',
      }),
    )

    const response = await request(subject.app)
      .get(`${BASE}/photos/mine`)
      .set('Cookie', cookie(subject.token))

    const filed = response.body.items.find((item: { id: string }) => item.id === 'filed')
    expect(filed).toMatchObject({ missionPrompt: 'un selfie', answeredChallenge: true })
    const others = response.body.items.filter((item: { id: string }) => item.id !== 'filed')
    expect(others.every((item: { missionPrompt: unknown }) => item.missionPrompt === null)).toBe(
      true,
    )
  })

  it('says whether the event still takes photos, so the upload screen can say it is over', async () => {
    const live = buildSubject()
    const liveResponse = await request(live.app)
      .get(`${BASE}/photos/mine`)
      .set('Cookie', cookie(live.token))
    expect(liveResponse.body.acceptingUploads).toBe(true)

    const ended = buildSubject()
    ended.harness.events.seed(
      anEvent({ id: 'ended-id', slug: 'termine', joinCode: 'C10SED', status: 'closed' }),
    )
    ended.harness.guests.seed(aGuest({ id: GUEST, eventId: 'ended-id', displayName: 'Léa' }))

    const endedResponse = await request(ended.app)
      .get('/api/events/termine/photos/mine')
      .set('Cookie', cookie(ended.harness.issueGuestToken('ended-id', GUEST)))

    // The guest's own photos stay readable after the close; only the answer to "can I send more" changes.
    expect(endedResponse.status).toBe(200)
    expect(endedResponse.body.acceptingUploads).toBe(false)
  })

  it('carries the host’s welcome message, also on an evening that has been closed', async () => {
    // The message stays on the page a guest already has open: only "can I send more" changes.
    const ended = buildSubject()
    ended.harness.events.seed(
      anEvent({
        id: 'ended-id',
        slug: 'termine',
        joinCode: 'C10SED',
        status: 'closed',
        settings: { welcomeMessage: 'Merci d’être venus' },
      }),
    )
    ended.harness.guests.seed(aGuest({ id: GUEST, eventId: 'ended-id', displayName: 'Léa' }))

    const response = await request(ended.app)
      .get('/api/events/termine/photos/mine')
      .set('Cookie', cookie(ended.harness.issueGuestToken('ended-id', GUEST)))

    expect(response.status).toBe(200)
    expect(response.body.brand).toMatchObject({ welcomeMessage: 'Merci d’être venus' })
  })

  it('carries the event’s look as it is now, so a guest who joined before a change learns of it', async () => {
    // Populated, not merely declared: `dtoContract.test.ts` cannot see a presenter that declares
    // the field and never fills it. The join's copy of the theme is a snapshot and the upload
    // screen has no other read that could learn the host changed it.
    const subject = buildSubject({
      settings: {
        theme: {
          accentHue: 345,
          fonts: 'serif',
          frame: 'square',
          ambiance: 'guinguette',
        },
      },
    })

    const response = await request(subject.app)
      .get(`${BASE}/photos/mine`)
      .set('Cookie', cookie(subject.token))

    expect(response.status).toBe(200)
    expect(response.body.theme).toEqual({
      accentHue: 345,
      fonts: 'serif',
      frame: 'square',
      ambiance: 'guinguette',
      groundUrl: null,
    })
  })

  it('carries the default look for an event whose host chose nothing', async () => {
    const subject = buildSubject()

    const response = await request(subject.app)
      .get(`${BASE}/photos/mine`)
      .set('Cookie', cookie(subject.token))

    expect(response.body.theme).toEqual({
      accentHue: 305,
      fonts: 'sans',
      frame: 'soft',
      ambiance: 'eventslide',
      groundUrl: null,
    })
  })

  it('carries the thumb url and the caption, and never a storage path', async () => {
    const subject = buildSubject()

    const response = await request(subject.app)
      .get(`${BASE}/photos/mine`)
      .set('Cookie', cookie(subject.token))

    // Found by id rather than by position: the three fixtures share a timestamp, so
    // which one leads is the repository's tie-break and not this route's promise.
    const pending = response.body.items.find((item: { id: string }) => item.id === PENDING)

    expect(pending).toEqual({
      id: PENDING,
      status: 'pending',
      thumbUrl: `/api/events/mariage/photos/${PENDING}/thumb`,
      caption: null,
      createdAt: AT.toISOString(),
      canDelete: true,
      missionPrompt: null,
      answeredChallenge: false,
      awaitsReveal: false,
      // The clip facet, `null` on a photograph rather than absent, so no client has to
      // test for a missing key before deciding what to render.
      kind: 'photo',
      videoUrl: null,
      durationMs: null,
    })
  })

  describe('the reveal gate and the roll of a disposable-camera evening (spec 23)', () => {
    /** One hour after the harness clock (AT): the evening is still held back. */
    const WAITING = {
      reveal: { enabled: true, at: new Date(AT.getTime() + 3_600_000), film: true },
      maxPhotosPerGuest: 5,
    }
    const mine = (subject: Subject) =>
      request(subject.app).get(`${BASE}/photos/mine`).set('Cookie', cookie(subject.token))

    it('keeps the guest’s own photographs, marks the published one undeveloped and never alters a status', async () => {
      const subject = buildSubject({ settings: WAITING })

      const response = await mine(subject)

      const byId = Object.fromEntries(
        response.body.items.map((item: { id: string }) => [item.id, item]),
      )
      expect(byId[PUBLISHED]).toMatchObject({ status: 'published', awaitsReveal: true })
      expect(byId[PENDING]).toMatchObject({ status: 'pending', awaitsReveal: false })
      expect(byId[REJECTED]).toMatchObject({ status: 'rejected', awaitsReveal: false })
    })

    it('carries the reveal block and the roll as the server counts them', async () => {
      const subject = buildSubject({ settings: WAITING })

      const response = await mine(subject)

      expect(response.body.reveal).toEqual({
        enabled: true,
        revealed: false,
        atMs: AT.getTime() + 3_600_000,
        serverNowMs: AT.getTime(),
        film: true,
      })
      expect(response.body.shots).toEqual({ max: 5, taken: 3 })
    })

    it('stops saying a photograph awaits once the evening is revealed', async () => {
      const subject = buildSubject({
        settings: { ...WAITING, reveal: { enabled: true, at: AT, film: true } },
      })

      const response = await mine(subject)

      expect(response.body.reveal.revealed).toBe(true)
      expect(
        response.body.items.filter((item: { awaitsReveal: boolean }) => item.awaitsReveal),
      ).toEqual([])
    })

    it('has no roll and no held-back evening for an event that never chose the mode', async () => {
      const subject = buildSubject()

      const response = await mine(subject)

      expect(response.body.shots).toBeNull()
      expect(response.body.reveal).toMatchObject({ enabled: false, revealed: true, atMs: null })
    })

    it('refuses a reaction before the reveal as a photograph that does not exist', async () => {
      const subject = buildSubject({ settings: WAITING })

      const response = await request(subject.app)
        .post(`${BASE}/photos/${OTHERS_PUBLISHED}/reactions`)
        .set('Cookie', cookie(subject.token))
        .send({ kind: 'love' })

      expect(response.status).toBe(404)
      expect(response.body.error.code).toBe('photo.notFound')
    })
  })

  it('never shows another guest photo, nor one from another event', async () => {
    const subject = buildSubject()

    const response = await request(subject.app)
      .get(`${BASE}/photos/mine`)
      .set('Cookie', cookie(subject.token))

    const ids = response.body.items.map((item: { id: string }) => item.id)
    expect(ids).not.toContain(ANOTHER_GUESTS)
    expect(ids).not.toContain(GALA_PHOTO)
  })

  it('is never stored, so a reload always shows the current decision', async () => {
    const subject = buildSubject()

    const response = await request(subject.app)
      .get(`${BASE}/photos/mine`)
      .set('Cookie', cookie(subject.token))

    expect(response.headers['cache-control']).toBe('no-store')
  })

  it.each([
    { status: 'pending', id: PENDING, canDelete: true },
    { status: 'rejected', id: REJECTED, canDelete: true },
    { status: 'published', id: PUBLISHED, canDelete: false },
  ])('reports canDelete $canDelete for a $status photo', async ({ id, canDelete }) => {
    // Published is the host's to pull off the wall, so the button must already be off.
    const subject = buildSubject()

    const response = await request(subject.app)
      .get(`${BASE}/photos/mine`)
      .set('Cookie', cookie(subject.token))

    const item = response.body.items.find((candidate: { id: string }) => candidate.id === id)
    expect(item.canDelete).toBe(canDelete)
  })

  it('reports canDelete false past the grace window', async () => {
    const subject = buildSubject()
    subject.harness.clock.advance(16 * 60 * 1000)

    const response = await request(subject.app)
      .get(`${BASE}/photos/mine`)
      .set('Cookie', cookie(subject.token))

    const item = response.body.items.find((candidate: { id: string }) => candidate.id === PENDING)
    expect(item.canDelete).toBe(false)
  })

  it('reports canDelete false for every photo when the host turned self-deletion off', async () => {
    // It must agree with what DELETE would answer: a true here is the enabled button
    // that then fails, which is the whole reason the field is computed server-side.
    const subject = buildSubject({ settings: { allowGuestSelfDelete: false } })

    const response = await request(subject.app)
      .get(`${BASE}/photos/mine`)
      .set('Cookie', cookie(subject.token))

    const flags = response.body.items.map((item: { canDelete: boolean }) => item.canDelete)
    expect(flags).toEqual([false, false, false])

    const refusal = await request(subject.app)
      .delete(`${BASE}/photos/${PENDING}`)
      .set('Cookie', cookie(subject.token))

    expect(refusal.status).toBe(403)
    expect(refusal.body.error.code).toBe('event.guestSelfDeleteDisabled')
  })
})

// --------------------------------------------- delete: DELETE /photos/:id --

describe('DELETE /api/events/:eventSlug/photos/:photoId', () => {
  it('lets the author take back their own pending photo inside the window', async () => {
    const subject = buildSubject()
    const pending = aPhoto({ id: PENDING, eventId: WEDDING })
    await subject.media.put(pending.eventId, pending.contentHash, 'original', Uint8Array.of(1))

    const response = await request(subject.app)
      .delete(`${BASE}/photos/${PENDING}`)
      .set('Cookie', cookie(subject.token))

    expect(response.status).toBe(204)
    expect(await subject.photos.findById(asEventId(WEDDING), asPhotoId(PENDING))).toBe(null)
    expect(subject.media.variantsOf(pending.eventId, pending.contentHash)).toEqual([])
    expect(subject.harness.bus.published).toContainEqual(
      expect.objectContaining({ type: 'photo.deleted' }),
    )
  })

  it('refuses a published photo, because pulling it off the wall is the host call', async () => {
    const subject = buildSubject()

    const response = await request(subject.app)
      .delete(`${BASE}/photos/${PUBLISHED}`)
      .set('Cookie', cookie(subject.token))

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('photo.deleteForbidden')
  })

  it('refuses another guest photo', async () => {
    const subject = buildSubject()

    const response = await request(subject.app)
      .delete(`${BASE}/photos/${ANOTHER_GUESTS}`)
      .set('Cookie', cookie(subject.token))

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('photo.deleteForbidden')
  })

  it('refuses a photo whose grace window has closed', async () => {
    const subject = buildSubject()
    subject.harness.clock.advance(16 * 60 * 1000)

    const response = await request(subject.app)
      .delete(`${BASE}/photos/${PENDING}`)
      .set('Cookie', cookie(subject.token))

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('photo.deleteForbidden')
  })
})

// ------------------------------------- caption: PATCH /photos/:id/caption --

/**
 * The button and the refusal are one rule (HTTP-M-10): the `canDelete` flag the phone is shown
 * must be exactly whether the same guest's `DELETE` is then accepted. Both read
 * `Photo.deletionVerdict`; walked here over the switch, the three photographs and the window.
 */
describe('the canDelete flag agrees with what DELETE then does', () => {
  const GRACE_MS = 15 * 60 * 1000
  const cases = [true, false].flatMap((allowGuestSelfDelete) =>
    [PENDING, PUBLISHED, REJECTED].flatMap((photoId) =>
      [0, GRACE_MS + 1].map((elapsedMs) => ({ allowGuestSelfDelete, photoId, elapsedMs })),
    ),
  )

  it.each(cases)(
    'self-deletion $allowGuestSelfDelete, photo $photoId, $elapsedMs ms after the upload',
    async ({ allowGuestSelfDelete, photoId, elapsedMs }) => {
      const subject = buildSubject({ settings: { allowGuestSelfDelete } })
      subject.harness.clock.advance(elapsedMs)

      const mine = await request(subject.app)
        .get(`${BASE}/photos/mine`)
        .set('Cookie', cookie(subject.token))
      const flagged = mine.body.items.find((item: { id: string }) => item.id === photoId) as {
        canDelete: boolean
      }
      const deleted = await request(subject.app)
        .delete(`${BASE}/photos/${photoId}`)
        .set('Cookie', cookie(subject.token))

      expect(flagged.canDelete).toBe(deleted.status === 204)
    },
  )
})

describe('PATCH /api/events/:eventSlug/photos/:photoId/caption', () => {
  it('writes the caption on the author own pending photo', async () => {
    const subject = buildSubject()

    const response = await request(subject.app)
      .patch(`${BASE}/photos/${PENDING}/caption`)
      .set('Cookie', cookie(subject.token))
      .send({ caption: 'Les confettis' })

    expect(response.status).toBe(204)
    const photo = await subject.photos.findById(asEventId(WEDDING), asPhotoId(PENDING))
    expect(photo?.caption?.value).toBe('Les confettis')
  })

  it('clears the caption when sent null', async () => {
    const subject = buildSubject()
    await request(subject.app)
      .patch(`${BASE}/photos/${PENDING}/caption`)
      .set('Cookie', cookie(subject.token))
      .send({ caption: 'Les confettis' })
      .expect(204)

    const response = await request(subject.app)
      .patch(`${BASE}/photos/${PENDING}/caption`)
      .set('Cookie', cookie(subject.token))
      .send({ caption: null })

    expect(response.status).toBe(204)
    const photo = await subject.photos.findById(asEventId(WEDDING), asPhotoId(PENDING))
    expect(photo?.caption).toBe(null)
  })

  it('refuses a caption on a photo already on the wall', async () => {
    const subject = buildSubject()

    const response = await request(subject.app)
      .patch(`${BASE}/photos/${PUBLISHED}/caption`)
      .set('Cookie', cookie(subject.token))
      .send({ caption: 'trop tard' })

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('photo.captionEditForbidden')
  })

  it('refuses a caption on another guest photo', async () => {
    const subject = buildSubject()

    const response = await request(subject.app)
      .patch(`${BASE}/photos/${ANOTHER_GUESTS}/caption`)
      .set('Cookie', cookie(subject.token))
      .send({ caption: 'pas la mienne' })

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('photo.captionEditForbidden')
  })

  it('refuses a caption when the host turned captions off', async () => {
    const subject = buildSubject({ settings: { allowCaptions: false } })

    const response = await request(subject.app)
      .patch(`${BASE}/photos/${PENDING}/caption`)
      .set('Cookie', cookie(subject.token))
      .send({ caption: 'interdite' })

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('event.captionsNotAllowed')
  })
})

// ------------------------------ reactions: POST /photos/:id/reactions --

describe('POST /api/events/:eventSlug/photos/:photoId/reactions', () => {
  it('records a reaction on a published photo', async () => {
    const subject = buildSubject()

    const response = await request(subject.app)
      .post(`${BASE}/photos/${OTHERS_PUBLISHED}/reactions`)
      .set('Cookie', cookie(subject.token))
      .send({ kind: 'love' })

    expect(response.status).toBe(204)
    expect(subject.harness.bus.published).toContainEqual(
      expect.objectContaining({ type: 'reaction.added', kind: 'love' }),
    )
  })

  it('answers 409 for the same kind twice, so a double tap is not a second count', async () => {
    const subject = buildSubject()
    await request(subject.app)
      .post(`${BASE}/photos/${OTHERS_PUBLISHED}/reactions`)
      .set('Cookie', cookie(subject.token))
      .send({ kind: 'love' })
      .expect(204)

    const response = await request(subject.app)
      .post(`${BASE}/photos/${OTHERS_PUBLISHED}/reactions`)
      .set('Cookie', cookie(subject.token))
      .send({ kind: 'love' })

    expect(response.status).toBe(409)
    expect(response.body.error.code).toBe('reaction.alreadyExists')
  })

  it('refuses a reaction on a pending photo: you react to what is on the wall', async () => {
    const subject = buildSubject()

    const response = await request(subject.app)
      .post(`${BASE}/photos/${PENDING}/reactions`)
      .set('Cookie', cookie(subject.token))
      .send({ kind: 'love' })

    expect(response.status).toBe(409)
    expect(response.body.error.code).toBe('reaction.notPublished')
  })

  it('answers 429 once this guest has spent their budget for the window', async () => {
    const subject = buildSubject({ budget: { windowMs: 60_000, maxPerWindow: 1 } })
    subject.reactions.seed(
      aReaction({ eventId: WEDDING, photoId: PUBLISHED, guestId: GUEST, kind: 'love' }),
    )

    const response = await request(subject.app)
      .post(`${BASE}/photos/${OTHERS_PUBLISHED}/reactions`)
      .set('Cookie', cookie(subject.token))
      .send({ kind: 'clap' })

    expect(response.status).toBe(429)
    expect(response.body.error.code).toBe('reaction.rateLimited')
    // The budget's own window (60 s here): without it a phone retries at once.
    expect(response.headers['retry-after']).toBe('60')
  })

  it('gives a second guest behind the same address a reaction budget of their own (review S1)', async () => {
    // The per-guest figure is one and the address ceiling is the default 600: the first guest spends
    // their tap, and a guest on the same address must still be able to react.
    const subject = buildSubject({
      config: {
        rateLimits: {
          uploadPerMinute: 12,
          uploadPerIpPerMinute: 300,
          joinPerMinute: 20,
          guestInvitePerMinute: 200,
          guestRsvpWritePerMinute: 30,
          loginPerMinute: 10,
          reactionPerMinute: 1,
          reactionPerIpPerMinute: 600,
          galleryPerMinute: 60,
          galleryMediaPerMinute: 600,
          galleryUnlockPerClient: 10,
          galleryUnlockPerLink: 50,
          eventCreationPerHour: 20,
          invitationsPerHour: 30,
          venuePhotosPerHour: 10,
          bookRequestsPerHour: 20,
          logosPerHour: 10,
          guestWritePerMinute: 300,
        },
      },
    })
    const other = subject.harness.issueGuestToken(WEDDING, OTHER_GUEST)
    const react = (token: string, kind: string, photo = OTHERS_PUBLISHED) =>
      request(subject.app)
        .post(`${BASE}/photos/${photo}/reactions`)
        .set('Cookie', cookie(token))
        .send({ kind })

    await react(subject.token, 'love').expect(204)
    expect((await react(subject.token, 'clap')).status).toBe(429)

    expect((await react(other, 'love', PUBLISHED)).status).toBe(204)
  })

  it("answers 429 once this guest's per-minute reaction limit is spent", async () => {
    // The guest limiter, in front of the use case and apart from the guest's own domain budget: the
    // budget here is generous, so only the limiter can refuse the second tap.
    const subject = buildSubject({
      config: {
        rateLimits: {
          uploadPerMinute: 12,
          uploadPerIpPerMinute: 300,
          joinPerMinute: 20,
          guestInvitePerMinute: 200,
          guestRsvpWritePerMinute: 30,
          loginPerMinute: 10,
          reactionPerMinute: 1,
          reactionPerIpPerMinute: 600,
          galleryPerMinute: 60,
          galleryMediaPerMinute: 600,
          galleryUnlockPerClient: 10,
          galleryUnlockPerLink: 50,
          eventCreationPerHour: 20,
          invitationsPerHour: 30,
          venuePhotosPerHour: 10,
          bookRequestsPerHour: 20,
          logosPerHour: 10,
          guestWritePerMinute: 300,
        },
      },
    })
    await request(subject.app)
      .post(`${BASE}/photos/${OTHERS_PUBLISHED}/reactions`)
      .set('Cookie', cookie(subject.token))
      .send({ kind: 'love' })
      .expect(204)

    const response = await request(subject.app)
      .post(`${BASE}/photos/${OTHERS_PUBLISHED}/reactions`)
      .set('Cookie', cookie(subject.token))
      .send({ kind: 'clap' })

    expect(response.status).toBe(429)
    expect(response.body.error.code).toBe('reaction.rateLimited')
    expect(
      subject.harness.bus.published.filter((frame) => frame.type === 'reaction.added'),
    ).toHaveLength(1)
  })

  it('refuses a reaction to the guest’s own photograph, and announces nothing', async () => {
    const subject = buildSubject()

    const response = await request(subject.app)
      .post(`${BASE}/photos/${PUBLISHED}/reactions`)
      .set('Cookie', cookie(subject.token))
      .send({ kind: 'love' })

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('reaction.ownPhoto')
    expect(
      subject.harness.bus.published.filter((frame) => frame.type === 'reaction.added'),
    ).toEqual([])
  })

  it('refuses every reaction when the host turned them off', async () => {
    const subject = buildSubject({ settings: { allowReactions: false } })

    const response = await request(subject.app)
      .post(`${BASE}/photos/${PUBLISHED}/reactions`)
      .set('Cookie', cookie(subject.token))
      .send({ kind: 'love' })

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('event.reactionsDisabled')
  })
})

// -------------------------- reactions: DELETE /photos/:id/reactions/:kind --

describe('DELETE /api/events/:eventSlug/photos/:photoId/reactions/:kind', () => {
  it('withdraws the guest own reaction', async () => {
    const subject = buildSubject()
    subject.reactions.seed(
      aReaction({ eventId: WEDDING, photoId: PUBLISHED, guestId: GUEST, kind: 'love' }),
    )

    const response = await request(subject.app)
      .delete(`${BASE}/photos/${PUBLISHED}/reactions/love`)
      .set('Cookie', cookie(subject.token))

    expect(response.status).toBe(204)
  })

  it('withdraws a reaction given to the guest’s own photograph, from before the rule existed', async () => {
    // Taking a reaction back is not what the own-photo rule refuses, so a guest who gave one
    // before it keeps their way out of it.
    const subject = buildSubject()
    subject.reactions.seed(
      aReaction({ eventId: WEDDING, photoId: PUBLISHED, guestId: GUEST, kind: 'clap' }),
    )

    await request(subject.app)
      .delete(`${BASE}/photos/${PUBLISHED}/reactions/clap`)
      .set('Cookie', cookie(subject.token))
      .expect(204)

    expect(
      await subject.reactions.findOne(
        asEventId(WEDDING),
        asPhotoId(PUBLISHED),
        asGuestId(GUEST),
        'clap',
      ),
    ).toBeNull()
  })

  it('answers 404 when there is nothing of that kind to withdraw', async () => {
    const subject = buildSubject()

    const response = await request(subject.app)
      .delete(`${BASE}/photos/${PUBLISHED}/reactions/love`)
      .set('Cookie', cookie(subject.token))

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('reaction.notFound')
  })

  it('cannot withdraw another guest reaction, which is simply not there', async () => {
    // Addressed by (event, photo, guest, kind), so another guest's row is never found
    // and the caller learns nothing about whether it exists.
    const subject = buildSubject()
    subject.reactions.seed(
      aReaction({ eventId: WEDDING, photoId: PUBLISHED, guestId: OTHER_GUEST, kind: 'love' }),
    )

    const response = await request(subject.app)
      .delete(`${BASE}/photos/${PUBLISHED}/reactions/love`)
      .set('Cookie', cookie(subject.token))

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('reaction.notFound')
  })
})

// ------------------------------- reactions: GET /photos/:id/reactions --

describe('GET /api/events/:eventSlug/photos/:photoId/reactions', () => {
  it('always carries every kind, zeroed, plus this phone own taps', async () => {
    const subject = buildSubject()
    subject.reactions.seed(
      aReaction({ id: 'r-1', eventId: WEDDING, photoId: PUBLISHED, guestId: GUEST, kind: 'love' }),
      aReaction({
        id: 'r-2',
        eventId: WEDDING,
        photoId: PUBLISHED,
        guestId: OTHER_GUEST,
        kind: 'love',
      }),
      aReaction({
        id: 'r-3',
        eventId: WEDDING,
        photoId: PUBLISHED,
        guestId: OTHER_GUEST,
        kind: 'clap',
      }),
    )

    const response = await request(subject.app)
      .get(`${BASE}/photos/${PUBLISHED}/reactions`)
      .set('Cookie', cookie(subject.token))

    expect(response.status).toBe(200)
    expect(response.body).toEqual({
      counts: { love: 2, laugh: 0, wow: 0, cheers: 0, clap: 1 },
      mine: ['love'],
    })
  })

  it('never leaks the unweighted total the photo of the night is ranked on', async () => {
    // Asserting the whole key set rather than `total === undefined`: an absent key is
    // also what a 404 body has, so the negative alone would hold even if the endpoint
    // had stopped answering.
    const subject = buildSubject()

    const response = await request(subject.app)
      .get(`${BASE}/photos/${PUBLISHED}/reactions`)
      .set('Cookie', cookie(subject.token))

    expect(response.status).toBe(200)
    expect(Object.keys(response.body).sort()).toEqual(['counts', 'mine'])
  })

  it('answers another guest photograph that is not on the wall like an unknown one', async () => {
    const subject = buildSubject()

    const response = await request(subject.app)
      .get(`${BASE}/photos/${ANOTHER_GUESTS}/reactions`)
      .set('Cookie', cookie(subject.token))

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('photo.notFound')
  })

  it('opens nobody else photograph before the reveal, and keeps the guest own one', async () => {
    const subject = buildSubject({
      settings: { reveal: { enabled: true, at: atPlus(3_600_000) } },
    })
    const read = (photo: string) =>
      request(subject.app)
        .get(`${BASE}/photos/${photo}/reactions`)
        .set('Cookie', cookie(subject.token))

    expect((await read(OTHERS_PUBLISHED)).status).toBe(404)
    expect((await read(PUBLISHED)).status).toBe(200)
  })
})

// ------------------------------- erasure: DELETE /guests/me --

describe('DELETE /api/events/:eventSlug/guests/me (guest self-service erasure)', () => {
  const erase = (subject: Subject, token = subject.token, slug = 'mariage') =>
    request(subject.app).delete(`/api/events/${slug}/guests/me`).set('Cookie', cookie(token))

  const photoIdsOf = async (subject: Subject, eventId: string): Promise<string[]> =>
    (await subject.photos.list(asEventId(eventId))).items.map((photo) => photo.id).sort()

  it('removes everything the guest sent, whatever its status, and the guest, and clears the cookie', async () => {
    const subject = buildSubject()

    const response = await erase(subject)

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ photos: 3, clips: 0, messages: 0 })
    expect(response.headers['cache-control']).toBe('no-store')
    expect(String(response.headers['set-cookie'])).toMatch(/es_guest=;/)
    expect(await photoIdsOf(subject, WEDDING)).toEqual([ANOTHER_GUESTS, OTHERS_PUBLISHED].sort())
    expect(await subject.harness.guests.findById(asEventId(WEDDING), asGuestId(GUEST))).toBeNull()
  })

  it('works on a published photo even when the host switched self-delete off', async () => {
    const subject = buildSubject({ settings: { allowGuestSelfDelete: false } })

    expect((await erase(subject)).status).toBe(200)
    expect(await photoIdsOf(subject, WEDDING)).not.toContain(PUBLISHED)
  })

  it('leaves the same guest id at another event untouched (tenant isolation)', async () => {
    const subject = buildSubject()

    await erase(subject)

    expect(await photoIdsOf(subject, GALA)).toEqual([GALA_PHOTO])
  })

  it('refuses the wedding path to a token that names the gala, and erases nothing', async () => {
    const subject = buildSubject()

    const response = await erase(subject, subject.galaToken)

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('event.notFound')
    expect(await photoIdsOf(subject, WEDDING)).toContain(PENDING)
    expect(await photoIdsOf(subject, GALA)).toEqual([GALA_PHOTO])
  })

  it('erases at the event in the path, with the gala token on the gala path, and not the wedding', async () => {
    const subject = buildSubject()
    subject.harness.guests.seed(aGuest({ id: GUEST, eventId: GALA }))

    const response = await erase(subject, subject.galaToken, 'gala')

    expect(response.status).toBe(200)
    expect(await photoIdsOf(subject, GALA)).toEqual([])
    expect(await photoIdsOf(subject, WEDDING)).toContain(PENDING)
  })

  it('lets a revoked guest erase what they sent: the host decision about them does not remove that right', async () => {
    const subject = buildSubject({ revoked: true })

    const response = await erase(subject)

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ photos: 3, clips: 0, messages: 0 })
    expect(await photoIdsOf(subject, WEDDING)).not.toContain(PENDING)
    expect(await photoIdsOf(subject, WEDDING)).toContain(ANOTHER_GUESTS)
  })

  it('gives a revoked token nothing else: every other guest route still answers 403 guest.revoked', async () => {
    const subject = buildSubject({ revoked: true })
    const withToken = { Cookie: cookie(subject.token) }

    const answers = await Promise.all([
      request(subject.app).get(`${BASE}/photos/mine`).set(withToken),
      request(subject.app)
        .patch(`${BASE}/guests/${GUEST}`)
        .set(withToken)
        .send({ displayName: 'x' }),
      request(subject.app).delete(`${BASE}/photos/${PENDING}`).set(withToken),
      request(subject.app)
        .post(`${BASE}/photos/${PUBLISHED}/reactions`)
        .set(withToken)
        .send({ kind: 'love' }),
    ])

    expect(answers.map((answer) => answer.status)).toEqual([403, 403, 403, 403])
    expect(answers.map((answer) => answer.body.error.code)).toEqual(Array(4).fill('guest.revoked'))
  })

  it('still refuses a forged token and another event token on the erase route, revoked guest or not', async () => {
    const subject = buildSubject({ revoked: true })

    const forged = await erase(subject, 'x'.repeat(40))
    const foreign = await erase(subject, subject.galaToken)

    expect(forged.status).toBe(401)
    expect(foreign.status).toBe(404)
    expect(await photoIdsOf(subject, WEDDING)).toContain(PENDING)
  })

  it('answers a purge-held event with the generic failure a photo deletion gets, and erases nothing', async () => {
    const subject = buildSubject()
    await subject.harness.events.setPurgeHeld(asEventId(WEDDING), AT)

    const response = await erase(subject)

    expect(response.status).toBe(500)
    expect(response.body.error.code).toBe('photo.deleteFailed')
    expect(await photoIdsOf(subject, WEDDING)).toContain(PENDING)
    expect(
      await subject.harness.guests.findById(asEventId(WEDDING), asGuestId(GUEST)),
    ).not.toBeNull()
  })

  it('leaves a photograph the operator took down alone, keeping the guest row without its name', async () => {
    const subject = buildSubject()
    await subject.photos.setTakenDown(asEventId(WEDDING), asPhotoId(PUBLISHED), AT)

    const response = await erase(subject)

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ photos: 2, clips: 0, messages: 0 })
    expect((await subject.photos.locate(asPhotoId(PUBLISHED)))?.takenDownAt).not.toBeNull()
    const kept = await subject.harness.guests.findById(asEventId(WEDDING), asGuestId(GUEST))
    expect(kept?.label()).toBeNull()
  })

  it('answers 404 event.notFound on an event the operator took down, as every guest route does', async () => {
    const subject = buildSubject()
    await subject.harness.events.setTakenDown(asEventId(WEDDING), AT)

    const response = await erase(subject)

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('event.notFound')
    expect(await photoIdsOf(subject, WEDDING)).toContain(PENDING)
  })

  it('answers 401 guestToken.malformed to the token it just erased, so the phone drops it', async () => {
    const subject = buildSubject()
    await erase(subject)

    const again = await erase(subject)

    expect(again.status).toBe(401)
    expect(again.body.error.code).toBe('guestToken.malformed')
  })
})

// ------------------------------------- rename: PATCH /guests/:guestId --

describe('PATCH /api/events/:eventSlug/guests/:guestId', () => {
  const rename = (subject: Subject, displayName: string | null, target = GUEST) =>
    request(subject.app)
      .patch(`${BASE}/guests/${target}`)
      .set('Cookie', cookie(subject.token))
      .send({ displayName })

  const nameOf = async (
    subject: Subject,
    eventId: string,
    guestId: string,
  ): Promise<string | null | undefined> =>
    (await subject.harness.guests.findById(asEventId(eventId), asGuestId(guestId)))?.label()

  it('lets a guest change the name their photos are signed with, and says what is stored', async () => {
    const subject = buildSubject()

    const response = await rename(subject, 'Léa D.')

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ guestId: GUEST, displayName: 'Léa D.' })
    expect(await nameOf(subject, WEDDING, GUEST)).toBe('Léa D.')
    // A name is the one thing on this answer a phone is about to print on a projector.
    expect(response.headers['cache-control']).toBe('no-store')
  })

  it('answers the name as the domain stored it, not as it was typed', async () => {
    // Folded and trimmed by `DisplayName`: the phone shows what the wall will print.
    const subject = buildSubject()

    const response = await rename(subject, '  Léa \n  D.  ')

    expect(response.status).toBe(200)
    expect(response.body.displayName).toBe('Léa D.')
  })

  it.each([
    { what: 'null', displayName: null },
    { what: 'a blank string', displayName: '   ' },
  ])('takes the name off the wall when sent $what', async ({ displayName }) => {
    const subject = buildSubject()

    const response = await rename(subject, displayName)

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ guestId: GUEST, displayName: null })
    expect(await nameOf(subject, WEDDING, GUEST)).toBeNull()
  })

  it('refuses to rename another guest of the same event, and leaves their name alone', async () => {
    // The name is projected in front of a room: editing somebody else's is a way to put
    // words under their photograph.
    const subject = buildSubject()

    const response = await rename(subject, 'Piraté', OTHER_GUEST)

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('auth.forbidden')
    expect(await nameOf(subject, WEDDING, OTHER_GUEST)).toBe('Sacha')
  })

  it('answers a guest id that does not exist exactly as one that does, so ids cannot be probed', async () => {
    const subject = buildSubject()
    const nobody = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'

    const unknown = await rename(subject, 'Piraté', nobody)
    const known = await rename(subject, 'Piraté', OTHER_GUEST)

    expect(unknown.status).toBe(403)
    expect(unknown.body).toEqual(known.body)
  })

  it('renames the guest of the event in the path, never the same id at another event', async () => {
    // Guest ids are only unique within an event, so the use case reads `(eventId, guestId)`.
    // The gala's guest happens to carry the wedding guest's id.
    const subject = buildSubject()
    subject.harness.guests.seed(aGuest({ id: GUEST, eventId: GALA, displayName: 'Léa du gala' }))

    const response = await request(subject.app)
      .patch(`/api/events/gala/guests/${GUEST}`)
      .set('Cookie', cookie(subject.galaToken))
      .send({ displayName: 'Renommée' })

    expect(response.status).toBe(200)
    expect(await nameOf(subject, GALA, GUEST)).toBe('Renommée')
    expect(await nameOf(subject, WEDDING, GUEST)).toBe('Léa')
  })

  it('refuses the wedding path to a token that names the gala, and renames nothing', async () => {
    const subject = buildSubject()

    const response = await request(subject.app)
      .patch(`${BASE}/guests/${GUEST}`)
      .set('Cookie', cookie(subject.galaToken))
      .send({ displayName: 'Piraté' })

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('event.notFound')
    expect(await nameOf(subject, WEDDING, GUEST)).toBe('Léa')
  })

  it('refuses a name past the domain limit with the domain code, which the boundary bound lets through', async () => {
    // 41 characters is inside the boundary's 120 and outside `DisplayName`'s 40: the rule
    // is the domain's, the boundary only bounds the size of what is parsed.
    const subject = buildSubject()

    const response = await rename(subject, 'x'.repeat(41))

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('displayName.tooLong')
    expect(await nameOf(subject, WEDDING, GUEST)).toBe('Léa')
  })

  it.each(['closed', 'archived'] as const)(
    'refuses a rename once the event is %s, with the 409 an upload gets, and keeps the name',
    async (status) => {
      // The name is printed on the wall of a closed event, unmoderated: the credit under photographs the
      // host approved must not move after the host closed it. The rule is the upload's own
      // (`acceptsUploads()`), so a guest is told what an upload would be told.
      const subject = buildSubject()
      subject.harness.events.seed(
        anEvent({ id: 'ended-id', slug: 'termine', joinCode: 'C10SED', status }),
      )
      subject.harness.guests.seed(aGuest({ id: GUEST, eventId: 'ended-id', displayName: 'Léa' }))

      const response = await request(subject.app)
        .patch(`/api/events/termine/guests/${GUEST}`)
        .set('Cookie', cookie(subject.harness.issueGuestToken('ended-id', GUEST)))
        .send({ displayName: 'Léa D.' })

      expect(response.status).toBe(409)
      expect(response.body.error.code).toBe('event.notAcceptingUploads')
      expect(response.body.error.details).toEqual({ status })
      expect(await nameOf(subject, 'ended-id', GUEST)).toBe('Léa')
    },
  )

  it('refuses a guest the host has revoked, who may no longer sign anything', async () => {
    const subject = buildSubject({ revoked: true })

    const response = await rename(subject, 'Encore moi')

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('guest.revoked')
    expect(await nameOf(subject, WEDDING, GUEST)).toBe('Léa')
  })
})

// ------------------------------------------------- authorization, per route --

/**
 * Every route, in one table.
 *
 * A route with no authorization decision is the defect these cases exist to catch, and
 * the only way to be sure none was forgotten is to walk the whole surface.
 */
const ROUTES = [
  {
    name: 'POST /photos',
    sharedWithHost: false,
    send: (client: Client, token: string) =>
      client
        .post(`${BASE}/photos`)
        .set('Cookie', cookie(token))
        .attach('photos', Buffer.from('one'), 'one.jpg'),
  },
  {
    name: 'GET /photos/mine',
    sharedWithHost: false,
    send: (client: Client, token: string) =>
      client.get(`${BASE}/photos/mine`).set('Cookie', cookie(token)),
  },
  {
    // The one path the host surface also owns: a session-only caller is answered by
    // `moderationRoutes`, not refused here.
    name: 'DELETE /photos/:photoId',
    sharedWithHost: true,
    send: (client: Client, token: string) =>
      client.delete(`${BASE}/photos/${PENDING}`).set('Cookie', cookie(token)),
  },
  {
    name: 'PATCH /photos/:photoId/caption',
    sharedWithHost: false,
    send: (client: Client, token: string) =>
      client
        .patch(`${BASE}/photos/${PENDING}/caption`)
        .set('Cookie', cookie(token))
        .send({ caption: 'x' }),
  },
  {
    name: 'POST /photos/:photoId/reactions',
    sharedWithHost: false,
    send: (client: Client, token: string) =>
      client
        .post(`${BASE}/photos/${PUBLISHED}/reactions`)
        .set('Cookie', cookie(token))
        .send({ kind: 'love' }),
  },
  {
    name: 'DELETE /photos/:photoId/reactions/:kind',
    sharedWithHost: false,
    send: (client: Client, token: string) =>
      client.delete(`${BASE}/photos/${PUBLISHED}/reactions/love`).set('Cookie', cookie(token)),
  },
  {
    name: 'GET /photos/:photoId/reactions',
    sharedWithHost: false,
    send: (client: Client, token: string) =>
      client.get(`${BASE}/photos/${PUBLISHED}/reactions`).set('Cookie', cookie(token)),
  },
  {
    name: 'PATCH /guests/:guestId',
    sharedWithHost: false,
    send: (client: Client, token: string) =>
      client
        .patch(`${BASE}/guests/${GUEST}`)
        .set('Cookie', cookie(token))
        .send({ displayName: 'Léa' }),
  },
  {
    name: 'DELETE /guests/me',
    sharedWithHost: false,
    // The one route that accepts a revoked guest: it is tested on its own above.
    acceptsRevoked: true,
    send: (client: Client, token: string) =>
      client.delete(`${BASE}/guests/me`).set('Cookie', cookie(token)),
  },
]

/** The routes this router owns outright, where a session grants nothing at all. */
const GUEST_ONLY_ROUTES = ROUTES.filter((route) => !route.sharedWithHost)

describe('the guest surface requires a guest token on every route', () => {
  it.each(ROUTES)('$name answers 401 without one', async ({ send }) => {
    const subject = buildSubject()

    const response = await send(request(subject.app), NO_TOKEN)

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('auth.required')
  })

  it.each(ROUTES)('$name answers 404 for a token naming another event', async ({ send }) => {
    const subject = buildSubject()

    const response = await send(request(subject.app), subject.galaToken)

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('event.notFound')
  })

  it.each(ROUTES.filter((route) => !('acceptsRevoked' in route)))(
    '$name answers 403 once the host has revoked the guest',
    async ({ send }) => {
      const subject = buildSubject({ revoked: true })

      const response = await send(request(subject.app), subject.token)

      expect(response.status).toBe(403)
      expect(response.body.error.code).toBe('guest.revoked')
    },
  )

  /**
   * A moderator's session is not a guest token.
   *
   * There is no ambient "logged in means allowed" here: the credential that grants the
   * guest surface is the event-scoped device token and nothing else, so a signed-in
   * moderator of this very event still gets 401 on the routes this router owns.
   */
  it.each(GUEST_ONLY_ROUTES)('$name answers 401 for a moderator session', async ({ send }) => {
    const subject = buildSubject()
    const agent = request.agent(subject.app)
    await agent.post('/sign-in/moderator').expect(204)

    const response = await send(agent, NO_TOKEN)

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('auth.required')
  })
})

/**
 * The shared `DELETE`, which two principals own in docs/API.md.
 *
 * `server.ts` mounts this router before `moderationRoutes`, so a session-only request
 * would be swallowed by `requireGuest`'s 401 and section 6's "delete any photo" would be
 * a dead endpoint. The guest route declines instead, and the handler standing in for
 * `moderationRoutes` — behind the real `requireCapability` — is what answers.
 */
describe('DELETE /api/events/:eventSlug/photos/:photoId is shared with the host surface', () => {
  it('defers to the moderator handler when no guest token is presented', async () => {
    const subject = buildSubject()
    const agent = request.agent(subject.app)
    await agent.post('/sign-in/moderator').expect(204)

    const response = await agent.delete(`${BASE}/photos/${ANOTHER_GUESTS}`)

    expect(response.status).toBe(204)
    expect(subject.hostHandlerReached).toEqual([`/api/events/mariage/photos/${ANOTHER_GUESTS}`])
  })

  it('keeps the guest handler when a guest token is presented', async () => {
    // The deferral keys on membership and then the cookie, so a guest at an event they do not moderate is
    // still answered here — and by their own rules, not a moderator's.
    const subject = buildSubject()

    const response = await request(subject.app)
      .delete(`${BASE}/photos/${ANOTHER_GUESTS}`)
      .set('Cookie', cookie(subject.token))

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('photo.deleteForbidden')
    expect(subject.hostHandlerReached).toEqual([])
  })

  it('answers a moderator as a moderator even when the browser holds a guest cookie of this event (HTTP-M-02)', async () => {
    // A host who scanned their own QR code in the browser they moderate from is a guest of the
    // event for thirty-six hours. Dispatched on the cookie alone, their delete of somebody
    // else's photograph was refused as a guest's would be: `403 photo.deleteForbidden`.
    const subject = buildSubject()
    const agent = request.agent(subject.app)
    await agent.post('/sign-in/moderator').expect(204)

    const response = await agent
      .delete(`${BASE}/photos/${ANOTHER_GUESTS}`)
      .set('Cookie', cookie(subject.token))

    expect(response.status).toBe(204)
    expect(subject.hostHandlerReached).toEqual([`/api/events/mariage/photos/${ANOTHER_GUESTS}`])
  })

  it('answers a moderator as a moderator even with the guest cookie of another event', async () => {
    // `403 guest.wrongEvent` before (and `404` since HTTP-M-03): the cookie was weighed against an event the caller was
    // not asking about, and the role they hold in this one was never read.
    const subject = buildSubject()
    const agent = request.agent(subject.app)
    await agent.post('/sign-in/moderator').expect(204)

    const response = await agent
      .delete(`${BASE}/photos/${ANOTHER_GUESTS}`)
      .set('Cookie', cookie(subject.galaToken))

    expect(response.status).toBe(204)
    expect(subject.hostHandlerReached).toHaveLength(1)
  })

  it('keeps a signed-in account with no role here on the guest handler when it holds a guest cookie', async () => {
    // The direction the dispatch was written for, and still true: a guest at somebody else's
    // event, who happens to have an account, must not be sent into `requireCapability` and told 404.
    const subject = buildSubject()
    const agent = request.agent(subject.app)
    await agent.post('/sign-in/outsider').expect(204)

    const response = await agent
      .delete(`${BASE}/photos/${ANOTHER_GUESTS}`)
      .set('Cookie', cookie(subject.token))

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('photo.deleteForbidden')
    expect(subject.hostHandlerReached).toEqual([])
  })

  it('hands a signed-in account with no role and no guest cookie to the host handler, which refuses it', async () => {
    const subject = buildSubject()
    const agent = request.agent(subject.app)
    await agent.post('/sign-in/outsider').expect(204)

    const response = await agent.delete(`${BASE}/photos/${ANOTHER_GUESTS}`)

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('event.notFound')
    expect(subject.hostHandlerReached).toEqual([])
  })

  it('refuses a caller with neither credential, without reaching either handler', async () => {
    const subject = buildSubject()

    const response = await request(subject.app).delete(`${BASE}/photos/${PENDING}`)

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('auth.required')
    expect(subject.hostHandlerReached).toEqual([])
    expect(await subject.photos.findById(asEventId(WEDDING), asPhotoId(PENDING))).not.toBeNull()
  })
})

/**
 * A photo in another event answers **404**, never 403.
 *
 * A 403 would confirm the photo exists and turn every one of these into an enumeration
 * oracle over other people's evenings. The token here is valid for the wedding; the id
 * belongs to the gala.
 */
const CROSS_EVENT_ROUTES = [
  {
    name: 'DELETE /photos/:photoId',
    code: 'photo.notFound',
    send: (client: Client, token: string) =>
      client.delete(`${BASE}/photos/${GALA_PHOTO}`).set('Cookie', cookie(token)),
  },
  {
    name: 'PATCH /photos/:photoId/caption',
    code: 'photo.notFound',
    send: (client: Client, token: string) =>
      client
        .patch(`${BASE}/photos/${GALA_PHOTO}/caption`)
        .set('Cookie', cookie(token))
        .send({ caption: 'x' }),
  },
  {
    name: 'POST /photos/:photoId/reactions',
    code: 'photo.notFound',
    send: (client: Client, token: string) =>
      client
        .post(`${BASE}/photos/${GALA_PHOTO}/reactions`)
        .set('Cookie', cookie(token))
        .send({ kind: 'love' }),
  },
  {
    name: 'GET /photos/:photoId/reactions',
    code: 'photo.notFound',
    send: (client: Client, token: string) =>
      client.get(`${BASE}/photos/${GALA_PHOTO}/reactions`).set('Cookie', cookie(token)),
  },
  {
    name: 'DELETE /photos/:photoId/reactions/:kind',
    code: 'reaction.notFound',
    send: (client: Client, token: string) =>
      client.delete(`${BASE}/photos/${GALA_PHOTO}/reactions/love`).set('Cookie', cookie(token)),
  },
]

/**
 * A guest token that does not name the event of the path is answered as that event **not being there**
 * (HTTP-M-03). `403 guest.wrongEvent` told a guest of any event which slugs exist, drafts and archived
 * events included, where the public wall answers 404 for all three: an enumeration oracle over other
 * people's evenings, on a guessable slug (`camille-et-sacha`). The reason is in the log.
 */
describe('a token for another event cannot tell which events exist (HTTP-M-03)', () => {
  const answerFor = async (subject: Subject, slug: string) => {
    const response = await request(subject.app)
      .get(`/api/events/${slug}/photos/mine`)
      .set('Cookie', cookie(subject.token))
    return { status: response.status, body: response.body as unknown }
  }

  it('answers a live event, a draft, an archived one and an absent slug identically', async () => {
    const subject = buildSubject()
    subject.harness.events.seed(
      anEvent({ id: 'draft-id', slug: 'brouillon', joinCode: 'D3M41N', status: 'draft' }),
      anEvent({ id: 'archive-id', slug: 'archive', joinCode: 'ARCH1V', status: 'archived' }),
    )

    const answers = {
      live: await answerFor(subject, 'gala'),
      draft: await answerFor(subject, 'brouillon'),
      archived: await answerFor(subject, 'archive'),
      absent: await answerFor(subject, 'inconnu'),
    }

    expect(answers.absent.status).toBe(404)
    expect(answers.live).toEqual(answers.absent)
    expect(answers.draft).toEqual(answers.absent)
    expect(answers.archived).toEqual(answers.absent)
    expect(answers.absent.body).toMatchObject({ error: { code: 'event.notFound' } })
  })
})

describe('a resource from another event does not exist', () => {
  it.each(CROSS_EVENT_ROUTES)('$name answers 404 $code', async ({ send, code }) => {
    const subject = buildSubject()

    const response = await send(request(subject.app), subject.token)

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe(code)
  })
})

/** Shape failures, refused at the boundary before a use case ever runs. */
const INVALID_REQUESTS = [
  {
    name: 'a photo id that is not a uuid',
    send: (client: Client, token: string) =>
      client.delete(`${BASE}/photos/not-a-uuid`).set('Cookie', cookie(token)),
  },
  {
    name: 'a caption body with no caption key',
    send: (client: Client, token: string) =>
      client.patch(`${BASE}/photos/${PENDING}/caption`).set('Cookie', cookie(token)).send({}),
  },
  {
    name: 'a caption that is not a string',
    send: (client: Client, token: string) =>
      client
        .patch(`${BASE}/photos/${PENDING}/caption`)
        .set('Cookie', cookie(token))
        .send({ caption: 42 }),
  },
  {
    name: 'a caption body carrying an undefined key',
    send: (client: Client, token: string) =>
      client
        .patch(`${BASE}/photos/${PENDING}/caption`)
        .set('Cookie', cookie(token))
        .send({ caption: 'x', pinned: true }),
  },
  {
    name: 'a reaction kind outside the closed set',
    send: (client: Client, token: string) =>
      client
        .post(`${BASE}/photos/${PUBLISHED}/reactions`)
        .set('Cookie', cookie(token))
        .send({ kind: 'shrug' }),
  },
  {
    name: 'a guest id that is not a uuid',
    send: (client: Client, token: string) =>
      client
        .patch(`${BASE}/guests/not-a-uuid`)
        .set('Cookie', cookie(token))
        .send({ displayName: 'Léa' }),
  },
  {
    name: 'a rename body with no displayName key',
    send: (client: Client, token: string) =>
      client.patch(`${BASE}/guests/${GUEST}`).set('Cookie', cookie(token)).send({}),
  },
  {
    name: 'a display name that is not a string',
    send: (client: Client, token: string) =>
      client
        .patch(`${BASE}/guests/${GUEST}`)
        .set('Cookie', cookie(token))
        .send({ displayName: 42 }),
  },
  {
    name: 'a display name past the boundary bound of 120 characters',
    send: (client: Client, token: string) =>
      client
        .patch(`${BASE}/guests/${GUEST}`)
        .set('Cookie', cookie(token))
        .send({ displayName: 'x'.repeat(121) }),
  },
  {
    name: 'a rename body carrying a key that is not the name',
    send: (client: Client, token: string) =>
      client
        .patch(`${BASE}/guests/${GUEST}`)
        .set('Cookie', cookie(token))
        .send({ displayName: 'Léa', revokedAt: null }),
  },
  {
    name: 'a reaction kind outside the closed set in the path',
    send: (client: Client, token: string) =>
      client.delete(`${BASE}/photos/${PUBLISHED}/reactions/shrug`).set('Cookie', cookie(token)),
  },
]

describe('the boundary refuses a malformed request', () => {
  it.each(INVALID_REQUESTS)('answers 400 for $name', async ({ send }) => {
    const subject = buildSubject()

    const response = await send(request(subject.app), subject.token)

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('request.invalid')
  })
})

// ----------------------------------------- missions: the tag and the checklist --

describe('the mission tag on an upload', () => {
  const A_MISSION = '99999999-9999-4999-8999-999999999999'

  it('hands the use case the prompt the guest tapped', async () => {
    const subject = buildSubject()
    subject.upload.succeedsWith(stored(0, PENDING))

    await request(subject.app)
      .post(`${BASE}/photos`)
      .set('Cookie', cookie(subject.token))
      .field('missionId', A_MISSION)
      .attach('photos', Buffer.from('first-bytes'), 'first.jpg')
      .expect(201)

    expect(subject.upload.calls[0]?.missionId).toBe(A_MISSION)
  })

  it('omits it entirely when the guest chose no prompt', async () => {
    // `exactOptionalPropertyTypes`: an absent key and an explicit `undefined` are
    // different things to say, and the use case branches on the first.
    const subject = buildSubject()
    subject.upload.succeedsWith(stored(0, PENDING))

    await request(subject.app)
      .post(`${BASE}/photos`)
      .set('Cookie', cookie(subject.token))
      .attach('photos', Buffer.from('first-bytes'), 'first.jpg')
      .expect(201)

    expect(subject.upload.calls[0] && 'missionId' in subject.upload.calls[0]).toBe(false)
  })

  it('answers 400 for a mission id that is not a uuid, before it reaches a query', async () => {
    const subject = buildSubject()

    const response = await request(subject.app)
      .post(`${BASE}/photos`)
      .set('Cookie', cookie(subject.token))
      .field('missionId', 'pas-un-uuid')
      .attach('photos', Buffer.from('first-bytes'), 'first.jpg')

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('request.invalid')
    expect(subject.upload.calls).toEqual([])
  })
})

describe('GET /api/events/:eventSlug/missions/mine', () => {
  it('answers this guest checklist, with what they have left to do', async () => {
    const subject = buildSubject()
    subject.missions.seed(aMission({ id: 'm1', eventId: WEDDING, prompt: 'un selfie' }))

    const response = await request(subject.app)
      .get(`${BASE}/missions/mine`)
      .set('Cookie', cookie(subject.token))

    expect(response.status).toBe(200)
    expect(response.body.items).toEqual([
      { id: 'm1', prompt: 'un selfie', scope: 'guest', done: false },
    ])
  })

  it('carries the server clock and no challenge when none was launched', async () => {
    const subject = buildSubject()
    subject.missions.seed(aMission({ id: 'm1', eventId: WEDDING }))

    const response = await request(subject.app)
      .get(`${BASE}/missions/mine`)
      .set('Cookie', cookie(subject.token))

    expect(response.body.challenge).toBeNull()
    expect(response.body.serverNowMs).toBe(subject.harness.clock.now().getTime())
  })

  it('carries the running challenge with the mission to preselect, and no count of answers', async () => {
    const subject = buildSubject()
    subject.missions.seed(aMission({ id: 'm1', eventId: WEDDING, prompt: 'un selfie' }))
    const prompt = MissionPrompt.create('un selfie avec votre voisin')
    if (!prompt.ok) throw new Error('fixture')
    const now = subject.harness.clock.now()
    const started = Challenge.start(
      {
        eventId: asEventId(WEDDING),
        missionId: asMissionId('m1'),
        prompt: prompt.value,
        durationSeconds: 120,
        createdBy: asUserId('user-host'),
      },
      asChallengeId('c1'),
      now,
    )
    if (!started.ok) throw new Error('fixture')
    await subject.challenges.tryStart(started.value, now)

    const response = await request(subject.app)
      .get(`${BASE}/missions/mine`)
      .set('Cookie', cookie(subject.token))

    expect(response.body.challenge).toEqual({
      id: 'c1',
      missionId: 'm1',
      prompt: 'un selfie avec votre voisin',
      endsAt: new Date(now.getTime() + 120_000).toISOString(),
      state: 'running',
    })
  })

  it('carries no count of what anybody else has done', async () => {
    // Roadmap §7 rules out social features between guests, and the cheapest way to build
    // a scoreboard by accident is to ship the numbers and let a screen find a use.
    const subject = buildSubject()
    subject.missions.seed(aMission({ id: 'm1', eventId: WEDDING }))

    const response = await request(subject.app)
      .get(`${BASE}/missions/mine`)
      .set('Cookie', cookie(subject.token))

    expect(Object.keys(response.body.items[0])).toEqual(['id', 'prompt', 'scope', 'done'])
  })

  it('answers an empty list for an event whose host set no prompts', async () => {
    const subject = buildSubject()

    const response = await request(subject.app)
      .get(`${BASE}/missions/mine`)
      .set('Cookie', cookie(subject.token))

    expect(response.status).toBe(200)
    expect(response.body.items).toEqual([])
  })

  it('is never cached, because it is the view a guest reloads to find out', async () => {
    const subject = buildSubject()

    const response = await request(subject.app)
      .get(`${BASE}/missions/mine`)
      .set('Cookie', cookie(subject.token))

    expect(response.headers['cache-control']).toBe('no-store')
  })

  it('answers 401 with no device token at all', async () => {
    const subject = buildSubject()

    expect((await request(subject.app).get(`${BASE}/missions/mine`)).status).toBe(401)
  })

  it('refuses a token issued for another event, so no checklist crosses an evening', async () => {
    // The cross-event attack: a guest at the gala pointing their own cookie here.
    const subject = buildSubject()
    subject.missions.seed(aMission({ id: 'm1', eventId: WEDDING }))

    const response = await request(subject.app)
      .get(`${BASE}/missions/mine`)
      .set('Cookie', cookie(subject.galaToken))

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('event.notFound')
  })
})
