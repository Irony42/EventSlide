import { describe, expect, it } from 'vitest'
import { Event } from '../../../domain/events/event'
import { asGuestId, asPhotoId } from '../../../domain/shared/ids'
import { Slug } from '../../../domain/shared/slug'
import {
  AT,
  aGuest,
  aGuestbookEntry,
  aMission,
  anEvent,
  aPhoto,
  atPlus,
} from '../../testing/builders'
import { CapturingLogger } from '../../testing/capturingLogger'
import { FakeAnnouncementRepository } from '../../testing/fakeAnnouncementRepository'
import { FakeWallRemoteRepository } from '../../testing/fakeWallRemoteRepository'
import { FakeChallengeRepository } from '../../testing/fakeChallengeRepository'
import { FakeClientRepository } from '../../testing/fakeClientRepository'
import { FakeEventRepository } from '../../testing/fakeEventRepository'
import { FakeGuestbookRepository } from '../../testing/fakeGuestbookRepository'
import { FakeClipJobRepository } from '../../testing/fakeClipJobRepository'
import { FakeGuestbookVoiceRepository } from '../../testing/fakeGuestbookVoiceRepository'
import { FakeGuestTokenService } from '../../testing/fakeGuestTokenService'
import { FakeReactionRepository } from '../../testing/fakeReactionRepository'
import { FakeMissionRepository } from '../../testing/fakeMissionRepository'
import { InMemoryMediaStore } from '../../testing/inMemoryMediaStore'
import { OWNER, REHEARSAL_EVENT, digestOf, rehearsalScene } from '../../testing/rehearsalScene'
import { makeApplyEventSchedules } from '../events/applyEventSchedules'
import { makeChangeEventStatus } from '../events/changeEventStatus'
import { makeAuthenticateGuest } from '../guests/authenticateGuest'
import { makeEraseGuestContribution } from '../guests/eraseGuestContribution'
import { makeGetModerationQueue } from '../moderation/getModerationQueue'
import { makeModeratePhoto } from '../moderation/moderatePhoto'
import { makeModeratePhotosBulk } from '../moderation/moderatePhotosBulk'
import { makeGetPhotoMedia } from '../photos/getPhotoMedia'
import { makeGetWallPlaylist } from '../slideshow/getWallPlaylist'

/**
 * The readers on the closed list (spec 38, ADR 0022, section 5.2), one by one: what each does with the
 * rehearsal's photograph and guest, and what it keeps from everything else. The wall, the queue, the
 * media, the guest's own identity, the guest's erasure, and the two moves of an event's status.
 */

const SLUG = Slug.create('camille-et-sacha')
if (!SLUG.ok) throw new Error('fixture')

const HOST = { kind: 'host', userId: OWNER } as const

describe('authenticateGuest: the rehearsal’s guest', () => {
  const setup = async (status: 'draft' | 'live' | 'closed' = 'draft') => {
    const s = await rehearsalScene({ status })
    const made = await s.seedRehearsal()
    s.guests.seed(aGuest({ id: 'guest-real', eventId: 'evt-wedding' }))
    const tokens = new FakeGuestTokenService()
    const authenticate = makeAuthenticateGuest({
      events: s.events,
      guests: s.guests,
      tokens,
      clock: s.clock,
      logger: new CapturingLogger(),
    })
    const tokenOf = (id: string) =>
      tokens.issue({ eventId: REHEARSAL_EVENT, guestId: asGuestId(id), issuedAt: AT })
    return { s, made, authenticate, tokenOf }
  }

  it('is known to the upload, and only to the upload', async () => {
    const { made, authenticate, tokenOf } = await setup()
    const token = tokenOf(made.guestId)

    const elsewhere = await authenticate({ token, eventSlug: 'camille-et-sacha' })
    const upload = await authenticate({ token, eventSlug: 'camille-et-sacha', allowTest: true })

    expect(!elsewhere.ok && [elsewhere.error.kind, elsewhere.error.code]).toEqual([
      'unauthenticated',
      'guestToken.malformed',
    ])
    expect(upload.ok && upload.value.guest.isTest).toBe(true)
  })

  it('leaves a real guest known everywhere, with or without the option', async () => {
    const { authenticate, tokenOf } = await setup()
    const token = tokenOf('guest-real')

    expect((await authenticate({ token, eventSlug: 'camille-et-sacha' })).ok).toBe(true)
    expect((await authenticate({ token, eventSlug: 'camille-et-sacha', allowTest: true })).ok).toBe(
      true,
    )
  })

  it('knows the rehearsal’s guest no longer once the event stopped accepting a rehearsal', async () => {
    const { authenticate, tokenOf, made, s } = await setup('draft')
    await s.events.setTakenDown(REHEARSAL_EVENT, AT)

    const result = await authenticate({
      token: tokenOf(made.guestId),
      eventSlug: 'camille-et-sacha',
      allowTest: true,
    })

    expect(!result.ok && result.error.code).toBe('event.notFound')
  })

  it('answers a closed event’s rehearsal guest as an event that is not there', async () => {
    const { authenticate, tokenOf, made } = await setup('closed')

    const result = await authenticate({
      token: tokenOf(made.guestId),
      eventSlug: 'camille-et-sacha',
      allowTest: true,
    })

    expect(!result.ok && result.error.code).toBe('event.notFound')
  })
})

