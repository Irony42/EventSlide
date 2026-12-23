import request from '../testing/request'
import { describe, expect, it } from 'vitest'
import { publicRoutes } from './publicRoutes'
import { GUEST_COOKIE } from '../middleware/authz'
import { toWallResponseDto, type PresenterContext } from '../presenters/presenters'
import { buildHarness, type Harness } from '../testing/middlewareHarness'
import type { HttpConfig } from '../types'
import { makeJoinEvent } from '../../../application/usecases/guests/joinEvent'
import { makeResolveJoinCode } from '../../../application/usecases/events/resolveJoinCode'
import {
  makeGetWallPlaylist,
  type WallPlaylistView,
} from '../../../application/usecases/slideshow/getWallPlaylist'
import { FakeAnnouncementRepository } from '../../../application/testing/fakeAnnouncementRepository'
import { FakeWallRemoteRepository } from '../../../application/testing/fakeWallRemoteRepository'
import { FakeChallengeRepository } from '../../../application/testing/fakeChallengeRepository'
import { FakeGuestbookRepository } from '../../../application/testing/fakeGuestbookRepository'
import { FakeMissionRepository } from '../../../application/testing/fakeMissionRepository'
import { FakePhotoRepository } from '../../../application/testing/fakePhotoRepository'
import { SequentialIdGenerator } from '../../../application/testing/sequentialIdGenerator'
import {
  anAnnouncement,
  aMission,
  aGuest,
  aPhoto,
  anEvent,
  anEventSettings,
  aGuestbookEntry,
  atPlus,
  AT,
} from '../../../application/testing/builders'
import { FakeClientRepository } from '../../../application/testing/fakeClientRepository'
import type { Photo } from '../../../domain/photos/photo'
import { Challenge } from '../../../domain/challenges/challenge'
import { MissionPrompt } from '../../../domain/missions/missionPrompt'
import {
  asChallengeId,
  asEventId,
  asMissionId,
  asPhotoId,
  asUserId,
} from '../../../domain/shared/ids'
import { CROSSFADE_MS } from '../../../domain/slideshow/kenBurns'
import { buildPlaylist, type Playlist } from '../../../domain/slideshow/playlist'
import { wallLayoutSpec } from '../../../domain/slideshow/wallLayout'

/**
 * The public surface: the front door and the projector.
 *
 * The tests that matter most here are the ones that assert two different failures look
 * identical. `POST /join` has no principal to authorize, so there is no 401 and no 403
 * to write — a stranger with a printed card *is* the happy path. What stands in for the
 * wrong-tenant case is enumeration: an unknown code, a draft, a closed and an archived
 * event must all answer `404 event.notFound` on the lookup, and the join does so for all but a
 * draft, which says `event.notOpenYet` (G8b: a guest holding a printed card is told the event
 * has not opened; the cost is that a draft's code is confirmed to whoever holds it).
 *
 * Both use cases are the real ones, built over the harness's fakes. A stub would return
 * whatever it was told and every one of those tests would pass while the product leaked.
 */

const WEDDING = 'wedding-id'
const GALA = 'gala-id'
const DRAFT = 'draft-id'
const CLOSED = 'closed-id'
const ARCHIVED = 'archived-id'

const presenter: PresenterContext = {
  publicUrl: 'http://localhost:4300',
  uploadLimits: { maxBytes: 25_000_000, maxFiles: 20 },
  clipLimits: { maxBytes: 80_000_000, maxSeconds: 15, supported: true },
}

interface World {
  readonly subject: Harness
  readonly photos: FakePhotoRepository
  readonly missions: FakeMissionRepository
  readonly guestbook: FakeGuestbookRepository
  readonly challenges: FakeChallengeRepository
  readonly announcements: FakeAnnouncementRepository
  readonly wallRemote: FakeWallRemoteRepository
}

/**
 * One event per lifecycle state, so every enumeration case below is a real row rather
 * than a missing one — the whole point is that the two are indistinguishable.
 *
 * The second parameter is the **deployment** rather than the event: the only thing any
 * test overrides through it is whether this box has a video encoder, which is decided
 * once at boot and is not something an event carries.
 */
const world = (
  config: Partial<HttpConfig> = {},
  deployment: Partial<PresenterContext> = {},
  maxGuestsPerEvent = 10_000,
): World => {
  const photos = new FakePhotoRepository()
  const missions = new FakeMissionRepository(photos)
  const guestbook = new FakeGuestbookRepository()
  const challenges = new FakeChallengeRepository(photos)
  const announcements = new FakeAnnouncementRepository()
  const wallRemote = new FakeWallRemoteRepository()
  const ids = new SequentialIdGenerator()

  const subject = buildHarness({
    config,
    routes: (app, deps, base) => {
      app.use(
        '/api',
        publicRoutes({
          deps,
          presenter: { ...presenter, ...deployment },
          usecases: {
            joinEvent: makeJoinEvent({
              events: deps.events,
              clients: new FakeClientRepository(),
              guests: base.guests,
              tokens: base.guestTokens,
              ids,
              clock: deps.clock,
              bus: deps.bus,
              operatorName: null,
              maxGuestsPerEvent,
            }),
            resolveJoinCode: makeResolveJoinCode({ events: deps.events }),
            getWallPlaylist: makeGetWallPlaylist({
              events: deps.events,
              photos,
              guests: base.guests,
              missions,
              guestbook,
              challenges,
              announcements,
              wallRemote,
              clock: deps.clock,
              preparation: base.preparation,
            }),
          },
        }),
      )
    },
  })

  subject.events.seed(
    anEvent({
      id: WEDDING,
      slug: 'mariage',
      name: 'Camille & Sacha',
      joinCode: 'H7K2QM',
      status: 'live',
    }),
    anEvent({ id: GALA, slug: 'gala', name: 'Gala Matignon', joinCode: 'B4N9PT', status: 'live' }),
    anEvent({
      id: DRAFT,
      slug: 'brouillon',
      name: 'Pas encore',
      joinCode: 'D3M41N',
      status: 'draft',
    }),
    anEvent({
      id: CLOSED,
      slug: 'termine',
      name: 'Soirée finie',
      joinCode: 'C10SED',
      status: 'closed',
    }),
    anEvent({
      id: ARCHIVED,
      slug: 'archive',
      name: 'Rangé',
      joinCode: 'ARCH1V',
      status: 'archived',
    }),
  )

  return { subject, photos, missions, guestbook, challenges, announcements, wallRemote }
}

/** `set-cookie` is an array at runtime and loosely typed; narrow it once, here. */
const setCookies = (header: unknown): readonly string[] =>
  Array.isArray(header) ? header.filter((value): value is string => typeof value === 'string') : []

const guestCookie = (header: unknown): string =>
  setCookies(header).find((value) => value.startsWith(`${GUEST_COOKIE}=`)) ?? ''

const cookieValue = (cookie: string): string =>
  cookie.slice(cookie.indexOf('=') + 1).split(';')[0] ?? ''

// ---------------------------------------------------------- GET /join/:code --

