import { FakeStreamHasher } from '../../../application/testing/fakeStreamHasher'
import type { StreamLimiter } from '../middleware/rateLimit'
import request from '../testing/request'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { HeldExport } from '../testing/heldExport'
import { mediaRoutes } from './mediaRoutes'
import { hostExportLimiter as buildHostExportLimiter } from '../middleware/rateLimit'
import { buildHarness, signInAs, type Harness } from '../testing/middlewareHarness'
import { GUEST_COOKIE } from '../middleware/authz'
import type { ArchiveWriter } from '../../../application/ports/archiveWriter'
import { MEDIA_VARIANTS } from '../../../domain/photos/mediaVariant'
import { makeExportAlbum, type ExportAlbum } from '../../../application/usecases/photos/exportAlbum'
import { makeGetEventLogoMedia } from '../../../application/usecases/brand/getEventLogoMedia'
import { makeGetVenuePhotoMedia } from '../../../application/usecases/venue/getVenuePhotoMedia'
import { makeGetPhotoMedia } from '../../../application/usecases/photos/getPhotoMedia'
import { makeIdentifyMediaViewer } from '../../../application/usecases/photos/identifyMediaViewer'
import { FakeGuestbookRepository } from '../../../application/testing/fakeGuestbookRepository'
import { FakeGuestRepository } from '../../../application/testing/fakeGuestRepository'
import { FakePhotoRepository } from '../../../application/testing/fakePhotoRepository'
import {
  AT,
  aClip,
  aGuest,
  anEvent,
  aPhoto,
  type PhotoInput,
} from '../../../application/testing/builders'
import { Event } from '../../../domain/events/event'
import type { Photo } from '../../../domain/photos/photo'
import { DomainError } from '../../../domain/shared/errors'
import { asEventId, asUserId } from '../../../domain/shared/ids'
import { err } from '../../../domain/shared/result'
import { InMemoryMediaStore } from '../../../application/testing/inMemoryMediaStore'
import {
  FakeArchiveWriter,
  ZIP_LOCAL_FILE_HEADER,
} from '../../../application/testing/fakeArchiveWriter'

/**
 * Ring 4: the wire contract of the two routes that serve bytes.
 *
 * The doubles live here rather than in the shared harness because five sibling route
 * modules are being written against that harness at the same time, and because the
 * question these tests answer — which caller receives which bytes — needs a media store
 * and an archive writer that genuinely behave. A stub told what to return would let a
 * cross-event read pass while the product leaked.
 */

const WEDDING = 'wedding-id'
const GALA = 'gala-id'
const HOST = 'host-id'
/** A real session that has no membership of the wedding. Must learn nothing. */
const OUTSIDER = 'outsider-id'
const GUEST = 'guest-1'
const OTHER_GUEST = 'guest-2'

/** Photo ids are UUIDs in the contract, so the fixtures are UUIDs. */
const PUBLISHED = '3f2b1c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d'
const MY_PENDING = '9a8b7c6d-5e4f-4321-9876-543210fedcba'
const THEIR_PENDING = '11111111-2222-4333-8444-555555555555'
const IN_THE_GALA = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'

/** A JPEG's start-of-image marker, so the fixture is at least plausibly an image. */
const JPEG = Uint8Array.of(0xff, 0xd8, 0xff)

/** The ZIP local file header signature, asserted rather than trusted. */
const LOCAL_FILE_HEADER = Buffer.from(ZIP_LOCAL_FILE_HEADER)

/** The policy the route promises for a content-addressed variant, 200 and 304 alike. */
const IMMUTABLE_CACHE = 'private, max-age=31536000, immutable'

interface World extends Harness {
  readonly photos: FakePhotoRepository
  readonly media: InMemoryMediaStore
}

interface WorldOptions {
  readonly archive?: ArchiveWriter
  /**
   * Replaces the real use case. Only for the refusal `exportAlbum` cannot be driven to
   * from outside: `requireCapability` has already resolved the event by the time the handler
   * runs, so the real one has nothing left to refuse.
   */
  readonly exportAlbum?: ExportAlbum
  /** Replaces the route's own concurrency bound, to reach the box total with fewer accounts. */
  readonly hostExportLimiter?: StreamLimiter
}