describe('the host’s decision on the rehearsal’s photograph, and its queue', () => {
  const setup = async (status: 'draft' | 'live' = 'draft') => {
    const s = await rehearsalScene({ status })
    const made = await s.seedRehearsal(REHEARSAL_EVENT, { status: 'pending' })
    s.guests.seed(aGuest({ id: 'guest-real', eventId: 'evt-wedding' }))
    s.photos.seed(
      aPhoto({
        id: 'real',
        eventId: 'evt-wedding',
        author: { kind: 'guest', id: 'guest-real' },
        status: 'pending',
        contentHash: digestOf('c').value,
      }),
    )
    s.bus.clear()
    const deps = {
      events: s.events,
      photos: s.photos,
      memberships: s.memberships,
      bus: s.bus,
      clock: s.clock,
    }
    return {
      s,
      made,
      moderate: makeModeratePhoto(deps),
      bulk: makeModeratePhotosBulk(deps),
      queue: makeGetModerationQueue({
        events: s.events,
        photos: s.photos,
        guests: s.guests,
        memberships: s.memberships,
      }),
    }
  }

  it('shows the photograph in the queue, marked, and counts it nowhere', async () => {
    const { queue } = await setup('live')

    const view = await queue({
      eventId: REHEARSAL_EVENT,
      filter: 'all',
      order: null,
      limit: null,
      actor: HOST,
    })

    expect(view.ok && [...view.value.items.map((item) => [item.id, item.isTest])].sort()).toEqual([
      ['photo-test-evt-wedding', true],
      ['real', false],
    ])
    expect(view.ok && view.value.pendingCount).toBe(1)
  })

  it('credits the rehearsal’s photograph to nobody', async () => {
    const { queue } = await setup()

    const view = await queue({
      eventId: REHEARSAL_EVENT,
      filter: 'all',
      order: null,
      limit: null,
      actor: HOST,
    })

    expect(view.ok && view.value.items.find((item) => item.isTest)?.authorName).toBeNull()
  })

  it('lets the host publish it, and announces the rehearsal’s fact and no photograph moderated', async () => {
    const { s, made, moderate } = await setup()

    const result = await moderate({
      eventId: REHEARSAL_EVENT,
      photoId: asPhotoId(made.photoId),
      decision: 'publish',
      actor: HOST,
    })

    expect(result.ok && result.value.status).toBe('published')
    expect(s.bus.published).toEqual([{ type: 'preparation.testChanged', eventId: REHEARSAL_EVENT }])
  })

  it('lets the host refuse it, and the rehearsal reads it as refused', async () => {
    const { s, made, moderate } = await setup()

    await moderate({
      eventId: REHEARSAL_EVENT,
      photoId: asPhotoId(made.photoId),
      decision: 'reject',
      actor: HOST,
    })

    expect(
      (await s.photos.findById(REHEARSAL_EVENT, asPhotoId(made.photoId), { includeTest: true }))
        ?.status,
    ).toBe('rejected')
  })

  it('announces a real photograph exactly as before', async () => {
    const { s, moderate } = await setup()

    await moderate({
      eventId: REHEARSAL_EVENT,
      photoId: asPhotoId('real'),
      decision: 'publish',
      actor: HOST,
    })

    expect(s.bus.published).toEqual([
      { type: 'photo.moderated', eventId: REHEARSAL_EVENT, photoId: 'real', status: 'published' },
    ])
  })

  it('decides it in bulk too, with its own announcement beside the real ones', async () => {
    const { s, made, bulk } = await setup()

    const result = await bulk({
      eventId: REHEARSAL_EVENT,
      photoIds: [asPhotoId(made.photoId), asPhotoId('real')],
      decision: 'publish',
      actor: HOST,
    })

    expect(result.ok && [...result.value.applied].sort()).toEqual([
      'photo-test-evt-wedding',
      'real',
    ])
    expect(s.bus.published.map((event) => event.type).sort()).toEqual([
      'photo.moderated',
      'preparation.testChanged',
    ])
  })

  it('is not decided by a guest, whoever they are', async () => {
    const { made, moderate } = await setup()

    const result = await moderate({
      eventId: REHEARSAL_EVENT,
      photoId: asPhotoId(made.photoId),
      decision: 'publish',
      actor: { kind: 'guest', guestId: asGuestId(made.guestId) },
    })

    expect(!result.ok && result.error.code).toBe('auth.forbidden')
  })
})