/** The spelling of `rateLimits` a test lowers one budget of. */
const withJoinBudget = (joinPerMinute: number): Partial<HttpConfig> => ({
  rateLimits: {
    uploadPerMinute: 12,
    uploadPerIpPerMinute: 300,
    joinPerMinute,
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

describe('GET /api/join/:code', () => {
  it('tells a stranger which event a printed card names, before they commit to joining it', async () => {
    const { subject } = world()

    const response = await request(subject.app).get('/api/join/H7K2QM')

    expect(response.status).toBe(200)
    expect(response.body).toEqual({
      slug: 'mariage',
      name: 'Camille & Sacha',
      acceptsGuests: true,
      allowCaptions: true,
      allowReactions: true,
    })
  })

  it('creates no guest, sets no guest cookie and announces nothing: looking is not joining', async () => {
    // The whole point of the route. `POST /join` is the commit.
    const { subject } = world()

    const response = await request(subject.app).get('/api/join/H7K2QM')

    expect(setCookies(response.headers['set-cookie'])).toEqual([])
    expect(await subject.guests.list(asEventId(WEDDING))).toEqual([])
    expect(subject.bus.published).toEqual([])
  })

  it.each([
    { what: 'an open event', code: 'H7K2QM' },
    { what: 'an unknown code', code: 'ZZZZZZ' },
    { what: 'a draft event', code: 'D3M41N' },
    { what: 'a malformed code', code: 'H7K2' },
  ])('is never cached, whatever it answers for $what', async ({ code }) => {
    // Rotating the join code, or opening the event, is what a host does between two scans, so
    // a stored 404 is as wrong as a stored 200.
    const { subject } = world()

    const response = await request(subject.app).get(`/api/join/${code}`)

    expect(response.headers['cache-control']).toBe('no-store')
  })

  it('accepts the code as it was actually typed in a dark room', async () => {
    const { subject } = world()

    const response = await request(subject.app).get('/api/join/h7k2-qm')

    expect(response.status).toBe(200)
    expect(response.body.slug).toBe('mariage')
  })

  it('tells a guest nothing beyond the name and what they may do, and never echoes the code', async () => {
    const { subject } = world()

    const response = await request(subject.app).get('/api/join/H7K2QM')

    expect(Object.keys(response.body).sort()).toEqual([
      'acceptsGuests',
      'allowCaptions',
      'allowReactions',
      'name',
      'slug',
    ])
    expect(JSON.stringify(response.body)).not.toContain('H7K2QM')
    expect(JSON.stringify(response.body)).not.toContain(WEDDING)
  })

  it.each([
    { what: 'an unknown code', code: 'ZZZZZZ' },
    { what: 'a closed event', code: 'C10SED' },
    { what: 'an archived event', code: 'ARCH1V' },
  ])('answers an indistinguishable 404 for $what, as the join does', async ({ code }) => {
    // The enumeration oracle this product must not be: the lookup is the same question
    // as the join, so "not open yet" would confirm which guessed codes belong to events.
    const { subject } = world()
    const unknown = await request(subject.app).get('/api/join/ZZZZZZ')

    const response = await request(subject.app).get(`/api/join/${code}`)
    const joined = await request(subject.app).post('/api/join').send({ joinCode: code })

    expect(response.status).toBe(404)
    expect(response.body).toEqual(unknown.body)
    expect(response.body.error.code).toBe('event.notFound')
    expect(response.body).toEqual(joined.body)
    expect(setCookies(response.headers['set-cookie'])).toEqual([])
  })

  it.each([
    { what: 'a code of the wrong length', code: 'H7K2', error: 'joinCode.wrongLength' },
    { what: 'a code outside the alphabet', code: 'H7K2Q!', error: 'joinCode.malformed' },
    { what: 'a code too long to be parsed at all', code: 'A'.repeat(33), error: 'request.invalid' },
  ])('answers 400 $error for $what, as the join does', async ({ code, error }) => {
    const { subject } = world()

    const response = await request(subject.app).get(`/api/join/${code}`)

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe(error)
  })

  it('rate-limits the lookup, with the shared 429 and a Retry-After', async () => {
    const { subject } = world(withJoinBudget(1))
    await request(subject.app).get('/api/join/H7K2QM').expect(200)

    const response = await request(subject.app).get('/api/join/H7K2QM')

    expect(response.status).toBe(429)
    expect(response.body.error.code).toBe('rate.limited')
    expect(Number(response.headers['retry-after'])).toBeGreaterThan(0)
  })

  it('spends the join budget, so the lookup cannot test codes faster than the join allowed', async () => {
    // The lookup and the join answer one question: is this a real, open event. One budget
    // per address bounds how fast codes can be tried, as it did before the lookup existed;
    // a second bucket would have doubled the rate. Both orders, because a shared instance
    // is only shared if each side sees what the other spent.
    const first = world(withJoinBudget(1))
    await request(first.subject.app).post('/api/join').send({ joinCode: 'H7K2QM' }).expect(200)
    const lookupAfterJoin = await request(first.subject.app).get('/api/join/H7K2QM')

    const second = world(withJoinBudget(1))
    await request(second.subject.app).get('/api/join/H7K2QM').expect(200)
    const joinAfterLookup = await request(second.subject.app)
      .post('/api/join')
      .send({ joinCode: 'H7K2QM' })

    expect(lookupAfterJoin.status).toBe(429)
    expect(joinAfterLookup.status).toBe(429)
  })
})

// --------------------------------------------------------------- POST /join --

describe('POST /api/join', () => {
  it('lets a stranger holding a printed card in and issues a device cookie', async () => {
    const { subject } = world()

    const response = await request(subject.app)
      .post('/api/join')
      .send({ joinCode: 'H7K2QM', displayName: 'Léa' })

    expect(response.status).toBe(200)
    expect(response.body).toEqual({
      guestId: 'guest-1',
      displayName: 'Léa',
      event: {
        slug: 'mariage',
        name: 'Camille & Sacha',
        allowCaptions: true,
        allowReactions: true,
        maxUploadBytes: 25_000_000,
        maxFilesPerUpload: 20,
        allowClips: true,
        allowGuestbook: true,
        guestbookMaxLength: 500,
        maxClipBytes: 80_000_000,
        maxClipSeconds: 15,
        theme: {
          accentHue: 305,
          fonts: 'sans',
          frame: 'soft',
          ambiance: 'eventslide',
          groundUrl: null,
        },
        brand: { welcomeMessage: null, logoUrl: null },
      },
      privacyNotice: {
        notice: {
          revision:
            'publication=afterReview;audiences=wall+guestFeed+organisers+sharedGallery;retention=none;selfRemoval=900;selfErase=phone;guestbook=on;guestbookBook=print;guestSave=on',
          publication: 'afterReview',
          audiences: ['wall', 'guestFeed', 'organisers', 'sharedGallery'],
          retentionDays: null,
          selfRemovalSeconds: 900,
          guestbook: true,
          guestSave: true,
        },
        acknowledgement: 'none',
      },
    })
  })

  it('tells the phone what happens to a photo here, from the event’s own settings', async () => {
    // The upload screen shows this before the first photo (roadmap §5.1). It has to come
    // from the configuration the photo will actually meet, so the retention a host set is
    // the retention the guest reads.
    const { subject } = world()
    const wedding = await subject.events.findById(asEventId(WEDDING))
    const changed = wedding?.withSettings(
      anEventSettings({ retentionDays: 30, moderation: 'auto' }),
    )
    if (changed === undefined || !changed.ok) throw new Error('test setup: settings refused')
    await subject.events.save(changed.value)

    const response = await request(subject.app).post('/api/join').send({ joinCode: 'H7K2QM' })

    expect(response.body.privacyNotice.notice).toMatchObject({
      publication: 'immediate',
      retentionDays: 30,
      // Under auto-publication nothing is ever off the wall for a guest to take back.
      selfRemovalSeconds: null,
    })
  })

  it('tells the phone the clip limits, so a refusal costs no bytes', async () => {
    // The guest surface refuses an over-size or over-long recording at the picker. It
    // can only do that honestly if it is told the numbers this deployment enforces — a
    // constant compiled into the bundle is a second copy of `MAX_CLIP_BYTES` that no
    // operator's `.env` can move, and the guest finds out after four minutes of venue
    // Wi-Fi instead of before.
    const { subject } = world()

    const response = await request(subject.app).post('/api/join').send({ joinCode: 'H7K2QM' })

    expect(response.body.event.maxClipBytes).toBe(subject.deps.config.clips.maxBytes)
    expect(response.body.event.maxClipSeconds).toBe(subject.deps.config.clips.maxSeconds)
  })

  it('offers no video on a deployment with no encoder, whatever the host allowed', async () => {
    // The refusal a guest would otherwise meet — `500 clip.transcoderUnavailable` — is
    // decided *after* multer has written the upload to disk, because the file has to
    // arrive before a handler can run. So on a box with no ffmpeg this saves every guest
    // a full eighty-megabyte upload, every time they try, for as long as it takes
    // somebody to redeploy.
    const { subject } = world(
      {},
      { clipLimits: { maxBytes: 80_000_000, maxSeconds: 15, supported: false } },
    )

    const response = await request(subject.app).post('/api/join').send({ joinCode: 'H7K2QM' })

    expect(response.body.event.allowClips).toBe(false)
  })

  it('scopes the cookie to that one event, HttpOnly and SameSite=Lax', async () => {
    const { subject } = world()

    const response = await request(subject.app).post('/api/join').send({ joinCode: 'H7K2QM' })

    const cookie = guestCookie(response.headers['set-cookie'])
    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('SameSite=Lax')
    expect(cookie).toContain('Path=/')
    // The credential itself, not just a cookie name: verified with the harness's real
    // HMAC service, because forging one is exactly what the token exists to prevent.
    const claims = subject.guestTokens.verify(cookieValue(cookie), subject.clock.now())
    expect(claims.ok && claims.value.eventId).toBe(WEDDING)
    expect(claims.ok && claims.value.guestId).toBe('guest-1')
  })

  it('gives the cookie the same 36 hours the token itself is valid for', async () => {
    // A wedding runs long, and the two lifetimes have to agree: a cookie outliving its
    // token leaves a phone holding a credential the server rejects, with nothing on
    // screen to explain why the upload failed.
    const { subject } = world()

    const response = await request(subject.app).post('/api/join').send({ joinCode: 'H7K2QM' })

    const cookie = guestCookie(response.headers['set-cookie'])
    expect(cookie).toContain('Max-Age=129600')
    const token = cookieValue(cookie)
    const issuedAt = subject.clock.now().getTime()
    expect(subject.guestTokens.verify(token, new Date(issuedAt + 129_600_000)).ok).toBe(true)
    expect(subject.guestTokens.verify(token, new Date(issuedAt + 129_600_001)).ok).toBe(false)
  })

  it.each([
    {
      what: 'a venue LAN on plain HTTP, where Secure would break the join outright',
      secureCookie: false,
    },
    { what: 'a deployment behind TLS', secureCookie: true },
  ])('marks the cookie Secure to match the deployment: $what', async ({ secureCookie }) => {
    const { subject } = world({ secureCookie })

    const response = await request(subject.app).post('/api/join').send({ joinCode: 'H7K2QM' })

    expect(/;\s*Secure/i.test(guestCookie(response.headers['set-cookie']))).toBe(secureCookie)
  })

  it('accepts the code as it was actually typed in a dark room', async () => {
    // Lowercase and a separator: the domain folds case, spacing and the confusable
    // characters, so the printed card and the phone keyboard cannot disagree.
    const { subject } = world()

    const response = await request(subject.app).post('/api/join').send({ joinCode: 'h7k2-qm' })

    expect(response.status).toBe(200)
    expect(response.body.event.slug).toBe('mariage')
  })

  it('treats an absent name as an anonymous guest rather than a validation failure', async () => {
    const { subject } = world()

    const response = await request(subject.app).post('/api/join').send({ joinCode: 'H7K2QM' })

    expect(response.status).toBe(200)
    expect(response.body.displayName).toBeNull()
  })

  it.each([
    { what: 'an unknown code', joinCode: 'ZZZZZZ' },
    { what: 'a closed event', joinCode: 'C10SED' },
    { what: 'an archived event', joinCode: 'ARCH1V' },
  ])('answers an indistinguishable 404 for $what', async ({ joinCode }) => {
    // A closed or archived event must not confirm that a guessed code belongs to a real event.
    const { subject } = world()

    const response = await request(subject.app).post('/api/join').send({ joinCode })

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('event.notFound')
    expect(setCookies(response.headers['set-cookie'])).toEqual([])
  })

  it('tells a draft apart from an unknown code, and says nothing else about it (G8b)', async () => {
    // The one deliberate exception: a guest holding a card for an event that has not opened is
    // told so. No name, no slug, no cookie, no guest.
    const { subject } = world()

    const response = await request(subject.app).post('/api/join').send({ joinCode: 'D3M41N' })

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('event.notOpenYet')
    expect(JSON.stringify(response.body)).not.toContain('Pas encore')
    expect(JSON.stringify(response.body)).not.toContain('brouillon')
    expect(setCookies(response.headers['set-cookie'])).toEqual([])
    expect(await subject.guests.list(asEventId(DRAFT))).toEqual([])
  })

  it('answers that same 404 to a device the host revoked, and issues it no cookie', async () => {
    // The re-scan a revocation has to survive: the QR code is printed on every table, so
    // a fresh identity here would put the guest back on the wall within seconds. The
    // answer is the unknown-code one — the guest reading it has just been ejected in
    // front of a room, and the front door is not where that gets explained.
    const { subject } = world()
    subject.guests.seed(aGuest({ id: 'guest-9', eventId: WEDDING, revokedAt: subject.clock.now() }))
    const revokedToken = subject.issueGuestToken(WEDDING, 'guest-9')

    const response = await request(subject.app)
      .post('/api/join')
      .set('Cookie', `${GUEST_COOKIE}=${revokedToken}`)
      .send({ joinCode: 'H7K2QM' })

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('event.notFound')
    // No fresh credential on the way out, and nothing that names the guest row either.
    expect(setCookies(response.headers['set-cookie'])).toEqual([])
    expect(await subject.guests.list(asEventId(WEDDING))).toHaveLength(1)
  })

  it.each([
    { what: 'no code at all', body: {}, code: 'request.invalid' },
    {
      what: 'a field this contract does not have, which means the client disagrees',
      body: { joinCode: 'H7K2QM', nickname: 'Léa' },
      code: 'request.invalid',
    },
    {
      what: 'a code of the wrong length',
      body: { joinCode: 'H7K2' },
      code: 'joinCode.wrongLength',
    },
    {
      what: 'a code outside the alphabet',
      body: { joinCode: 'H7K2Q!' },
      code: 'joinCode.malformed',
    },
    {
      what: 'a name longer than the wall can show',
      body: { joinCode: 'H7K2QM', displayName: 'é'.repeat(41) },
      code: 'displayName.tooLong',
    },
  ])('answers 400 $code for $what', async ({ body, code }) => {
    const { subject } = world()

    const response = await request(subject.app).post('/api/join').send(body)

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe(code)
  })

  it('re-issues for the event in the body, never for the event in the presented cookie', async () => {
    // The wrong-tenant case for a route with no principal: a device token for the gala
    // must not be able to influence, or survive, a join to the wedding.
    const { subject } = world()
    const galaToken = subject.issueGuestToken(GALA, 'guest-9')

    const response = await request(subject.app)
      .post('/api/join')
      .set('Cookie', `${GUEST_COOKIE}=${galaToken}`)
      .send({ joinCode: 'H7K2QM' })

    expect(response.status).toBe(200)
    const reissued = cookieValue(guestCookie(response.headers['set-cookie']))
    const claims = subject.guestTokens.verify(reissued, subject.clock.now())
    expect(claims.ok && claims.value.eventId).toBe(WEDDING)
  })

  it('keeps a phone that joins again on the guest its own cookie already names', async () => {
    // The plumbing the use case's idempotence rests on: the handler forwards the cookie
    // the phone presented, unparsed and unauthorized. Without it, a guest who reloads
    // the join page — which re-submits the code on its own — walks away as a second,
    // anonymous guest, and the name they then type lands on a row their photos are not
    // filed under.
    const { subject } = world()
    const first = await request(subject.app).post('/api/join').send({ joinCode: 'H7K2QM' })
    const held = cookieValue(guestCookie(first.headers['set-cookie']))

    const again = await request(subject.app)
      .post('/api/join')
      .set('Cookie', `${GUEST_COOKIE}=${held}`)
      .send({ joinCode: 'H7K2QM', displayName: 'Léa' })

    expect(again.body.guestId).toBe('guest-1')
    expect(again.body.displayName).toBe('Léa')
  })

  it('tells a guest nothing beyond the name and what they may do', async () => {
    const { subject } = world()

    const response = await request(subject.app).post('/api/join').send({ joinCode: 'H7K2QM' })

    expect(Object.keys(response.body.event).sort()).toEqual([
      'allowCaptions',
      'allowClips',
      'allowGuestbook',
      'allowReactions',
      'brand',
      'guestbookMaxLength',
      'maxClipBytes',
      'maxClipSeconds',
      'maxFilesPerUpload',
      'maxUploadBytes',
      'name',
      'slug',
      // Three enum-ish values describing how the event looks. No colour, no host, no
      // policy a guest has no business knowing — an angle, a face and a corner.
      'theme',
    ])
    // Not the join code back, not the quota, not the owner, not a count of anything.
    expect(JSON.stringify(response.body)).not.toContain('H7K2QM')
    expect(JSON.stringify(response.body)).not.toContain(WEDDING)
  })

  it('announces the arrival so the host sees the guest, once the row exists', async () => {
    const { subject } = world()

    await request(subject.app).post('/api/join').send({ joinCode: 'H7K2QM' })

    expect(subject.bus.published).toEqual([
      { type: 'guest.joined', eventId: WEDDING, guestId: 'guest-1' },
    ])
  })

  describe('the ceiling on guest identities (L2)', () => {
    it('answers 409 event.guestsFull to a new device once the event holds the ceiling', async () => {
      const { subject } = world({}, {}, 2)
      await request(subject.app).post('/api/join').send({ joinCode: 'H7K2QM' }).expect(200)
      await request(subject.app).post('/api/join').send({ joinCode: 'H7K2QM' }).expect(200)

      const refused = await request(subject.app).post('/api/join').send({ joinCode: 'H7K2QM' })

      expect(refused.status).toBe(409)
      expect(refused.body.error.code).toBe('event.guestsFull')
      expect(refused.headers['set-cookie']).toBeUndefined()
    })

    it('still lets a device that already joined back in once the ceiling is reached', async () => {
      const { subject } = world({}, {}, 1)
      const first = await request(subject.app).post('/api/join').send({ joinCode: 'H7K2QM' })
      const cookie = first.headers['set-cookie']?.[0]?.split(';')[0] ?? ''

      const again = await request(subject.app)
        .post('/api/join')
        .set('Cookie', cookie)
        .send({ joinCode: 'H7K2QM' })

      expect(again.status).toBe(200)
      expect(again.body.guestId).toBe(first.body.guestId)
    })

    it('counts the creations of an address and not its re-joins, 500 an hour', async () => {
      // The per-minute join budget out of the way: this test is about the hourly one.
      const { subject } = world({
        rateLimits: {
          uploadPerMinute: 12,
          uploadPerIpPerMinute: 300,
          joinPerMinute: 100_000,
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
      const first = await request(subject.app).post('/api/join').send({ joinCode: 'H7K2QM' })
      const cookie = first.headers['set-cookie']?.[0]?.split(';')[0] ?? ''

      // Re-joins spend nothing, however many.
      for (let i = 0; i < 20; i += 1) {
        await request(subject.app)
          .post('/api/join')
          .set('Cookie', cookie)
          .send({ joinCode: 'H7K2QM' })
          .expect(200)
      }
      // 499 more creations fill the hour's 500 (the first was the 1st).
      for (let i = 1; i < 500; i += 1) {
        await request(subject.app).post('/api/join').send({ joinCode: 'H7K2QM' }).expect(200)
      }
      const refused = await request(subject.app).post('/api/join').send({ joinCode: 'H7K2QM' })

      expect(refused.status).toBe(429)
      expect(refused.body.error.code).toBe('rate.limited')
    }, 30_000)
  })

  it('rate-limits the endpoint an attacker would enumerate', async () => {
    const { subject } = world({
      rateLimits: {
        uploadPerMinute: 12,
        uploadPerIpPerMinute: 300,
        joinPerMinute: 1,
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

    await request(subject.app).post('/api/join').send({ joinCode: 'H7K2QM' }).expect(200)
    const response = await request(subject.app).post('/api/join').send({ joinCode: 'H7K2QM' })

    expect(response.status).toBe(429)
    expect(response.body.error.code).toBe('rate.limited')
  })
})

// ------------------------------------------ GET /events/:eventSlug/wall --

/** Two published photos, one of every status that must never reach the wall. */
const seedWall = (photos: FakePhotoRepository): void => {
  photos.seed(
    aPhoto({
      id: 'photo-1',
      eventId: WEDDING,
      status: 'published',
      createdAt: atPlus(1_000),
      caption: 'Les confettis',
      width: 2560,
      height: 1707,
    }),
    aPhoto({ id: 'photo-2', eventId: WEDDING, status: 'published', createdAt: atPlus(2_000) }),
    aPhoto({ id: 'photo-3', eventId: WEDDING, status: 'pending', createdAt: atPlus(3_000) }),
    aPhoto({ id: 'photo-4', eventId: WEDDING, status: 'rejected', createdAt: atPlus(4_000) }),
    aPhoto({ id: 'photo-5', eventId: WEDDING, status: 'hidden', createdAt: atPlus(5_000) }),
    aPhoto({ id: 'photo-6', eventId: GALA, status: 'published', createdAt: atPlus(6_000) }),
    aPhoto({ id: 'photo-7', eventId: CLOSED, status: 'published', createdAt: atPlus(7_000) }),
  )
}

describe('GET /api/events/:eventSlug/wall, the timed challenge (spec 10)', () => {
  const launch = async (
    w: ReturnType<typeof world>,
    seconds = 120,
    missionId = 'mission-1',
  ): Promise<Challenge> => {
    const prompt = MissionPrompt.create('un selfie avec votre voisin')
    if (!prompt.ok) throw new Error('fixture')
    const started = Challenge.start(
      {
        eventId: asEventId(WEDDING),
        missionId: asMissionId(missionId),
        prompt: prompt.value,
        durationSeconds: seconds,
        createdBy: asUserId('user-host'),
      },
      asChallengeId('c1'),
      w.subject.clock.now(),
    )
    if (!started.ok) throw new Error('fixture')
    await w.challenges.tryStart(started.value, w.subject.clock.now())
    return started.value
  }

  it('carries the server clock and no challenge when none was launched', async () => {
    const w = world()

    const response = await request(w.subject.app).get('/api/events/mariage/wall')

    expect(response.body.challenge).toBeNull()
    expect(response.body.serverNowMs).toBe(w.subject.clock.now().getTime())
  })

  it('serves the running challenge, with no count of answers', async () => {
    const w = world()
    await launch(w)
    w.photos.seed(
      aPhoto({ id: 'p1', eventId: WEDDING, status: 'published', missionId: 'mission-1' }),
    )

    const response = await request(w.subject.app).get('/api/events/mariage/wall')

    expect(response.body.challenge).toEqual({
      id: 'c1',
      prompt: 'un selfie avec votre voisin',
      startedAt: AT.toISOString(),
      endsAt: new Date(AT.getTime() + 120_000).toISOString(),
      state: 'running',
      answers: null,
    })
  })

  it('counts only published answers once it is over, and drops it after twenty seconds', async () => {
    const w = world()
    await launch(w, 60)
    for (const [id, status] of [
      ['p1', 'published'],
      ['p2', 'pending'],
      ['p3', 'rejected'],
    ] as const) {
      w.photos.seed(
        aPhoto({
          id,
          eventId: WEDDING,
          status,
          challengeId: 'c1',
          createdAt: new Date(AT.getTime() + 10_000),
        }),
      )
    }
    w.subject.clock.advance(60_000)

    const ended = await request(w.subject.app).get('/api/events/mariage/wall')
    w.subject.clock.advance(20_000)
    const gone = await request(w.subject.app).get('/api/events/mariage/wall')

    expect(ended.body.challenge).toMatchObject({ state: 'ended', answers: 1 })
    expect(gone.body.challenge).toBeNull()
  })

  it('serves no answers when nobody answered', async () => {
    const w = world()
    await launch(w, 60)
    w.subject.clock.advance(60_000)

    const response = await request(w.subject.app).get('/api/events/mariage/wall')

    expect(response.body.challenge).toMatchObject({ state: 'ended', answers: null })
  })

  it('never serves another event challenge', async () => {
    const w = world()
    await launch(w)

    const response = await request(w.subject.app).get('/api/events/gala/wall')

    expect(response.body.challenge).toBeNull()
  })
})

describe('GET /api/events/:eventSlug/wall, the scheduled announcements (spec 21)', () => {
  const SECOND = 1000
  const MINUTE = 60 * SECOND
  const at = (ms: number): Date => new Date(AT.getTime() + ms)

  const seed = (w: ReturnType<typeof world>, over: Parameters<typeof anAnnouncement>[0]) =>
    w.announcements.seed(anAnnouncement({ eventId: WEDDING, ...over }))

  it('is absent from the response of an event that has no announcement: the wall it was', async () => {
    const w = world()

    const response = await request(w.subject.app).get('/api/events/mariage/wall')

    expect(response.status).toBe(200)
    expect(Object.keys(response.body)).not.toContain('announcements')
  })

  it('serves nothing of a surprise two hours ahead: not its text, its id, its moment', async () => {
    const w = world()
    seed(w, { id: 'secret-id', text: 'Demande en mariage', at: at(2 * 60 * MINUTE) })

    const response = await request(w.subject.app).get('/api/events/mariage/wall')

    // Something is pending, so the wall is told to come back, never when the next one is.
    expect(response.body.announcements).toEqual({
      items: [],
      nextReadAtMs: AT.getTime() + 15 * MINUTE,
    })
    const wire = JSON.stringify(response.body)
    expect(wire).not.toContain('Demande en mariage')
    expect(wire).not.toContain('secret-id')
    expect(wire).not.toContain(at(2 * 60 * MINUTE).toISOString())
  })

  it('serves the announcement from a minute before its countdown starts', async () => {
    const w = world()
    seed(w, { id: 'cake', text: 'Gâteau', at: at(10 * MINUTE), countdownSeconds: 300 })

    w.subject.clock.advance(10 * MINUTE - 300 * SECOND - 61 * SECOND)
    const early = await request(w.subject.app).get('/api/events/mariage/wall')
    w.subject.clock.advance(SECOND)
    const open = await request(w.subject.app).get('/api/events/mariage/wall')

    expect(early.body.announcements.items).toEqual([])
    expect(open.body.announcements.items).toEqual([
      {
        id: 'cake',
        text: 'Gâteau',
        kind: 'fullscreen',
        at: at(10 * MINUTE).toISOString(),
        durationSeconds: 30,
        countdownSeconds: 300,
        endedAt: null,
      },
    ])
  })

  it('serves the kind, and no author, state or creation time', async () => {
    const w = world()
    seed(w, { id: 'buffet', kind: 'discreet', text: 'Le buffet est ouvert', at: at(-10 * MINUTE) })

    const response = await request(w.subject.app).get('/api/events/mariage/wall')

    const [item] = response.body.announcements.items
    expect(item).toEqual({
      id: 'buffet',
      text: 'Le buffet est ouvert',
      kind: 'discreet',
      at: at(-10 * MINUTE).toISOString(),
      durationSeconds: 900,
      countdownSeconds: 0,
      endedAt: null,
    })
  })

  it('drops an announcement once it is over, and the field with it', async () => {
    const w = world()
    seed(w, { id: 'cake', at: at(0), durationSeconds: 30 })

    w.subject.clock.advance(29 * SECOND)
    const on = await request(w.subject.app).get('/api/events/mariage/wall')
    w.subject.clock.advance(SECOND)
    const over = await request(w.subject.app).get('/api/events/mariage/wall')

    expect(on.body.announcements.items).toHaveLength(1)
    expect(Object.keys(over.body)).not.toContain('announcements')
  })

  it('serves none on a closed wall, which is a keepsake', async () => {
    const w = world()
    seed(w, { id: 'cake', at: at(-5 * SECOND) })
    w.subject.events.seed(
      anEvent({ id: 'closed-evt', slug: 'cloture', joinCode: 'K4N7PQ', status: 'closed' }),
    )
    w.announcements.seed(anAnnouncement({ id: 'old', eventId: 'closed-evt', at: at(-5 * SECOND) }))

    const response = await request(w.subject.app).get('/api/events/cloture/wall')

    expect(response.status).toBe(200)
    expect(Object.keys(response.body)).not.toContain('announcements')
  })

  it('never serves another event announcement', async () => {
    const w = world()
    w.announcements.seed(anAnnouncement({ id: 'gala-card', eventId: GALA, at: at(-5 * SECOND) }))

    const response = await request(w.subject.app).get('/api/events/mariage/wall')

    expect(JSON.stringify(response.body)).not.toContain('gala-card')
  })

  it('leaves the query of the wall strict: an unknown parameter is still refused', async () => {
    const w = world()

    const response = await request(w.subject.app).get('/api/events/mariage/wall?announcements=on')

    expect(response.status).toBe(400)
  })
})

describe('GET /api/events/:eventSlug/wall', () => {
  it('serves the published photos of a live event, newest first', async () => {
    const { subject, photos } = world()
    seedWall(photos)

    const response = await request(subject.app).get('/api/events/mariage/wall')

    expect(response.status).toBe(200)
    expect(response.body.event).toEqual({ slug: 'mariage', name: 'Camille & Sacha' })
    expect(response.body.items).toEqual([
      {
        id: 'photo-2',
        displayUrl: '/api/events/mariage/photos/photo-2/display',
        thumbUrl: '/api/events/mariage/photos/photo-2/thumb',
        width: 4032,
        height: 3024,
        caption: null,
        authorName: null,
        createdAt: atPlus(2_000).toISOString(),
        firstFromGuest: false,
        // The clip facet on a photograph: `null` rather than absent, so a client never
        // tests for a missing key before deciding what to render.
        kind: 'photo',
        videoUrl: null,
        durationMs: null,
      },
      {
        id: 'photo-1',
        displayUrl: '/api/events/mariage/photos/photo-1/display',
        thumbUrl: '/api/events/mariage/photos/photo-1/thumb',
        width: 2560,
        height: 1707,
        caption: 'Les confettis',
        authorName: null,
        createdAt: atPlus(1_000).toISOString(),
        firstFromGuest: false,
        kind: 'photo',
        videoUrl: null,
        durationMs: null,
      },
    ])
  })

  it('tells the public wall its sound: off for an event that never chose one, the host’s choice otherwise (spec 12)', async () => {
    const { subject, photos } = world()
    seedWall(photos)

    const none = await request(subject.app).get('/api/events/mariage/wall')
    expect(none.body.sound).toEqual({ enabled: false, tone: 'chime', volume: 50 })

    subject.events.seed(
      anEvent({
        id: WEDDING,
        slug: 'mariage',
        name: 'Camille & Sacha',
        joinCode: 'H7K2QM',
        status: 'live',
        settings: { wall: { soundEnabled: true, soundTone: 'bell', soundVolume: 20 } },
      }),
    )
    const chosen = await request(subject.app).get('/api/events/mariage/wall')
    expect(chosen.body.sound).toEqual({ enabled: true, tone: 'bell', volume: 20 })

    // The ambiance's moment: on until the host switches it off.
    expect(chosen.body.momentEnabled).toBe(true)
    subject.events.seed(
      anEvent({
        id: 'evt-muted',
        slug: 'muet',
        joinCode: 'F8G2HJ',
        status: 'live',
        settings: { wall: { momentEnabled: false } },
      }),
    )
    expect((await request(subject.app).get('/api/events/muet/wall')).body.momentEnabled).toBe(false)
  })

  it('presents the timings the domain derived, not two independent settings', async () => {
    // The Ken Burns duration is the slide interval plus the crossfade. 1.0 shipped a 20s
    // zoom against a 10s slide and every image snapped back to its start scale.
    const { subject, photos } = world()
    seedWall(photos)

    const response = await request(subject.app).get('/api/events/mariage/wall')

    expect(response.body.slideIntervalMs).toBe(8_000)
    expect(response.body.kenBurnsDurationMs).toBe(8_800)
    // The relationship, not just the pair of numbers: this is what fails the moment the
    // route computes either side of it instead of presenting what the domain derived.
    expect(response.body.kenBurnsDurationMs).toBe(response.body.slideIntervalMs + CROSSFADE_MS)
  })

  it('sends the projector a join link built from PUBLIC_URL, over the route', async () => {
    // The presenter is asserted directly further down; this is the wiring, which is a
    // separate claim and the one a client actually depends on. The QR on the wall is the
    // link a guest's phone opens, so "whatever address this screen was opened on" — which
    // is what the browser used to build it from — is the wrong answer to it, and on a
    // reverse-proxied box it was a hostname no phone can resolve (§9 trap 1).
    const { subject, photos } = world()
    seedWall(photos)

    const response = await request(subject.app).get('/api/events/mariage/wall')

    expect(response.body.joinUrl).toBe(`${presenter.publicUrl}/join/${response.body.joinCode}`)
    expect(response.body.joinUrl.startsWith(presenter.publicUrl)).toBe(true)
    expect(response.body.layout).toBe('spotlight')
    expect(response.body.reactionsEnabled).toBe(true)
    expect(response.body.revision).toEqual(expect.any(String))
    // The default look, for an event whose host chose nothing.
    expect(response.body.theme).toEqual({
      accentHue: 305,
      fonts: 'sans',
      frame: 'soft',
      ambiance: 'eventslide',
      groundUrl: null,
    })
  })

  it('tells the wall whether guests may save a photograph, as the setting reads now (spec 24)', async () => {
    const { subject, photos } = world()
    seedWall(photos)

    const on = await request(subject.app).get('/api/events/mariage/wall')
    expect(on.body.guestSaveEnabled).toBe(true)

    subject.events.seed(
      anEvent({
        id: WEDDING,
        slug: 'mariage',
        joinCode: 'H7K2QM',
        status: 'live',
        settings: { allowGuestSave: false },
      }),
    )
    const off = await request(subject.app).get('/api/events/mariage/wall')

    expect(off.body.guestSaveEnabled).toBe(false)
  })

  it('tells the wall payload whether the host invites guests to open a wall of their own', async () => {
    const { subject, photos } = world()
    seedWall(photos)

    const on = await request(subject.app).get('/api/events/mariage/wall')
    expect(on.body.signupInvite).toBe(true)

    subject.events.seed(
      anEvent({
        id: WEDDING,
        slug: 'mariage',
        joinCode: 'H7K2QM',
        status: 'live',
        settings: { guestSignupInvite: false },
      }),
    )
    const off = await request(subject.app).get('/api/events/mariage/wall')

    expect(off.body.signupInvite).toBe(false)
    // A boolean about the host's preference, and nothing that could name a signup link.
    expect(JSON.stringify(off.body)).not.toMatch(/\/signup/)
  })

  it('carries the event’s own look to the projector', async () => {
    // Populated, not merely declared. `dtoContract.test.ts` compares the two declarations
    // of this response and says in its own header that it cannot see a presenter that
    // declares a field and never fills it — and a projector showing the product's violet
    // at a wedding in rose is precisely a field that arrived as `undefined`.
    const { subject, photos } = world()
    seedWall(photos)
    subject.events.seed(
      anEvent({
        id: WEDDING,
        slug: 'mariage',
        name: 'Camille & Sacha',
        joinCode: 'H7K2QM',
        status: 'live',
        settings: {
          theme: {
            accentHue: 345,
            fonts: 'serif',
            frame: 'square',
            ambiance: 'guinguette',
          },
        },
      }),
    )

    const response = await request(subject.app).get('/api/events/mariage/wall')

    expect(response.body.theme).toEqual({
      accentHue: 345,
      fonts: 'serif',
      frame: 'square',
      ambiance: 'guinguette',
      groundUrl: null,
    })
  })

  it('is structurally incapable of showing a photo the host has not published', async () => {
    // Not "filters them out" — the read model is `['published']`, a module constant in
    // the use case that no caller can widen. Pending, rejected and hidden photos exist
    // in this event and the wall is still empty.
    const { subject, photos } = world()
    photos.seed(
      aPhoto({ id: 'photo-3', eventId: WEDDING, status: 'pending' }),
      aPhoto({ id: 'photo-4', eventId: WEDDING, status: 'rejected' }),
      aPhoto({ id: 'photo-5', eventId: WEDDING, status: 'hidden' }),
    )

    const response = await request(subject.app).get('/api/events/mariage/wall')

    expect(response.status).toBe(200)
    expect(response.body.items).toEqual([])
  })

  it('never shows a published photo belonging to another event', async () => {
    const { subject, photos } = world()
    seedWall(photos)

    const response = await request(subject.app).get('/api/events/mariage/wall')

    // Asserted by exhaustion rather than by absence alone: a `not.toContain` also passes
    // on an empty wall, which would hide a read that returned nothing at all.
    expect(response.body.items).toEqual([
      expect.objectContaining({ id: 'photo-2' }),
      expect.objectContaining({ id: 'photo-1' }),
    ])
    expect(response.body.items).not.toContainEqual(expect.objectContaining({ id: 'photo-6' }))
  })

  it('credits the guest who sent each photo, which is what the upload page promised', async () => {
    // docs/API.md line 171 declares `"authorName": "Léa"` here, the upload page tells the
    // guest their photos appear under the name they gave, and the slide has a line for
    // it. The name is resolved by the use case — the controller performs no second read.
    const { subject, photos } = world()
    subject.guests.seed(
      aGuest({ id: 'guest-lea', eventId: WEDDING, displayName: 'Léa' }),
      aGuest({ id: 'guest-sacha', eventId: WEDDING, displayName: 'Sacha' }),
    )
    photos.seed(
      aPhoto({
        id: 'photo-1',
        eventId: WEDDING,
        status: 'published',
        createdAt: atPlus(1_000),
        caption: 'Les confettis',
        author: { kind: 'guest', id: 'guest-lea' },
      }),
      aPhoto({
        id: 'photo-2',
        eventId: WEDDING,
        status: 'published',
        createdAt: atPlus(2_000),
        author: { kind: 'guest', id: 'guest-sacha' },
      }),
    )

    const response = await request(subject.app).get('/api/events/mariage/wall')

    expect(response.body.items).toEqual([
      expect.objectContaining({ id: 'photo-2', authorName: 'Sacha' }),
      expect.objectContaining({ id: 'photo-1', caption: 'Les confettis', authorName: 'Léa' }),
    ])
  })

  it('sends an accented name across the wire exactly as it was typed', async () => {
    const { subject, photos } = world()
    subject.guests.seed(aGuest({ id: 'guest-zoe', eventId: WEDDING, displayName: 'Zoé Müller' }))
    photos.seed(
      aPhoto({
        id: 'photo-1',
        eventId: WEDDING,
        status: 'published',
        author: { kind: 'guest', id: 'guest-zoe' },
      }),
    )

    const response = await request(subject.app).get('/api/events/mariage/wall')

    expect(response.body.items[0].authorName).toBe('Zoé Müller')
  })

  it('sends null for an anonymous guest, so the wall shows no credit at all', async () => {
    // Not "Invité": the fallback is French UI copy and lives in web/src/lib/i18n/, and a
    // guest who declined to give a name has not asked to be labelled in front of a room.
    const { subject, photos } = world()
    subject.guests.seed(aGuest({ id: 'guest-timide', eventId: WEDDING, displayName: null }))
    photos.seed(
      aPhoto({
        id: 'photo-1',
        eventId: WEDDING,
        status: 'published',
        author: { kind: 'guest', id: 'guest-timide' },
      }),
    )

    const response = await request(subject.app).get('/api/events/mariage/wall')

    expect(response.body.items).toEqual([expect.objectContaining({ id: 'photo-1' })])
    expect(response.body.items[0].authorName).toBeNull()
  })

  it('marks the first photo a named guest has on the wall and no other', async () => {
    const { subject, photos } = world()
    subject.guests.seed(aGuest({ id: 'guest-lea', eventId: WEDDING, displayName: 'Léa' }))
    photos.seed(
      aPhoto({
        id: 'photo-1',
        eventId: WEDDING,
        status: 'published',
        createdAt: atPlus(1_000),
        author: { kind: 'guest', id: 'guest-lea' },
      }),
      aPhoto({
        id: 'photo-2',
        eventId: WEDDING,
        status: 'published',
        createdAt: atPlus(2_000),
        author: { kind: 'guest', id: 'guest-lea' },
      }),
    )

    const response = await request(subject.app).get('/api/events/mariage/wall')

    expect(
      response.body.items.map((item: { id: string; firstFromGuest: boolean }) => [
        item.id,
        item.firstFromGuest,
      ]),
    ).toEqual([
      ['photo-2', false],
      ['photo-1', true],
    ])
  })

  it('never puts another event guest name on this wall', async () => {
    // The wall is public and unauthenticated. A name lookup that was not event-scoped
    // would read one party's guest list onto another party's projector.
    const { subject, photos } = world()
    subject.guests.seed(aGuest({ id: 'guest-sam', eventId: GALA, displayName: 'Sam' }))
    photos.seed(
      aPhoto({
        id: 'photo-1',
        eventId: WEDDING,
        status: 'published',
        author: { kind: 'guest', id: 'guest-sam' },
      }),
    )

    const response = await request(subject.app).get('/api/events/mariage/wall')

    expect(response.body.items[0].authorName).toBeNull()
  })

  it('carries the name and nothing else about the guest who sent it', async () => {
    // A projector stands in a room of strangers. The first name is what the guest typed
    // for exactly this purpose; their id, their presence and their photo count are not.
    const { subject, photos } = world()
    subject.guests.seed(aGuest({ id: 'guest-lea', eventId: WEDDING, displayName: 'Léa' }))
    photos.seed(
      aPhoto({
        id: 'photo-1',
        eventId: WEDDING,
        status: 'published',
        author: { kind: 'guest', id: 'guest-lea' },
      }),
    )

    const response = await request(subject.app).get('/api/events/mariage/wall')

    expect(Object.keys(response.body.items[0]).sort()).toEqual([
      'authorName',
      'caption',
      'createdAt',
      'displayUrl',
      // The clip facet. It is on every wall item, `null` on a photograph, because the
      // projector has to decide between an `<img>` and a `<video>` before it renders —
      // and a key that is sometimes absent is a key every client tests for.
      'durationMs',
      // "Première photo de Léa": a boolean about the photograph, never the guest's id.
      'firstFromGuest',
      'height',
      'id',
      'kind',
      'thumbUrl',
      'videoUrl',
      'width',
    ])
  })

  it('tells the projector a live event still takes guests, so it keeps its invitation up', async () => {
    const { subject, photos } = world()
    seedWall(photos)

    const response = await request(subject.app).get('/api/events/mariage/wall')

    expect(response.body.acceptsGuests).toBe(true)
  })

  it('tells the projector a closed event takes no more guests, so it stops inviting the room', async () => {
    // The wall keeps playing after the host closes the evening, and a guest who scans the
    // QR still on it lands on "not open" (revue UX 30/10, MUR-3). The code and the link
    // stay on the response — only the answer to "may the room be invited" changes.
    const { subject, photos } = world()
    seedWall(photos)

    const response = await request(subject.app).get('/api/events/termine/wall')

    expect(response.status).toBe(200)
    expect(response.body.acceptsGuests).toBe(false)
  })

  it('still serves a closed event, because the projector is usually still on', async () => {
    const { subject, photos } = world()
    seedWall(photos)

    const response = await request(subject.app).get('/api/events/termine/wall')

    expect(response.status).toBe(200)
    expect(response.body.items).toEqual([expect.objectContaining({ id: 'photo-7' })])
  })

  it.each([
    { what: 'an archived event, which is out of the dashboard', slug: 'archive' },
    { what: 'a slug that exists nowhere', slug: 'pas-de-fete' },
    { what: 'a slug that is not even slug-shaped', slug: 'Mariage' },
  ])('answers an indistinguishable 404 for $what', async ({ slug }) => {
    const { subject, photos } = world()
    seedWall(photos)

    const response = await request(subject.app).get(`/api/events/${slug}/wall`)

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('event.notFound')
  })

  it('changes the revision when the playlist changes, and only then', async () => {
    // The projector compares revisions on every SSE signal to decide whether to redraw.
    // A revision that moved on an unrelated event is 1.0's wall jumping all evening.
    const { subject, photos } = world()
    seedWall(photos)

    const before = await request(subject.app).get('/api/events/mariage/wall')
    const unchanged = await request(subject.app).get('/api/events/mariage/wall')
    photos.seed(
      aPhoto({ id: 'photo-8', eventId: WEDDING, status: 'published', createdAt: atPlus(8_000) }),
    )
    const after = await request(subject.app).get('/api/events/mariage/wall')

    expect(unchanged.body.revision).toBe(before.body.revision)
    expect(after.body.revision).not.toBe(before.body.revision)
  })

  it('sends Cache-Control: no-store, because a cached playlist is a wall that stopped', async () => {
    const { subject, photos } = world()
    seedWall(photos)

    const response = await request(subject.app).get('/api/events/mariage/wall')

    expect(response.headers['cache-control']).toBe('no-store')
  })

  // Both flag states, because a config flag must not be what protects the room: the two
  // timings are one derived pair, and a query parameter that set either half would put
  // back 1.0's zoom snapping mid-slide. The projector's own test hooks are applied in the
  // browser (`useTimingOverrides`), so a Playwright run needs nothing from this response.
  it.each([
    { what: 'the server was never started with E2E_HOOKS', e2eHooks: false },
    { what: 'the server was started with E2E_HOOKS', e2eHooks: true },
  ])('lets no query string dictate the room timing, even when $what', async ({ e2eHooks }) => {
    const { subject, photos } = world({ e2eHooks })
    seedWall(photos)

    const response = await request(subject.app).get(
      '/api/events/mariage/wall?e2e_interval=250&e2e_transition=10000',
    )

    expect(response.status).toBe(200)
    expect(response.body.slideIntervalMs).toBe(8_000)
    expect(response.body.kenBurnsDurationMs).toBe(8_800)
  })

  // A layout is refused like any other parameter this contract does not have, valid
  // name or not: the layout a room sees belongs to the screen showing it. The display
  // URL's `?layout=` is read in the browser (`useLayoutParam`) and the host's `L` key
  // changes the same thing, so a layout reaching the API could only be the server
  // holding one client's view state for the length of a request.
  it.each([
    { what: 'a layout this build renders', query: 'layout=mosaic' },
    { what: 'a layout that does not exist', query: 'layout=neon' },
    { what: 'a timing value outside the parsed bounds', query: 'e2e_interval=1' },
    { what: 'a parameter this contract does not have', query: 'windowSize=9000' },
  ])('answers 400 request.invalid for $what', async ({ query }) => {
    const { subject, photos } = world({ e2eHooks: true })
    seedWall(photos)

    const response = await request(subject.app).get(`/api/events/mariage/wall?${query}`)

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('request.invalid')
  })
})

// -------------------------------------------------------------- presenter --

/** A fixture that throws rather than a `Result` to narrow: a bad fixture is a bad test. */
const playlistOf = (photos: readonly Photo[]): Playlist => {
  const built = buildPlaylist(
    photos.map((photo) => ({ id: photo.id, createdAt: photo.createdAt })),
    { windowSize: 200, freshFirst: true },
  )
  if (!built.ok) throw new Error(`fixture rejected by the domain (${built.error.code})`)
  return built.value
}

/**
 * The wall of a disposable-camera evening (spec 23), through the route: **nothing of the guests'
 * photographs leaves the box before the hour**, neither a photograph, nor an identifier, nor a
 * count of the evening, and the usual wall from the instant of it. The guests' feed
 * (`/e/:slug/photos`) is the wall's own read, so an empty wall is an empty feed.
 */
describe('GET /api/events/:eventSlug/wall, the reveal gate (spec 23)', () => {
  const HOUR = 3_600_000
  const withReveal = (
    w: ReturnType<typeof world>,
    reveal: { enabled: boolean; at?: Date | null; film?: boolean },
    wall: object = {},
  ): void => {
    w.subject.events.seed(
      anEvent({
        id: WEDDING,
        slug: 'mariage',
        name: 'Camille & Sacha',
        joinCode: 'H7K2QM',
        status: 'live',
        settings: { reveal, wall },
      }),
    )
  }
  const get = (w: ReturnType<typeof world>) =>
    request(w.subject.app).get('/api/events/mariage/wall')

  it('serves no photograph and no identifier before the hour, whatever the event holds', async () => {
    const w = world()
    seedWall(w.photos)
    withReveal(w, { enabled: true, at: new Date(AT.getTime() + HOUR) })

    const response = await get(w)

    expect(response.status).toBe(200)
    expect(response.body.items).toEqual([])
    const wire = JSON.stringify(response.body)
    // The wedding's own photographs, published or not, and the other events': none is named.
    for (const id of [
      'photo-1',
      'photo-2',
      'photo-3',
      'photo-4',
      'photo-5',
      'photo-6',
      'photo-7',
    ]) {
      expect(wire).not.toContain(id)
    }
    expect(wire).not.toContain('/photos/')
  })

  it('carries the one reveal block: the hour, the server’s clock, the film look and how many wait', async () => {
    const w = world()
    seedWall(w.photos)
    const at = new Date(AT.getTime() + HOUR)
    withReveal(w, { enabled: true, at, film: true })

    const response = await get(w)

    expect(response.body.reveal).toEqual({
      enabled: true,
      revealed: false,
      atMs: at.getTime(),
      serverNowMs: AT.getTime(),
      film: true,
      // Two published photographs of this event: the pending, rejected, hidden and other events' are not counted.
      readyCount: 2,
    })
  })

  it('keeps the souvenir counter and the new-photo signal silent before the hour', async () => {
    const w = world()
    seedWall(w.photos)
    withReveal(
      w,
      { enabled: true, at: null },
      { souvenirCounter: true, newPhotoSignal: true, soundEnabled: true },
    )

    const response = await get(w)

    // `null` is "no switch needs it": the counter shows nothing and the arrival detector has no
    // total to compare, so a photograph sent in the dark announces nothing (specs 11 and 12).
    expect(response.body.souvenirCount).toBeNull()
    expect(response.body.souvenirCounter).toBe(true)
    expect(response.body.newPhotoSignal).toBe(true)
  })

  it('serves the published photographs at the instant of the hour, and says nothing waits', async () => {
    const w = world()
    seedWall(w.photos)
    withReveal(w, { enabled: true, at: new Date(AT.getTime() + HOUR) })
    expect((await get(w)).body.items).toEqual([])

    w.subject.clock.advance(HOUR)
    const response = await get(w)

    expect(response.body.items.map((item: { id: string }) => item.id)).toEqual([
      'photo-2',
      'photo-1',
    ])
    expect(response.body.reveal).toMatchObject({ revealed: true, readyCount: null })
  })

  it('never lets another event’s identifiers through, before or after the hour', async () => {
    const w = world()
    seedWall(w.photos)
    withReveal(w, { enabled: true, at: new Date(AT.getTime() + HOUR) })

    const before = JSON.stringify((await get(w)).body)
    w.subject.clock.advance(HOUR)
    const after = JSON.stringify((await get(w)).body)

    for (const wire of [before, after]) {
      expect(wire).not.toContain('photo-6')
      expect(wire).not.toContain('photo-7')
    }
  })

  it('is the wall it always was for an event that never chose the mode', async () => {
    const w = world()
    seedWall(w.photos)

    const response = await get(w)

    expect(response.body.items).toHaveLength(2)
    expect(response.body.reveal).toEqual({
      enabled: false,
      revealed: true,
      atMs: null,
      serverNowMs: AT.getTime(),
      film: false,
      readyCount: null,
    })
  })

  it('does not mark a stored film look as on when the mode is off', async () => {
    const w = world()
    withReveal(w, { enabled: false, film: true })

    expect((await get(w)).body.reveal.film).toBe(false)
  })
})

describe('GET /api/events/:eventSlug/wall, the remote control (spec 40)', () => {
  const HOUR = 3_600_000
  const get = (w: ReturnType<typeof world>, slug = 'mariage') =>
    request(w.subject.app).get(`/api/events/${slug}/wall`)

  it('says nothing is held for an event with no order: paused false, no featuring, QR shown', async () => {
    const w = world()

    const response = await get(w)

    expect(response.status).toBe(200)
    expect(response.body.remote).toEqual({
      paused: false,
      featured: null,
      qrHiddenUntil: null,
      moment: null,
    })
  })

  it('serves the pause, the featured photograph and the QR deadline, as ISO instants, and nothing else', async () => {
    const w = world()
    seedWall(w.photos)
    w.wallRemote.seed(asEventId(WEDDING), {
      pausedAtMs: AT.getTime(),
      featured: { photoId: asPhotoId('photo-1'), untilMs: AT.getTime() + 30_000 },
      qrHiddenUntilMs: AT.getTime() + 600_000,
      moment: null,
    })

    const response = await get(w)

    expect(response.body.remote).toEqual({
      paused: true,
      featured: { photoId: 'photo-1', until: new Date(AT.getTime() + 30_000).toISOString() },
      qrHiddenUntil: new Date(AT.getTime() + 600_000).toISOString(),
      moment: null,
    })
    // The wall is told whether the ambiance's moment may play (on by default).
    expect(response.body.momentEnabled).toBe(true)
    // The room is told no moment a moderator acted, nor who.
    expect(Object.keys(response.body.remote).sort()).toEqual([
      'featured',
      'moment',
      'paused',
      'qrHiddenUntil',
    ])
  })

  it.each(['photo-3', 'photo-4', 'photo-5', 'photo-ghost'])(
    'omits a featuring whose photograph is not on the wall: %s',
    async (id) => {
      const w = world()
      seedWall(w.photos)
      w.wallRemote.seed(asEventId(WEDDING), {
        pausedAtMs: null,
        featured: { photoId: asPhotoId(id), untilMs: AT.getTime() + 30_000 },
        qrHiddenUntilMs: null,
        moment: null,
      })

      expect((await get(w)).body.remote.featured).toBeNull()
    },
  )

  it('omits a featuring while the reveal is still ahead, and serves it after', async () => {
    const w = world()
    seedWall(w.photos)
    w.subject.events.seed(
      anEvent({
        id: WEDDING,
        slug: 'mariage',
        joinCode: 'H7K2QM',
        status: 'live',
        settings: { reveal: { enabled: true, at: new Date(AT.getTime() + HOUR) } },
      }),
    )
    w.wallRemote.seed(asEventId(WEDDING), {
      pausedAtMs: null,
      featured: { photoId: asPhotoId('photo-1'), untilMs: AT.getTime() + 2 * HOUR },
      qrHiddenUntilMs: null,
      moment: null,
    })

    expect((await get(w)).body.remote.featured).toBeNull()
  })

  it('serves an idle remote for a closed wall even if a row is left behind', async () => {
    const w = world()
    w.wallRemote.seed(asEventId(CLOSED), {
      pausedAtMs: AT.getTime(),
      featured: null,
      qrHiddenUntilMs: null,
      moment: null,
    })

    const response = await get(w, 'termine')

    expect(response.body.remote).toEqual({
      paused: false,
      featured: null,
      qrHiddenUntil: null,
      moment: null,
    })
  })
})

describe('toWallResponseDto', () => {
  it('drops a playlist entry with no photo behind it rather than emitting a hole', () => {
    // Unreachable through the use case, which builds both from one read — but the
    // projector renders whatever this array holds, and one slide short beats a slide
    // with no image and no dimensions.
    const shown = aPhoto({ id: 'photo-1', status: 'published', createdAt: atPlus(1_000) })
    const vanished = aPhoto({ id: 'photo-2', status: 'published', createdAt: atPlus(2_000) })
    const view: WallPlaylistView = {
      event: anEvent({ slug: 'mariage' }),
      preparation: false,
      playlist: playlistOf([shown, vanished]),
      photos: [shown],
      authorNames: new Map(),
      firstFromGuest: new Set(),
      slideIntervalMs: 8_000,
      kenBurnsDurationMs: 8_800,
      layout: 'spotlight',
      layoutChosen: false,
      joinCard: { visible: true, scale: 1, placement: 'bottom-end', qrOnly: false },
      layoutSpec: wallLayoutSpec('spotlight'),
      mixed: null,
      missions: [],
      guestbook: null,
      challenge: null,
      announcements: null,
      remote: { paused: false, featured: null, qrHidden: false, moment: null },
      serverNowMs: 0,
      souvenirCount: null,
      readyCount: null,
      souvenirCounter: false,
      newPhotoSignal: false,
    }

    const dto = toWallResponseDto(view, presenter)

    expect(dto.items.map((item) => item.id)).toEqual(['photo-1'])
  })

  it('builds the projector’s join link from PUBLIC_URL, never from the screen’s own address', () => {
    // The QR on the wall is the one a guest's phone acts on, so the link inside it has to
    // be the address that phone can reach — not the address this projector was opened on.
    // Built in the browser from `window.location.origin`, it pointed at the venue's LAN
    // name on a proxied deployment and at plain `http` behind a TLS terminator, which is
    // trap 1 with a different mismatch.
    const shown = aPhoto({ id: 'photo-1', status: 'published', createdAt: atPlus(1_000) })
    const view: WallPlaylistView = {
      event: anEvent({ slug: 'mariage', joinCode: 'H7K2QM' }),
      preparation: false,
      playlist: playlistOf([shown]),
      photos: [shown],
      authorNames: new Map(),
      firstFromGuest: new Set(),
      slideIntervalMs: 8_000,
      kenBurnsDurationMs: 8_800,
      layout: 'spotlight',
      layoutChosen: false,
      joinCard: { visible: true, scale: 1, placement: 'bottom-end', qrOnly: false },
      layoutSpec: wallLayoutSpec('spotlight'),
      mixed: null,
      missions: [],
      guestbook: null,
      challenge: null,
      announcements: null,
      remote: { paused: false, featured: null, qrHidden: false, moment: null },
      serverNowMs: 0,
      souvenirCount: null,
      readyCount: null,
      souvenirCounter: false,
      newPhotoSignal: false,
    }

    const dto = toWallResponseDto(view, { ...presenter, publicUrl: 'https://photos.example.com' })

    expect(dto.joinUrl).toBe('https://photos.example.com/join/H7K2QM')
    // And the two halves of the invitation agree: the characters the room reads out and
    // the link the QR encodes come from one value.
    expect(dto.joinUrl?.endsWith(`/join/${dto.joinCode}`)).toBe(true)
  })
})

describe('GET /api/events/:eventSlug/wall — the mission panel', () => {
  it('sends an empty list for an event whose host set no prompts', async () => {
    // What keeps every wall that does not use this feature exactly the wall it was,
    // including the committed visual baselines.
    const { subject } = world()

    const response = await request(subject.app).get('/api/events/mariage/wall')

    expect(response.status).toBe(200)
    expect(response.body.missions).toEqual([])
  })

  it('sends the prompts with what the room has answered, and no more', async () => {
    const { subject, photos, missions } = world()
    missions.seed(aMission({ id: 'm1', eventId: WEDDING, prompt: 'un selfie', scope: 'guest' }))
    photos.seed(
      aPhoto({
        id: 'photo-1',
        eventId: WEDDING,
        status: 'published',
        missionId: 'm1',
        author: { kind: 'guest', id: 'guest-lea' },
      }),
    )

    const response = await request(subject.app).get('/api/events/mariage/wall')

    expect(response.body.missions).toEqual([
      { id: 'm1', prompt: 'un selfie', scope: 'guest', achieved: true, completedByGuests: 1 },
    ])
  })

  it('leaves a prompt unanswered while its only photograph is still pending', async () => {
    const { subject, photos, missions } = world()
    missions.seed(aMission({ id: 'm1', eventId: WEDDING }))
    photos.seed(aPhoto({ id: 'photo-1', eventId: WEDDING, status: 'pending', missionId: 'm1' }))

    const response = await request(subject.app).get('/api/events/mariage/wall')

    expect(response.body.missions[0]).toMatchObject({ achieved: false, completedByGuests: 0 })
  })

  it('sends the published guestbook messages to the wall, and no guest id with them', async () => {
    const { subject, guestbook } = world()
    guestbook.seed(
      aGuestbookEntry({ id: 'e-pending', eventId: WEDDING, moderation: 'manual' }),
      aGuestbookEntry({ id: 'e-shown', eventId: WEDDING, text: 'Bravo', moderation: 'auto' }),
      aGuestbookEntry({ id: 'e-other', eventId: GALA, moderation: 'auto' }),
    )

    const response = await request(subject.app).get('/api/events/mariage/wall')

    expect(response.body.guestbook.everyNth).toBe(6)
    expect(response.body.guestbook.messages).toEqual([
      { id: 'e-shown', text: 'Bravo', authorName: null, displayMs: 6300 },
    ])
    expect(JSON.stringify(response.body.guestbook)).not.toContain('guest-1')
  })

  it('leaves the guestbook field out when nothing is published', async () => {
    const { subject, guestbook } = world()
    guestbook.seed(aGuestbookEntry({ eventId: WEDDING, moderation: 'manual' }))

    const response = await request(subject.app).get('/api/events/mariage/wall')

    expect(response.body).not.toHaveProperty('guestbook')
  })

  it('never sends another event"s prompts to this wall', async () => {
    const { subject, missions } = world()
    missions.seed(aMission({ id: 'm-gala', eventId: GALA, prompt: 'le discours' }))

    const response = await request(subject.app).get('/api/events/mariage/wall')

    expect(response.body.missions).toEqual([])
  })
})

describe('the rehearsal’s public surface (spec 38)', () => {
  const openRehearsal = async (subject: Harness): Promise<void> => {
    subject.preparation.withEvents(asEventId(DRAFT))
    await subject.preparation.startTestSession(
      asEventId(DRAFT),
      'digest',
      new Date(AT.getTime() + 20 * 60_000),
    )
  }

  it('serves a draft’s wall in preparation mode: a flag, the rehearsal’s photograph alone, no mission, and the join code of the welcome wall (spec 54, 1.1)', async () => {
    const { subject, photos } = world()
    await openRehearsal(subject)
    photos.seed(
      aPhoto({ id: 'real', eventId: DRAFT, status: 'published', createdAt: atPlus(1_000) }),
      aPhoto({
        id: 'test',
        eventId: DRAFT,
        status: 'published',
        isTest: true,
        createdAt: atPlus(2_000),
      }),
    )

    const response = await request(subject.app)
      .get('/api/events/brouillon/wall')
      .query({ audience: 'room' })

    expect(response.status).toBe(200)
    expect(response.body.preparation).toBe(true)
    expect(response.body.joinCode).toBe('D3M41N')
    expect(response.body.joinUrl).toBe(`${presenter.publicUrl}/join/D3M41N`)
    expect(response.body.items.map((item: { id: string }) => item.id)).toEqual(['test'])
    expect(response.body.missions).toEqual([])
    expect(response.body.acceptsGuests).toBe(false)
  })

  it('does not flag a live wall, and shows its room the rehearsal’s photograph among the rest', async () => {
    const { subject, photos } = world()
    photos.seed(
      aPhoto({ id: 'real', eventId: WEDDING, status: 'published', createdAt: atPlus(1_000) }),
      aPhoto({
        id: 'test',
        eventId: WEDDING,
        status: 'published',
        isTest: true,
        createdAt: atPlus(2_000),
      }),
    )

    const response = await request(subject.app)
      .get('/api/events/mariage/wall')
      .query({ audience: 'room' })

    expect(response.body.preparation).toBeUndefined()
    expect(response.body.joinCode).toBe('H7K2QM')
    expect(response.body.items.map((item: { id: string }) => item.id).sort()).toEqual([
      'real',
      'test',
    ])
  })

  it('keeps the rehearsal out of a feed that says nothing about who reads: the guest’s is the default', async () => {
    const { subject, photos } = world()
    photos.seed(
      aPhoto({ id: 'real', eventId: WEDDING, status: 'published', createdAt: atPlus(1_000) }),
      aPhoto({
        id: 'test',
        eventId: WEDDING,
        status: 'published',
        isTest: true,
        createdAt: atPlus(2_000),
      }),
    )

    const response = await request(subject.app).get('/api/events/mariage/wall')

    expect(response.body.items.map((item: { id: string }) => item.id)).toEqual(['real'])
  })

  it('answers a draft with no rehearsal open as an unknown event, even to the room', async () => {
    const { subject } = world()

    const response = await request(subject.app)
      .get('/api/events/brouillon/wall')
      .query({ audience: 'room' })

    expect([response.status, response.body.error.code]).toEqual([404, 'event.notFound'])
  })

  it('refuses a draft to a guest’s feed, as it always did', async () => {
    const { subject } = world()

    const response = await request(subject.app)
      .get('/api/events/brouillon/wall')
      .query({ audience: 'guests' })

    expect([response.status, response.body.error.code]).toEqual([404, 'event.notFound'])
  })

  it('refuses an audience that is neither, with the strict query’s own 400', async () => {
    const { subject } = world()

    const response = await request(subject.app)
      .get('/api/events/mariage/wall')
      .query({ audience: 'everyone' })

    expect(response.status).toBe(400)
  })

  it('refuses a rehearsal’s key longer than any this box mints, on the lookup and on the join', async () => {
    const { subject } = world()
    const long = 'x'.repeat(129)

    const lookup = await request(subject.app).get('/api/join/H7K2QM').query({ testToken: long })
    const join = await request(subject.app)
      .post('/api/join')
      .send({ joinCode: 'H7K2QM', testToken: long })

    expect([lookup.status, join.status]).toEqual([400, 400])
  })

  it('answers a bad key on a draft exactly as an unknown code, on the lookup and on the join', async () => {
    const { subject } = world()

    const lookup = await request(subject.app).get('/api/join/D3M41N').query({ testToken: 'a-key' })
    const join = await request(subject.app)
      .post('/api/join')
      .send({ joinCode: 'D3M41N', testToken: 'a-key' })
    const unknown = await request(subject.app)
      .post('/api/join')
      .send({ joinCode: 'ZZZZZZ', testToken: 'a-key' })

    expect([lookup.status, join.status, unknown.status]).toEqual([404, 404, 404])
    expect(join.body).toEqual(unknown.body)
  })

  it('answers a bad key on a live event as a link that is gone, 410', async () => {
    const { subject } = world()

    const response = await request(subject.app)
      .get('/api/join/H7K2QM')
      .query({ testToken: 'a-key' })

    expect([response.status, response.body.error.code]).toEqual([
      410,
      'preparation.testTokenInvalid',
    ])
  })
})

describe('the printed start on the public surfaces (spec 42)', () => {
  // `startsAt` is what a guest screen dates the evening with, so it is told **only when the host
  // gave one**: a key left out, never `null` and never an empty string, which a screen would
  // render as an empty date. The venue is not here at all: it is the invitation's own.
  const STARTS_AT = new Date('2026-12-12T18:30:00.000Z')

  const dated = (): World => {
    const w = world()
    w.subject.events.seed(
      anEvent({
        id: WEDDING,
        slug: 'mariage',
        name: 'Camille & Sacha',
        joinCode: 'H7K2QM',
        status: 'live',
        startsAt: STARTS_AT,
      }),
    )
    return w
  }

  it('tells the join response the event start as an ISO instant when the host gave one', async () => {
    const { subject } = dated()

    const response = await request(subject.app)
      .post('/api/join')
      .send({ joinCode: 'H7K2QM', displayName: 'Léa' })

    expect(response.body.event.startsAt).toBe('2026-12-12T18:30:00.000Z')
  })

  it('leaves startsAt out of the join response when the host gave none', async () => {
    const { subject } = world()

    const response = await request(subject.app)
      .post('/api/join')
      .send({ joinCode: 'H7K2QM', displayName: 'Léa' })

    expect(response.body.event).not.toHaveProperty('startsAt')
    expect(JSON.stringify(response.body)).not.toContain('startsAt')
  })

  it('tells the wall the event start when the host gave one, and leaves it out otherwise', async () => {
    const withDate = dated()
    const without = world()

    const set = await request(withDate.subject.app).get('/api/events/mariage/wall')
    const unset = await request(without.subject.app).get('/api/events/mariage/wall')

    expect(set.body.event).toEqual({
      slug: 'mariage',
      name: 'Camille & Sacha',
      startsAt: '2026-12-12T18:30:00.000Z',
      timeZone: 'Europe/Paris',
    })
    expect(unset.body.event).toEqual({ slug: 'mariage', name: 'Camille & Sacha' })
  })
})