const buildWorld = async ({
  archive = new FakeArchiveWriter({ emits: 'content' }),
  exportAlbum,
  hostExportLimiter,
}: WorldOptions = {}): Promise<World> => {
  const photos = new FakePhotoRepository()
  const media = new InMemoryMediaStore().forbidEnumeration('the media routes')

  const harness = buildHarness({
    routes: (app, deps, base) => {
      app.post('/sign-in/host', signInAs({ userId: HOST, email: 'hote@example.test' }))
      app.post('/sign-in/outsider', signInAs({ userId: OUTSIDER, email: 'autre@example.test' }))
      app.use(
        mediaRoutes({
          deps,
          hostExportLimiter: hostExportLimiter ?? buildHostExportLimiter(),
          usecases: {
            getPhotoMedia: makeGetPhotoMedia({
              photos,
              media,
              events: base.events,
              clock: deps.clock,
            }),
            getVenuePhotoMedia: makeGetVenuePhotoMedia({ media }),
            getEventLogoMedia: makeGetEventLogoMedia({ media }),
            identifyMediaViewer: makeIdentifyMediaViewer({
              guests: base.guests,
              tokens: base.guestTokens,
              memberships: deps.memberships,
              clock: deps.clock,
            }),
            exportAlbum:
              exportAlbum ??
              makeExportAlbum({
                events: deps.events,
                photos,
                guestbook: new FakeGuestbookRepository(),
                guests: new FakeGuestRepository(),
                media,
                archive,
                clients: base.clients,
                streamHasher: new FakeStreamHasher(),
                clock: deps.clock,
                logger: deps.logger,
              }),
          },
        }),
      )
    },
  })

  const world: World = { ...harness, photos, media }

  world.events.seed(
    anEvent({ id: WEDDING, slug: 'mariage', ownerId: HOST, joinCode: 'H7K2QM' }),
    anEvent({ id: GALA, slug: 'gala', name: 'Gala', ownerId: OUTSIDER, joinCode: 'B4N9PT' }),
  )
  world.memberships.seed(
    { eventId: asEventId(WEDDING), userId: asUserId(HOST), role: 'moderator', grantedAt: AT },
    { eventId: asEventId(GALA), userId: asUserId(OUTSIDER), role: 'owner', grantedAt: AT },
  )
  world.guests.seed(
    aGuest({ id: GUEST, eventId: WEDDING }),
    aGuest({ id: OTHER_GUEST, eventId: WEDDING, displayName: 'Sacha' }),
  )

  await seedPhoto(world, { id: PUBLISHED, eventId: WEDDING, status: 'published' })
  await seedPhoto(world, {
    id: MY_PENDING,
    eventId: WEDDING,
    author: { kind: 'guest', id: GUEST },
  })
  await seedPhoto(world, {
    id: THEIR_PENDING,
    eventId: WEDDING,
    author: { kind: 'guest', id: OTHER_GUEST },
  })
  await seedPhoto(world, { id: IN_THE_GALA, eventId: GALA, status: 'published' })

  return world
}

/** A photo with all three files present, which is what ingest guarantees. */
const seedPhoto = async (world: World, input: PhotoInput): Promise<void> => {
  const photo = aPhoto(input)
  world.photos.seed(photo)
  for (const variant of MEDIA_VARIANTS) {
    await world.media.put(photo.eventId, photo.contentHash, variant, JPEG)
  }
}

const mediaPath = (photoId: string, variant: string, slug = 'mariage'): string =>
  `/events/${slug}/photos/${photoId}/${variant}`

/**
 * Superagent hands back a Buffer only when told the body is opaque bytes — and then it
 * no longer parses a JSON error body, so a refusal has to be read through {@link getJson}.
 */
const getBytes = (world: World, path: string) => request(world.app).get(path).responseType('blob')

const getJson = (world: World, path: string) => request(world.app).get(path)

const asGuestOf = (world: World, eventId: string, guestId: string) =>
  `${GUEST_COOKIE}=${world.issueGuestToken(eventId, guestId)}`

const signedIn = async (world: World, who: 'host' | 'outsider') => {
  const agent = request.agent(world.app)
  await agent.post(`/sign-in/${who}`).expect(204)
  return agent
}