describe('getWallPlaylist: the rehearsal', () => {
  const setup = async (
    status: 'draft' | 'live' = 'draft',
    photoStatus: 'pending' | 'published' = 'published',
  ) => {
    const s = await rehearsalScene({
      status,
      slug: 'camille-et-sacha',
      settings: { allowGuestbook: true, guestbookOnWall: true },
    })
    const made = await s.seedRehearsal(REHEARSAL_EVENT, { status: photoStatus })
    const missions = new FakeMissionRepository(s.photos).seed(
      aMission({ id: 'mission-1', eventId: 'evt-wedding', prompt: 'Le gâteau' }),
    )
    const guestbook = new FakeGuestbookRepository().seed(
      aGuestbookEntry({ id: 'entry-1', eventId: 'evt-wedding', moderation: 'auto' }),
    )
    s.guests.seed(aGuest({ id: 'guest-real', eventId: 'evt-wedding' }))
    s.photos.seed(
      aPhoto({
        id: 'real',
        eventId: 'evt-wedding',
        author: { kind: 'guest', id: 'guest-real' },
        status: 'published',
        contentHash: digestOf('c').value,
        createdAt: atPlus(500),
      }),
    )
    const wall = makeGetWallPlaylist({
      events: s.events,
      photos: s.photos,
      guests: s.guests,
      missions,
      guestbook,
      challenges: new FakeChallengeRepository(s.photos),
      announcements: new FakeAnnouncementRepository(),
      wallRemote: new FakeWallRemoteRepository(),
      clock: s.clock,
      preparation: s.preparation,
    })
    const ask = (audience?: 'room' | 'guests') =>
      wall({
        slug: SLUG.value,
        layout: null,
        slideIntervalMs: null,
        windowSize: null,
        ...(audience === undefined ? {} : { audience }),
      })
    return { s, made, ask }
  }

  it('serves a draft in preparation mode: the rehearsal’s photograph alone, and nothing of the evening', async () => {
    const { ask, made } = await setup('draft')

    const view = await ask('room')

    expect(view.ok && view.value.preparation).toBe(true)
    expect(view.ok && view.value.playlist.items).toEqual([made.photoId])
    // The host's prompt and the guests' messages are the evening's, not the rehearsal's.
    expect(view.ok && [view.value.missions, view.value.guestbook, view.value.challenge]).toEqual([
      [],
      null,
      null,
    ])
    expect(
      view.ok && [view.value.announcements, view.value.souvenirCount, view.value.readyCount],
    ).toEqual([null, null, null])
  })

  it('shows the room a live evening’s wall with the rehearsal’s photograph among the rest', async () => {
    const { ask } = await setup('live')

    const view = await ask('room')

    expect(view.ok && view.value.preparation).toBe(false)
    // The control of the draft's blanking: the same wall, live, carries the prompt and the message.
    expect(view.ok && view.value.missions).toHaveLength(1)
    expect(view.ok && view.value.guestbook).not.toBeNull()
    expect(view.ok && [...view.value.playlist.items].sort()).toEqual([
      'photo-test-evt-wedding',
      'real',
    ])
  })

  it('never shows a guest’s feed the rehearsal, and never serves it a draft', async () => {
    const live = await setup('live')
    const liveView = await live.ask('guests')
    expect(liveView.ok && liveView.value.playlist.items).toEqual(['real'])

    const draft = await setup('draft')
    const draftView = await draft.ask('guests')
    expect(!draftView.ok && draftView.error.code).toBe('event.notFound')
  })

  it('shows nothing of a rehearsal photograph that nobody has published', async () => {
    const { ask } = await setup('draft', 'pending')

    const view = await ask('room')

    expect(view.ok && view.value.playlist.items).toEqual([])
  })

  it('records the wall serving the photograph, once per photograph', async () => {
    const { s, ask } = await setup('draft')

    await ask('room')
    const first = (await s.preparation.find(REHEARSAL_EVENT)).testWallServedAt
    s.clock.advance(60_000)
    await ask('room')

    expect(first).toEqual(AT)
    expect((await s.preparation.find(REHEARSAL_EVENT)).testWallServedAt).toEqual(AT)
  })

  it('records nothing when it serves no rehearsal photograph, nor for a guest’s feed', async () => {
    const pending = await setup('draft', 'pending')
    await pending.ask('room')
    expect((await pending.s.preparation.find(REHEARSAL_EVENT)).testWallServedAt).toBeNull()

    const live = await setup('live')
    await live.ask('guests')
    expect((await live.s.preparation.find(REHEARSAL_EVENT)).testWallServedAt).toBeNull()
  })

  it('serves a draft to nobody when its client is suspended, or the operator took it down', async () => {
    const suspended = await setup('draft')
    suspended.s.events.seed(
      Event.restore({
        ...anEvent({ id: 'evt-wedding', slug: 'camille-et-sacha', status: 'draft' }).toProps(),
        clientSuspendedAt: AT,
      }),
    )
    const refused = await suspended.ask('room')
    expect(!refused.ok && refused.error.code).toBe('event.notFound')

    const gone = await setup('draft')
    await gone.s.events.setTakenDown(REHEARSAL_EVENT, AT)
    const hidden = await gone.ask('room')
    expect(!hidden.ok && hidden.error.code).toBe('event.notFound')
  })

  it('still refuses a closed-then-archived event to the room', async () => {
    const { s, ask } = await setup('live')
    s.events.seed(anEvent({ id: 'evt-wedding', slug: 'camille-et-sacha', status: 'archived' }))

    const view = await ask('room')

    expect(!view.ok && view.error.code).toBe('event.notFound')
  })
})