describe('GET /events/:eventSlug/photos/:photoId/:variant', () => {
  let world: World

  beforeEach(async () => {
    world = await buildWorld()
  })

  it.each(['thumb', 'display'])(
    'serves %s of a published photo to the public, so the projector needs no credential',
    async (variant) => {
      const response = await getBytes(world, mediaPath(PUBLISHED, variant))

      expect(response.status).toBe(200)
      expect(response.headers['content-type']).toBe('image/jpeg')
      expect(response.headers['content-length']).toBe('3')
      expect([...response.body]).toEqual([...JPEG])
    },
  )

  it('answers 404 for the original, which the public may never read', async () => {
    // 404 rather than 403: a 403 would confirm the photo exists.
    const response = await getJson(world, mediaPath(PUBLISHED, 'original'))

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('photo.notFound')
  })

  it('answers 404 for a pending photo, which nobody has approved yet', async () => {
    const response = await getJson(world, mediaPath(MY_PENDING, 'display'))

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('photo.notFound')
  })

  it('serves a guest their own pending photo, so they see it waiting for moderation', async () => {
    const response = await getBytes(world, mediaPath(MY_PENDING, 'display')).set(
      'Cookie',
      asGuestOf(world, WEDDING, GUEST),
    )

    expect(response.status).toBe(200)
    expect([...response.body]).toEqual([...JPEG])
  })

  it('answers 404 for another guest’s pending photo', async () => {
    const response = await getJson(world, mediaPath(THEIR_PENDING, 'display')).set(
      'Cookie',
      asGuestOf(world, WEDDING, GUEST),
    )

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('photo.notFound')
  })

  it.each([...MEDIA_VARIANTS])('serves %s of a pending photo to a moderator', async (variant) => {
    const agent = await signedIn(world, 'host')

    const response = await agent.get(mediaPath(MY_PENDING, variant)).responseType('blob')

    expect(response.status).toBe(200)
    expect([...response.body]).toEqual([...JPEG])
    // docs/API.md: `original` is never cached publicly. `private` is what makes that true
    // of the one variant only a moderator may read.
    expect(response.headers['cache-control']).toBe(IMMUTABLE_CACHE)
  })

  it('answers 404 for a photo belonging to another event, never 403', async () => {
    // The one case that catches a real incident: a moderator of the wedding asking for
    // a photo of the gala. A 403 would tell them the id is real.
    const agent = await signedIn(world, 'host')

    const response = await agent.get(mediaPath(IN_THE_GALA, 'display'))

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('photo.notFound')
  })

  it('tells a session with no membership of the event exactly what the public is told', async () => {
    const agent = await signedIn(world, 'outsider')

    const response = await agent.get(mediaPath(PUBLISHED, 'original'))

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('photo.notFound')
  })

  it('sets an immutable one-year cache policy and a strong ETag', async () => {
    const response = await getBytes(world, mediaPath(PUBLISHED, 'display'))

    expect(response.headers['cache-control']).toBe(IMMUTABLE_CACHE)
    expect(response.headers['etag']).toMatch(/^"[0-9a-f]{64}-display"$/)
  })

  it('renders inline and forbids content sniffing', async () => {
    const response = await getBytes(world, mediaPath(PUBLISHED, 'display'))

    expect(response.headers['content-disposition']).toBe('inline')
    expect(response.headers['x-content-type-options']).toBe('nosniff')
  })

  it('answers 304 with no body when If-None-Match matches', async () => {
    // A projector re-requesting the same slide across an eight-hour run must not
    // re-download several megabytes each time.
    const first = await getBytes(world, mediaPath(PUBLISHED, 'display'))
    const etag = first.headers['etag'] ?? ''
    expect(etag).toMatch(/^"[0-9a-f]{64}-display"$/)

    const second = await getBytes(world, mediaPath(PUBLISHED, 'display')).set('If-None-Match', etag)

    expect(second.status).toBe(304)
    // The validator and the caching policy survive the freshness check, or the projector
    // revalidates every slide for the rest of the night.
    expect(second.headers['etag']).toBe(etag)
    expect(second.headers['cache-control']).toBe(IMMUTABLE_CACHE)
    // No bytes, no declared length, and nothing describing a body that is not there: a
    // 304 carrying a Content-Length is a response some proxies wait on.
    expect(second.body).toHaveLength(0)
    expect(second.headers['content-length']).toBeUndefined()
    expect(second.headers['content-type']).toBeUndefined()
  })

  it.each([
    ['a photo id that is not a UUID', mediaPath('not-a-uuid', 'display')],
    ['a variant outside the contract', mediaPath(PUBLISHED, 'webp')],
  ])('answers 400 for %s', async (_label, path) => {
    const response = await getJson(world, path)

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('request.invalid')
  })

  it('answers 404 for a slug the domain would refuse, not 400', async () => {
    // A malformed slug is answered exactly like a slug that does not exist, so a
    // badly-formed path is not a cheaper probe for which events are on the box.
    const response = await getJson(world, mediaPath(PUBLISHED, 'display', 'Mariage'))

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('event.notFound')
  })

  it.each([
    ['an empty cookie', () => ''],
    ['a forged token', () => 'not-a-signed-token'],
    ['a token minted for another event', (subject: World) => subject.issueGuestToken(GALA, GUEST)],
    [
      'a token naming a guest row that is gone',
      (subject: World) => subject.issueGuestToken(WEDDING, 'purged-guest'),
    ],
  ])('leaves a caller carrying %s public', async (_label, token) => {
    const response = await getJson(world, mediaPath(MY_PENDING, 'display')).set(
      'Cookie',
      `${GUEST_COOKIE}=${token(world)}`,
    )

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('photo.notFound')
  })

  it('treats a revoked guest as public, so even their own pending photo is 404', async () => {
    // What makes a signed, stateless token revocable: the row is read on every request.
    world.guests.seed(aGuest({ id: GUEST, eventId: WEDDING, revokedAt: AT }))

    const response = await getJson(world, mediaPath(MY_PENDING, 'display')).set(
      'Cookie',
      asGuestOf(world, WEDDING, GUEST),
    )

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('photo.notFound')
  })
})

/**
 * The bytes of a disposable-camera evening (spec 23): before the hour, a published photograph is a
 * `404` for the public and for the other guests exactly as an unknown id is, because **the door is
 * on the bytes and the metadata, not on the identifiers** (which the public signals carry); the
 * photograph's own author and the moderators keep reading it.
 */
describe('GET /events/:eventSlug/photos/:photoId/:variant: the reveal gate (spec 23)', () => {
  const HOUR = 3_600_000
  let world: World

  beforeEach(async () => {
    world = await buildWorld()
    world.events.seed(
      anEvent({
        id: WEDDING,
        slug: 'mariage',
        ownerId: HOST,
        joinCode: 'H7K2QM',
        settings: { reveal: { enabled: true, at: new Date(AT.getTime() + HOUR) } },
      }),
    )
    await seedPhoto(world, {
      id: 'aaaa1111-2222-4333-8444-555566667777',
      eventId: WEDDING,
      status: 'published',
      author: { kind: 'guest', id: GUEST },
    })
  })

  it.each(['thumb', 'display'])(
    'answers 404 for %s of somebody else’s published photograph to the public, as for an unknown id',
    async (variant) => {
      const real = await getJson(world, mediaPath(PUBLISHED, variant))
      const unknown = await getJson(
        world,
        mediaPath('99999999-9999-4999-8999-999999999999', variant),
      )

      expect(real.status).toBe(404)
      expect(real.body).toEqual(unknown.body)
    },
  )

  it('answers 404 to another guest of the same event too', async () => {
    const response = await getJson(world, mediaPath(PUBLISHED, 'thumb')).set(
      'Cookie',
      asGuestOf(world, WEDDING, OTHER_GUEST),
    )

    expect(response.status).toBe(404)
  })

  it('still serves a guest their own published photograph before the hour: it is theirs', async () => {
    const response = await getBytes(
      world,
      mediaPath('aaaa1111-2222-4333-8444-555566667777', 'thumb'),
    ).set('Cookie', asGuestOf(world, WEDDING, GUEST))

    expect(response.status).toBe(200)
  })

  it('still serves a moderator everything before the hour: the console is the relecture', async () => {
    const host = await signedIn(world, 'host')

    const response = await host.get(mediaPath(PUBLISHED, 'display')).responseType('blob')

    expect(response.status).toBe(200)
  })

  it('never reads a photograph of another event through this event’s gate', async () => {
    const response = await getJson(world, mediaPath(IN_THE_GALA, 'thumb', 'mariage'))

    expect(response.status).toBe(404)
  })

  it('serves the published photograph to the public from the instant of the hour', async () => {
    world.clock.advance(HOUR)

    const response = await getBytes(world, mediaPath(PUBLISHED, 'thumb'))

    expect(response.status).toBe(200)
  })
})

describe('GET /events/:eventSlug/album.zip', () => {
  it('streams a ZIP to a moderator of the event', async () => {
    const world = await buildWorld()
    const agent = await signedIn(world, 'host')

    const response = await agent.get('/events/mariage/album.zip').responseType('blob')

    expect(response.status).toBe(200)
    expect(response.headers['content-type']).toBe('application/zip')
    // Named from the resolved event, so the file the host saves is called what the wall
    // and the printed card call this event.
    expect(response.headers['content-disposition']).toBe('attachment; filename="mariage-album.zip"')
    // An album is a snapshot of a queue that keeps moving and is not content-addressed,
    // so unlike a photo there is no name that could make it safe to keep.
    expect(response.headers['cache-control']).toBe('no-store')
    expect(response.headers['x-content-type-options']).toBe('nosniff')
    expect(Buffer.from(response.body).subarray(0, 4)).toEqual(LOCAL_FILE_HEADER)
  })

  it('refuses without committing the response to a download', async () => {
    // Once `Content-Disposition: attachment` is on the wire the client is saving a file,
    // so a refusal has to be decided before any archive header is set — otherwise the
    // host ends up with a JSON error page named `mariage-album.zip`.
    const world = await buildWorld({
      exportAlbum: () => Promise.resolve(err(DomainError.notFound('event.notFound'))),
    })
    const agent = await signedIn(world, 'host')

    const response = await agent.get('/events/mariage/album.zip')

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('event.notFound')
    expect(response.headers['content-type']).toMatch(/^application\/json/)
    expect(response.headers['content-disposition']).toBeUndefined()
  })

  it('answers 401 without a session', async () => {
    const world = await buildWorld()

    const response = await request(world.app).get('/events/mariage/album.zip')

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('auth.required')
  })

  it('answers 401 for a guest, who has no session to moderate with', async () => {
    const world = await buildWorld()

    const response = await request(world.app)
      .get('/events/mariage/album.zip')
      .set('Cookie', asGuestOf(world, WEDDING, GUEST))

    // 401 before the event is looked up, so a guest cannot use this to probe slugs.
    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('auth.required')
  })

  it('answers 404 for a moderator of another event, never 403', async () => {
    const world = await buildWorld()
    const agent = await signedIn(world, 'outsider')

    const response = await agent.get('/events/mariage/album.zip')

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('event.notFound')
  })

  it.each([
    ['an Error', new Error('an entry vanished mid-archive')],
    ['a rejection that is not an Error', 'the media root went read-only'],
  ])('abandons the connection when the archive fails mid-stream with %s', async (_label, cause) => {
    // Headers are long gone by then, so a truncated ZIP under a 200 would look like a
    // complete album — and a host who deletes their photos afterwards has lost them.
    const world = await buildWorld({
      archive: new FakeArchiveWriter({ emits: 'content', failsWith: cause }),
    })
    const agent = await signedIn(world, 'host')

    await expect(agent.get('/events/mariage/album.zip').responseType('blob')).rejects.toThrow()
  })
})