describe('getPhotoMedia: the wall’s bytes', () => {
  const setup = async (status: 'draft' | 'live', settings = {}) => {
    const s = await rehearsalScene({ status, settings })
    const made = await s.seedRehearsal()
    const realHash = digestOf('c')
    s.photos.seed(
      aPhoto({
        id: 'real',
        eventId: 'evt-wedding',
        author: { kind: 'guest', id: 'guest-real' },
        status: 'published',
        contentHash: realHash.value,
      }),
    )
    const media = new InMemoryMediaStore(s.clock)
    for (const hash of [made.hash, realHash]) {
      for (const variant of ['original', 'display', 'thumb'] as const) {
        await media.put(REHEARSAL_EVENT, hash, variant, new Uint8Array([1, 2, 3]))
      }
    }
    const read = makeGetPhotoMedia({ photos: s.photos, media, events: s.events, clock: s.clock })
    const asViewer = (photoId: string, viewer: Parameters<typeof read>[0]['viewer']) =>
      read({
        eventId: REHEARSAL_EVENT,
        photoId: asPhotoId(photoId),
        variant: 'display',
        viewer,
      })
    return { made, asViewer }
  }

  it('serves a draft’s room the rehearsal’s photograph, and no other', async () => {
    const { made, asViewer } = await setup('draft')

    expect((await asViewer(made.photoId, { kind: 'public' })).ok).toBe(true)
    const real = await asViewer('real', { kind: 'public' })
    expect(!real.ok && real.error.code).toBe('photo.notFound')
  })

  it('serves the rehearsal’s photograph before a disposable-camera reveal, and no real one', async () => {
    const { made, asViewer } = await setup('live', {
      reveal: { enabled: true, at: new Date(AT.getTime() + 3_600_000) },
    })

    expect((await asViewer(made.photoId, { kind: 'public' })).ok).toBe(true)
    const real = await asViewer('real', { kind: 'public' })
    expect(!real.ok && real.error.code).toBe('photo.notFound')
  })

  it('still lets the host read anything of a draft', async () => {
    const { asViewer } = await setup('draft')

    expect((await asViewer('real', { kind: 'moderator', userId: OWNER })).ok).toBe(true)
  })

  it('serves nobody the photograph of an event that is gone', async () => {
    const s = await rehearsalScene()
    const made = await s.seedRehearsal()
    const gone = makeGetPhotoMedia({
      photos: s.photos,
      media: new InMemoryMediaStore(),
      events: new FakeEventRepository(),
      clock: s.clock,
    })

    const result = await gone({
      eventId: REHEARSAL_EVENT,
      photoId: asPhotoId(made.photoId),
      variant: 'display',
      viewer: { kind: 'public' },
    })

    expect(!result.ok && result.error.code).toBe('photo.notFound')
  })

  it('serves a live wall both, as it always served a published photograph', async () => {
    const { made, asViewer } = await setup('live')

    expect((await asViewer(made.photoId, { kind: 'public' })).ok).toBe(true)
    expect((await asViewer('real', { kind: 'public' })).ok).toBe(true)
  })
})