describe('GET /events/:eventSlug/album.zip: how many are open at once (SEC-04)', () => {
  const PATH = '/events/mariage/album.zip'
  type Agent = Awaited<ReturnType<typeof signedIn>>

  /** Starts an export and does not wait for it: what is held is the point. */
  const start = (agent: Agent) => {
    const pending = agent.get(PATH).responseType('blob')
    const settled = pending.then(
      (response) => response.status,
      () => 0,
    )
    return { pending, settled }
  }

  const heldWorld = async (): Promise<{ world: World; held: HeldExport }> => {
    const held = new HeldExport()
    const world = await buildWorld({ exportAlbum: held.use })
    return { world, held }
  }

  it('refuses a concurrent album export past the account’s ceiling', async () => {
    const { world, held } = await heldWorld()
    const agent = await signedIn(world, 'host')
    start(agent)
    start(agent)
    await vi.waitFor(() => expect(held.opened).toBe(2))

    const third = await agent.get(PATH)

    // The API's own refusal, with the `Retry-After` section 1 of API.md promises every 429.
    expect(third.status).toBe(429)
    expect(third.body.error.code).toBe('rate.limited')
    expect(third.headers['retry-after']).toBe('30')
    expect(held.opened).toBe(2)
    held.releaseAll()
  })

  it('does not refuse another account because of the first one’s exports', async () => {
    const { world, held } = await heldWorld()
    world.memberships.seed({
      eventId: asEventId(WEDDING),
      userId: asUserId(OUTSIDER),
      role: 'moderator',
      grantedAt: AT,
    })
    const host = await signedIn(world, 'host')
    const second = await signedIn(world, 'outsider')
    start(host)
    start(host)
    await vi.waitFor(() => expect(held.opened).toBe(2))
    expect((await host.get(PATH)).status).toBe(429)

    start(second)
    start(second)

    // Up to the box's total of four: each account has its own ceiling under it.
    await vi.waitFor(() => expect(held.opened).toBe(4))
    held.releaseAll()
  })

  it('answers 503 once the box is serving its total, whichever account asks', async () => {
    const held = new HeldExport()
    const world = await buildWorld({
      exportAlbum: held.use,
      hostExportLimiter: buildHostExportLimiter({ perAccount: 5, total: 2 }),
    })
    world.memberships.seed({
      eventId: asEventId(WEDDING),
      userId: asUserId(OUTSIDER),
      role: 'moderator',
      grantedAt: AT,
    })
    const host = await signedIn(world, 'host')
    const second = await signedIn(world, 'outsider')
    start(host)
    start(host)
    await vi.waitFor(() => expect(held.opened).toBe(2))

    const refused = await second.get(PATH)

    expect(refused.status).toBe(503)
    expect(refused.headers['retry-after']).toBe('30')
    held.releaseAll()
  })

  it('gives the slot back when an export finishes', async () => {
    const { world, held } = await heldWorld()
    const agent = await signedIn(world, 'host')
    const first = start(agent)
    const second = start(agent)
    await vi.waitFor(() => expect(held.opened).toBe(2))

    held.holding = false
    held.releaseAll()
    await Promise.all([first.settled, second.settled])

    expect((await agent.get(PATH)).status).toBe(200)
  })

  it('gives the slot back when the client abandons an export', async () => {
    const { world, held } = await heldWorld()
    const agent = await signedIn(world, 'host')
    const first = start(agent)
    start(agent)
    await vi.waitFor(() => expect(held.opened).toBe(2))
    expect((await agent.get(PATH)).status).toBe(429)

    held.holding = false
    first.pending.abort()

    await vi.waitFor(async () => expect((await agent.get(PATH)).status).toBe(200))
    held.releaseAll()
  })

  it('gives the slot back when the archive fails mid-stream', async () => {
    const world = await buildWorld({
      archive: new FakeArchiveWriter({
        emits: 'content',
        failsWith: new Error('an entry vanished'),
      }),
    })
    const agent = await signedIn(world, 'host')

    // Three in a row, one past the ceiling: each one's slot must be back before the next, so
    // none is ever refused with a 429 (which is an answer, not an abandoned connection).
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const outcome = await agent
        .get(PATH)
        .responseType('blob')
        .then(
          (response) => response.status,
          () => 'abandoned',
        )
      expect(outcome).toBe('abandoned')
    }
  })

  it('answers 401 and 404 before the limiter, even with the box full', async () => {
    const held = new HeldExport()
    const world = await buildWorld({
      exportAlbum: held.use,
      hostExportLimiter: buildHostExportLimiter({ perAccount: 5, total: 1 }),
    })
    const host = await signedIn(world, 'host')
    start(host)
    await vi.waitFor(() => expect(held.opened).toBe(1))

    // The box is full: only a caller already admitted by requireCapability may be told so.
    expect((await request(world.app).get(PATH)).status).toBe(401)
    expect((await (await signedIn(world, 'outsider')).get(PATH)).status).toBe(404)
    held.releaseAll()
  })

  it('gives the slot back at once when the use case refuses before a byte is written', async () => {
    const world = await buildWorld({
      exportAlbum: () => Promise.resolve(err(DomainError.notFound('event.notFound'))),
    })
    const agent = await signedIn(world, 'host')

    // Past the ceiling of two: a refusal that kept its slot would turn the third into a 429.
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect((await agent.get(PATH)).status).toBe(404)
    }
  })
})