describe('eraseGuestContribution: the rehearsal’s guest', () => {
  it('erases its photograph, its files and its row like any guest’s', async () => {
    const s = await rehearsalScene()
    const made = await s.seedRehearsal()
    const guestbook = new FakeGuestbookRepository()
    const erase = makeEraseGuestContribution({
      events: s.events,
      guests: s.guests,
      photos: s.photos,
      reactions: new FakeReactionRepository(),
      clips: new FakeClipJobRepository(),
      guestbook,
      voices: new FakeGuestbookVoiceRepository(guestbook),
      media: s.media,
      bus: s.bus,
      clock: s.clock,
    })

    const result = await erase({ eventId: REHEARSAL_EVENT, guestId: asGuestId(made.guestId) })

    expect(result.ok).toBe(true)
    expect(await s.holdings(REHEARSAL_EVENT, made.hash)).toMatchObject({
      photos: 0,
      testPhotos: 0,
      testGuest: null,
      files: [],
    })
  })
})

describe('the moves of an event’s status', () => {
  const changer = async (status: 'draft' | 'live') => {
    const s = await rehearsalScene({ status })
    const made = await s.seedRehearsal()
    const change = makeChangeEventStatus({
      events: s.events,
      clients: new FakeClientRepository(),
      memberships: s.memberships,
      bus: s.bus,
      clock: s.clock,
      eraseTestSession: s.erase,
    })
    return { s, made, change }
  }

  it.each([
    ['draft', 'live'],
    ['live', 'closed'],
    ['live', 'archived'],
    ['draft', 'archived'],
  ] as const)('erases the rehearsal when the event goes from %s to %s', async (from, to) => {
    const { s, made, change } = await changer(from)

    const result = await change({ eventId: REHEARSAL_EVENT, actorId: OWNER, status: to })

    expect(result.ok).toBe(true)
    expect(await s.holdings(REHEARSAL_EVENT, made.hash)).toEqual({
      photos: 0,
      testPhotos: 0,
      testGuest: null,
      session: null,
      files: [],
    })
  })

  it('erases it before the event moves, so no real guest ever finds it on a live wall', async () => {
    const { s, change } = await changer('draft')
    let seenWhenSaved: number | null = null
    const save = s.events.save.bind(s.events)
    s.events.save = async (event) => {
      seenWhenSaved = (await s.photos.listTestPhotos(REHEARSAL_EVENT)).length
      return save(event)
    }

    await change({ eventId: REHEARSAL_EVENT, actorId: OWNER, status: 'live' })

    expect(seenWhenSaved).toBe(0)
  })

  it('erases a rehearsal that started in the gap before the save, so it never survives into live', async () => {
    const { s, made, change } = await changer('draft')
    const save = s.events.save.bind(s.events)
    s.events.save = async (event) => {
      await save(event)
      // A phone sends its photograph in the instant the row moves: the draft still accepted it a moment ago.
      await s.photos.save(
        aPhoto({ id: 'late', eventId: 'evt-wedding', status: 'published', isTest: true }),
      )
    }

    await change({ eventId: REHEARSAL_EVENT, actorId: OWNER, status: 'live' })

    expect((await s.holdings(REHEARSAL_EVENT, made.hash)).testPhotos).toBe(0)
  })

  it('leaves a rehearsal alone when the status does not change: pressing the same button twice', async () => {
    const { s, made, change } = await changer('live')

    await change({ eventId: REHEARSAL_EVENT, actorId: OWNER, status: 'live' })

    expect((await s.holdings(REHEARSAL_EVENT, made.hash)).testPhotos).toBe(1)
  })

  it('erases it when a scheduled opening moves the event', async () => {
    const s = await rehearsalScene({
      status: 'draft',
      scheduledOpenAt: new Date(AT.getTime() - 1_000),
    })
    const made = await s.seedRehearsal()
    const apply = makeApplyEventSchedules({
      events: s.events,
      clients: new FakeClientRepository(),
      bus: s.bus,
      clock: s.clock,
      eraseTestSession: s.erase,
    })

    const report = await apply()

    expect(report.opened).toEqual([REHEARSAL_EVENT])
    expect((await s.holdings(REHEARSAL_EVENT, made.hash)).testPhotos).toBe(0)
  })
})