// ------------------------------------------------------------------- clips --

/**
 * A published clip in the wedding, with its two renditions on the disk.
 *
 * `MP4` is longer than a marker because these tests are about **byte ranges**, and a
 * three-byte object cannot express a range that starts in the middle.
 */
const CLIP = '7c7c7c7c-7c7c-4c7c-8c7c-7c7c7c7c7c7c'
const MP4 = Uint8Array.from({ length: 64 }, (_unused, index) => index)
const POSTER = Uint8Array.of(0xff, 0xd8, 0xff, 0x01)

/** The published clip the clip tests are about: the same row wherever it is built. */
const aPublishedClip = (): Photo =>
  aClip({ id: CLIP, eventId: WEDDING, status: 'published', clip: {} })

const seedClip = async (world: World): Promise<void> => {
  const clip = aPublishedClip()
  world.photos.seed(clip)
  await world.media.put(clip.eventId, clip.contentHash, 'video', MP4)
  const facet = clip.facet
  if (facet.kind !== 'clip') throw new Error('fixture is not a clip')
  await world.media.put(clip.eventId, facet.posterHash, 'poster', POSTER)
}

describe('GET /events/:eventSlug/photos/:photoId/:variant — a clip', () => {
  let world: World

  beforeEach(async () => {
    world = await buildWorld()
    await seedClip(world)
  })

  it('serves the mp4 to the room, declared as video', () => {
    // `fsMediaStore` used to hardcode `image/jpeg` for every variant. Under `nosniff`, a
    // browser believes that label and renders nothing at all.
    return getBytes(world, mediaPath(CLIP, 'video')).then((response) => {
      expect(response.status).toBe(200)
      expect(response.headers['content-type']).toContain('video/mp4')
      expect([...response.body]).toEqual([...MP4])
    })
  })

  it('advertises that it accepts ranges, which is how a player knows it can seek', async () => {
    const response = await getBytes(world, mediaPath(CLIP, 'video'))

    expect(response.headers['accept-ranges']).toBe('bytes')
  })

  it('answers a range with 206 and exactly those bytes', async () => {
    // Safari will not begin playback at all against a handler that answers 200 to a
    // range request. This is not an optimisation; it is whether a clip plays.
    const response = await getBytes(world, mediaPath(CLIP, 'video')).set('Range', 'bytes=8-15')

    expect(response.status).toBe(206)
    expect(response.headers['content-range']).toBe('bytes 8-15/64')
    expect(response.headers['content-length']).toBe('8')
    expect([...response.body]).toEqual([8, 9, 10, 11, 12, 13, 14, 15])
  })

  it('answers an open-ended range, which is what a player opens with', async () => {
    const response = await getBytes(world, mediaPath(CLIP, 'video')).set('Range', 'bytes=60-')

    expect(response.status).toBe(206)
    expect(response.headers['content-range']).toBe('bytes 60-63/64')
    expect([...response.body]).toEqual([60, 61, 62, 63])
  })

  it('answers a suffix range, which is how Safari finds the index', async () => {
    const response = await getBytes(world, mediaPath(CLIP, 'video')).set('Range', 'bytes=-4')

    expect(response.status).toBe(206)
    expect(response.headers['content-range']).toBe('bytes 60-63/64')
  })

  it('answers 416 with the real size for a range the file cannot satisfy', async () => {
    // The size is what lets a player correct itself instead of retrying the same
    // impossible range for the rest of the evening.
    const response = await getJson(world, mediaPath(CLIP, 'video')).set('Range', 'bytes=999-')

    expect(response.status).toBe(416)
    expect(response.headers['content-range']).toBe('bytes */64')
    expect(response.body.error.code).toBe('photo.rangeNotSatisfiable')
    // The one refusal that does not carry the object's headers, and it used to be the one
    // response from this route with no `nosniff` on it. A JSON body is a small risk and
    // an inconsistent header is a bigger one: the next reader has to work out which
    // answers carry it.
    expect(response.headers['x-content-type-options']).toBe('nosniff')
    expect(response.headers['accept-ranges']).toBe('bytes')
    // Nothing of the representation: a JSON error, with no validator, disposition or caching policy.
    expect(response.headers['content-type']).toContain('application/json')
    expect(response.headers['content-disposition']).toBeUndefined()
    expect(response.headers['cache-control']).toBeUndefined()
  })

  it('serves the whole object for a multi-range request rather than refusing it', async () => {
    const response = await getBytes(world, mediaPath(CLIP, 'video')).set('Range', 'bytes=0-3,8-11')

    expect(response.status).toBe(200)
    expect(response.body.length).toBe(64)
  })

  it('serves the poster as an image, from its own digest', async () => {
    // A clip has two hashes and the poster is addressed by its own: the media store's
    // one invariant is that the name of a file is the hash of that file.
    const response = await getBytes(world, mediaPath(CLIP, 'poster'))

    expect(response.status).toBe(200)
    expect(response.headers['content-type']).toContain('image/jpeg')
    expect([...response.body]).toEqual([...POSTER])
  })

  it('answers 404 for a rendition a clip does not have', async () => {
    // The miss is on the **row**, not on the disk: `photo.mediaMissing` is the code that
    // means "a row points at bytes that are gone", which is a corruption worth an
    // operator's attention, and a client asking a clip for a `display` is not that.
    const response = await getJson(world, mediaPath(CLIP, 'display'))

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('photo.notFound')
  })

  it('answers 404 for a rendition a photograph does not have', async () => {
    const response = await getJson(world, mediaPath(PUBLISHED, 'video'))

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('photo.notFound')
  })

  it('refuses to serve a guest’s un-stripped upload under any spelling', async () => {
    // `source` is outside the served variants, so the route's own schema refuses it —
    // and the use case takes a `ServedVariant`, so even a schema that admitted it would
    // not compile. Those bytes still carry whatever the phone wrote, including location.
    const response = await getJson(world, mediaPath(CLIP, 'source'))

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('request.invalid')
  })

  it('gives the two renditions different validators', async () => {
    // The ETag keys on the digest *and* the variant, so nothing compares a poster's
    // validator against an mp4's across two URLs of the same row.
    const video = await getBytes(world, mediaPath(CLIP, 'video'))
    const poster = await getBytes(world, mediaPath(CLIP, 'poster'))

    expect(video.headers['etag']).not.toBe(poster.headers['etag'])
  })

  it('still answers 304 to a projector that already has the clip', async () => {
    const first = await getBytes(world, mediaPath(CLIP, 'video'))

    const second = await getJson(world, mediaPath(CLIP, 'video')).set(
      'If-None-Match',
      first.headers['etag'] ?? '',
    )

    expect(second.status).toBe(304)
    expect(second.headers['accept-ranges']).toBe('bytes')
  })

  it('opens one byte stream per response that carries bytes, and none for the rest', async () => {
    /**
     * **The descriptor leak, as the count that would have caught it.**
     *
     * `fsMediaStore.openRead` takes the file descriptor when the stream is constructed,
     * not when it is read, so a stream this route opens and does not write is a
     * descriptor nothing closes. The route used to ask for the whole object purely to
     * learn its size and then throw that stream away on every range request — and a
     * `<video>` issues one per seek, so a guest watching their own clip walked the box
     * towards `EMFILE` and the wall with it. The `416` and the `304` leaked one each too.
     *
     * Nothing on the wire shows it: every assertion in this file passed throughout. Only
     * the number of opens does, which is why the double counts them.
     */
    const seeks = 8
    world.media.opened = 0

    for (let seek = 0; seek < seeks; seek += 1) {
      const response = await getBytes(world, mediaPath(CLIP, 'video')).set(
        'Range',
        `bytes=${seek * 4}-${seek * 4 + 3}`,
      )
      expect(response.status).toBe(206)
    }
    expect(world.media.opened).toBe(seeks)

    // Two answers that send no bytes at all. Both used to cost a descriptor.
    const refused = await getJson(world, mediaPath(CLIP, 'video')).set('Range', 'bytes=999-')
    expect(refused.status).toBe(416)

    const held = await getBytes(world, mediaPath(CLIP, 'video'))
    const revalidated = await getJson(world, mediaPath(CLIP, 'video')).set(
      'If-None-Match',
      held.headers['etag'] ?? '',
    )
    expect(revalidated.status).toBe(304)

    // The whole-object request in the middle is the only one that added an open.
    expect(world.media.opened).toBe(seeks + 1)
  })

  it('answers 404 when the file vanishes between the size read and the open', async () => {
    // The retention purge deleting a file mid-read: the size came from `stat` and the
    // open failed after it. The use case answers "no bytes" rather than a refusal,
    // because by then only this layer knows whether a null open is a missing file or a
    // range question — and `photo.mediaMissing` is the code that means a row points at
    // bytes that are gone, which is a corruption worth an operator's attention.
    const clip = aPublishedClip()
    world.media.vanishAfterStat(clip.eventId, clip.contentHash)

    const response = await getJson(world, mediaPath(CLIP, 'video'))

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('photo.mediaMissing')
  })
})

/**
 * A suspended client's members still read their own photographs; everybody else is told the event
 * is not there (roadmap 10.7, G2-14; HTTP-M-17). Written as the two mutants the sweep killed only
 * outside this ring: the route's `{ suspended: 'visible' }` option, and the viewer's refusal of the
 * public and of guests. A freeze that locked an owner out of the album on the morning after the
 * event is the failure these cases exist for.
 */
describe('GET /events/:eventSlug/photos/:photoId/:variant: an event whose client is suspended', () => {
  const FROZEN = 'frozen-id'
  const FROZEN_PHOTO = '77777777-8888-4999-8aaa-bbbbbbbbbbbb'
  const FROZEN_PENDING = '66666666-7777-4888-8999-aaaaaaaaaaaa'
  let world: World

  beforeEach(async () => {
    world = await buildWorld()
    const frozen = anEvent({ id: FROZEN, slug: 'gele', ownerId: HOST, joinCode: 'C5D6EF' })
    world.events.seed(Event.restore({ ...frozen.toProps(), clientSuspendedAt: AT }))
    world.memberships.seed({
      eventId: asEventId(FROZEN),
      userId: asUserId(HOST),
      role: 'moderator',
      grantedAt: AT,
    })
    world.guests.seed(aGuest({ id: 'frozen-guest', eventId: FROZEN }))
    await seedPhoto(world, { id: FROZEN_PHOTO, eventId: FROZEN, status: 'published' })
    await seedPhoto(world, {
      id: FROZEN_PENDING,
      eventId: FROZEN,
      author: { kind: 'guest', id: 'frozen-guest' },
    })
  })

  it('answers the public as it would for an event that does not exist, even for a published photo', async () => {
    const response = await getJson(world, mediaPath(FROZEN_PHOTO, 'thumb', 'gele'))

    expect(response.status).toBe(404)
    // The same code as an event that does not exist, so a frozen slug is not told apart from an unknown one.
    expect(response.body.error.code).toBe('event.notFound')
  })

  it('answers a guest of the event the same, even for their own photograph', async () => {
    const response = await getJson(world, mediaPath(FROZEN_PENDING, 'thumb', 'gele')).set(
      'Cookie',
      asGuestOf(world, FROZEN, 'frozen-guest'),
    )

    expect(response.status).toBe(404)
    // The same code as an event that does not exist, so a frozen slug is not told apart from an unknown one.
    expect(response.body.error.code).toBe('event.notFound')
  })

  it('no longer serves a moderator of the event the bytes of its photographs, and says why (launch review S5)', async () => {
    const agent = await signedIn(world, 'host')

    for (const range of [undefined, 'bytes=0-1']) {
      const request = agent.get(mediaPath(FROZEN_PHOTO, 'thumb', 'gele'))
      const response = await (range === undefined ? request : request.set('Range', range))

      expect(response.status).toBe(403)
      expect(response.body.error.code).toBe('client.suspended')
    }
  })
})
