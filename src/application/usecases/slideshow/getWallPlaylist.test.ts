import { beforeEach, describe, expect, it } from 'vitest'
import { makeGetWallPlaylist, type GetWallPlaylist } from './getWallPlaylist'
import { Event } from '../../../domain/events/event'
import { asEventId, asPhotoId } from '../../../domain/shared/ids'
import type { EventStatus } from '../../../domain/events/eventStatus'
import type { PhotoStatus } from '../../../domain/photos/photoStatus'
import type { GuestRepository } from '../../ports/guestRepository'
import { aGuest, aMission, anEvent, aPhoto, atPlus, AT } from '../../testing/builders'
import { FakeClock } from '../../testing/fakeClock'
import { FakeEventRepository } from '../../testing/fakeEventRepository'
import { FakeAnnouncementRepository } from '../../testing/fakeAnnouncementRepository'
import { FakeWallRemoteRepository } from '../../testing/fakeWallRemoteRepository'
import { FakeChallengeRepository } from '../../testing/fakeChallengeRepository'
import { FakeGuestbookRepository } from '../../testing/fakeGuestbookRepository'
import { FakeGuestRepository } from '../../testing/fakeGuestRepository'
import { FakeMissionRepository } from '../../testing/fakeMissionRepository'
import { FakePhotoRepository } from '../../testing/fakePhotoRepository'

const MINUTE = 60_000

/** The event under test. Its own `slug` is what the tests ask for, so the two cannot drift. */
const wedding = anEvent({ id: 'event-1' })

const anEventWith = (status: EventStatus): Event => anEvent({ id: 'event-1', status })

/** A refusal gets a value no revision can equal, so a failed read cannot pass as stable. */
const revisionOf = (result: Awaited<ReturnType<GetWallPlaylist>>): string =>
  result.ok ? result.value.playlist.revision : 'refused'

interface RecordedGuests {
  readonly repo: GuestRepository
  /** One entry per batched name lookup, holding how many ids it asked for. */
  readonly batches: number[]
}

/**
 * Records the batches asked of a `GuestRepository` while forwarding every call to the
 * real fake. Not a stub — the names still come from the seeded rows. It exists so a test
 * can hold the use case to the *shape* of its access rather than only to its answer: an
 * N+1 returns exactly the same credits and passes every other test in this file.
 */
const recording = (inner: FakeGuestRepository): RecordedGuests => {
  const batches: number[] = []

  return {
    batches,
    repo: {
      findById: (eventId, guestId, options) => inner.findById(eventId, guestId, options),
      findTest: (eventId) => inner.findTest(eventId),
      listEventsHoldingTest: () => inner.listEventsHoldingTest(),
      findByChannelSender: (eventId, channel, senderKey) =>
        inner.findByChannelSender(eventId, channel, senderKey),
      findChannelsByIds: (eventId, guestIds) => inner.findChannelsByIds(eventId, guestIds),
      findNamesByIds: (eventId, guestIds) => {
        batches.push(guestIds.length)
        return inner.findNamesByIds(eventId, guestIds)
      },
      list: (eventId) => inner.list(eventId),
      countActive: (eventId, since) => inner.countActive(eventId, since),
      countActiveByEvent: (eventId) => inner.countActiveByEvent(eventId),
      save: (guest) => inner.save(guest),
      touch: (eventId, guestId, at) => inner.touch(eventId, guestId, at),
      delete: (eventId, guestId) => inner.delete(eventId, guestId),
    },
  }
}

describe('getWallPlaylist', () => {
  let events: FakeEventRepository
  let photos: FakePhotoRepository
  let guests: FakeGuestRepository
  let missions: FakeMissionRepository
  let guestbook: FakeGuestbookRepository
  let getWallPlaylist: GetWallPlaylist

  beforeEach(() => {
    events = new FakeEventRepository()
    photos = new FakePhotoRepository()
    guests = new FakeGuestRepository()
    missions = new FakeMissionRepository(photos)
    guestbook = new FakeGuestbookRepository()
    getWallPlaylist = makeGetWallPlaylist({
      events,
      photos,
      guests,
      missions,
      guestbook,
      challenges: new FakeChallengeRepository(photos),
      announcements: new FakeAnnouncementRepository(),
      wallRemote: new FakeWallRemoteRepository(),
      clock: new FakeClock(AT),
    })
  })

  const ask = (
    overrides: {
      readonly layout?: 'spotlight' | 'mosaic'
      readonly slideIntervalMs?: number
      readonly windowSize?: number
    } = {},
  ) =>
    getWallPlaylist({
      slug: wedding.slug,
      layout: overrides.layout ?? null,
      slideIntervalMs: overrides.slideIntervalMs ?? null,
      windowSize: overrides.windowSize ?? null,
    })

  it('plays the published photos newest first, so a guest looks up and sees theirs', async () => {
    events.seed(wedding)
    photos.seed(
      aPhoto({ id: 'photo-1', eventId: 'event-1', status: 'published', createdAt: AT }),
      aPhoto({
        id: 'photo-2',
        eventId: 'event-1',
        status: 'published',
        createdAt: atPlus(MINUTE),
      }),
    )

    const result = await ask()

    expect(result.ok && result.value.playlist.items).toEqual(['photo-2', 'photo-1'])
  })

  /**
   * The wall is a public endpoint, and the query it can provoke is bounded here rather than by
   * whatever the client typed. The cap shows twice: in what the repository is asked for, which
   * is what bounds the work (the wall re-reads on every signal, and a window of two hundred
   * would hide an unbounded read behind the same answer), and in what a use case handed a
   * larger window than the route ever sends can return.
   */
  it('asks the repository for at most five hundred photos, whatever the window', async () => {
    events.seed(wedding)
    const limits: (number | undefined)[] = []
    const recording = new (class extends FakePhotoRepository {
      override async list(
        ...args: Parameters<FakePhotoRepository['list']>
      ): ReturnType<FakePhotoRepository['list']> {
        limits.push(args[1]?.limit)
        return super.list(...args)
      }
    })()
    const recorded = makeGetWallPlaylist({
      events,
      photos: recording,
      guests,
      missions: new FakeMissionRepository(recording),
      guestbook: new FakeGuestbookRepository(),
      challenges: new FakeChallengeRepository(recording),
      announcements: new FakeAnnouncementRepository(),
      wallRemote: new FakeWallRemoteRepository(),
      clock: new FakeClock(AT),
    })

    await recorded({
      slug: wedding.slug,
      layout: null,
      slideIntervalMs: null,
      windowSize: 10_000,
    })

    expect(limits).toEqual([500])
  })

  it('plays at most five hundred photos however large a window is asked for, keeping the newest', async () => {
    events.seed(wedding)
    for (let index = 0; index < 501; index += 1) {
      photos.seed(
        aPhoto({
          id: `photo-${String(index).padStart(3, '0')}`,
          eventId: 'event-1',
          status: 'published',
          createdAt: atPlus(index * 1_000),
        }),
      )
    }

    const result = await ask({ windowSize: 10_000 })

    const items = result.ok ? result.value.playlist.items : []
    expect(items).toHaveLength(500)
    expect(items).not.toContain('photo-000')
    expect(items).toContain('photo-500')
  })

  it.each(['pending', 'rejected', 'hidden'] as const)(
    'never puts a %s photo on the wall',
    async (status: PhotoStatus) => {
      events.seed(wedding)
      photos.seed(
        aPhoto({ id: 'photo-1', eventId: 'event-1', status }),
        aPhoto({ id: 'photo-2', eventId: 'event-1', status: 'published' }),
      )

      const result = await ask()

      expect(result.ok && result.value.playlist.items).toEqual(['photo-2'])
    },
  )

  it('never puts a photo from another event on the wall', async () => {
    events.seed(wedding)
    photos.seed(
      aPhoto({ id: 'photo-1', eventId: 'event-1', status: 'published' }),
      aPhoto({ id: 'photo-2', eventId: 'event-2', status: 'published' }),
    )

    const result = await ask()

    expect(result.ok && result.value.playlist.items).toEqual(['photo-1'])
  })

  it('refuses to serve an archived event, indistinguishably from one that does not exist', async () => {
    events.seed(anEventWith('archived'))

    const result = await ask()

    expect(!result.ok && result.error.code).toBe('event.notFound')
  })

  it('refuses a draft to a guest’s feed, which has no preparation mode (spec 38)', async () => {
    events.seed(anEventWith('draft'))

    const result = await getWallPlaylist({
      slug: wedding.slug,
      layout: null,
      slideIntervalMs: null,
      windowSize: null,
      audience: 'guests',
    })

    expect(!result.ok && result.error.code).toBe('event.notFound')
  })

  it.each(['live', 'closed'] as const)(
    'refuses to serve a %s event whose client is suspended, indistinguishably from one that does not exist (G2-14)',
    async (status: EventStatus) => {
      events.seed(
        Event.restore({ ...anEventWith(status).toProps(), clientSuspendedAt: atPlus(MINUTE) }),
      )
      photos.seed(aPhoto({ id: 'photo-1', eventId: 'event-1', status: 'published' }))

      const result = await ask()

      expect(!result.ok && result.error.code).toBe('event.notFound')
    },
  )

  it('keeps serving a closed event, because the projector is still on', async () => {
    events.seed(anEventWith('closed'))
    photos.seed(aPhoto({ id: 'photo-1', eventId: 'event-1', status: 'published' }))

    const result = await ask()

    expect(result.ok && result.value.playlist.items).toEqual(['photo-1'])
  })

  it('refuses a slug no event holds', async () => {
    const result = await ask()

    expect(!result.ok && result.error.code).toBe('event.notFound')
  })

  it('changes the revision when a photo is published', async () => {
    events.seed(wedding)
    photos.seed(aPhoto({ id: 'photo-1', eventId: 'event-1', status: 'published' }))
    const before = revisionOf(await ask())

    await photos.save(
      aPhoto({
        id: 'photo-2',
        eventId: 'event-1',
        status: 'published',
        createdAt: atPlus(MINUTE),
      }),
    )

    expect(revisionOf(await ask())).not.toBe(before)
  })

  it('keeps the revision stable when nothing changed, so the wall does not jump', async () => {
    events.seed(wedding)
    photos.seed(aPhoto({ id: 'photo-1', eventId: 'event-1', status: 'published' }))
    const first = revisionOf(await ask())

    const second = revisionOf(await ask())

    expect(second).toBe(first)
  })

  it('bounds the rotation to the requested window, keeping the newest photos', async () => {
    events.seed(wedding)
    photos.seed(
      aPhoto({ id: 'photo-1', eventId: 'event-1', status: 'published', createdAt: AT }),
      aPhoto({
        id: 'photo-2',
        eventId: 'event-1',
        status: 'published',
        createdAt: atPlus(MINUTE),
      }),
      aPhoto({
        id: 'photo-3',
        eventId: 'event-1',
        status: 'published',
        createdAt: atPlus(2 * MINUTE),
      }),
    )

    const result = await ask({ windowSize: 2 })

    expect(result.ok && result.value.playlist.items).toEqual(['photo-3', 'photo-2'])
  })

  it('refuses a window that would leave the wall with no slots', async () => {
    events.seed(wedding)

    const result = await ask({ windowSize: 0 })

    expect(!result.ok && result.error.code).toBe('playlist.windowSizeTooSmall')
  })

  it('derives the Ken Burns duration from the default slide interval', async () => {
    events.seed(wedding)

    const result = await ask()

    expect(result.ok && result.value.slideIntervalMs).toBe(8_000)
    expect(result.ok && result.value.kenBurnsDurationMs).toBe(8_800)
  })

  it('derives the Ken Burns duration from a host-chosen slide interval', async () => {
    events.seed(wedding)

    const result = await ask({ slideIntervalMs: 12_000 })

    expect(result.ok && result.value.kenBurnsDurationMs).toBe(12_800)
  })

  it('reads the rhythm and the layout the host chose for the event (spec 13)', async () => {
    events.seed(
      anEvent({
        id: 'event-1',
        settings: { wall: { layout: 'polaroid', slideIntervalMs: 12_000 } },
      }),
    )

    const result = await ask()

    expect(result.ok && result.value.slideIntervalMs).toBe(12_000)
    // Derived from the interval, never read from the settings.
    expect(result.ok && result.value.kenBurnsDurationMs).toBe(12_800)
    expect(result.ok && result.value.layout).toBe('polaroid')
    expect(result.ok && result.value.layoutChosen).toBe(true)
  })

  it('answers the server time and no mixed schedule while the mode is off (spec 09)', async () => {
    events.seed(wedding)

    const result = await ask()

    expect(result.ok && result.value.serverNowMs).toBe(AT.getTime())
    expect(result.ok && result.value.mixed).toBeNull()
  })

  it('answers the mixed schedule in milliseconds, the wall phase on the event layout', async () => {
    events.seed(
      anEvent({
        id: 'event-1',
        settings: {
          wall: {
            layout: 'collage',
            mixedEnabled: true,
            mixedWallSeconds: 120,
            mixedSlideshowSeconds: 30,
            mixedAnchorMs: 42,
          },
        },
      }),
    )

    const result = await ask()

    expect(result.ok && result.value.mixed).toEqual({
      wallMs: 120_000,
      slideshowMs: 30_000,
      layout: 'collage',
      anchorMs: 42,
    })
  })

  it('gives the overview to the wall phase when no layout, or spotlight, was chosen', async () => {
    const mixed = { mixedEnabled: true, mixedAnchorMs: 1 }
    events.seed(anEvent({ id: 'event-1', settings: { wall: mixed } }))
    const none = await ask()
    expect(none.ok && none.value.mixed?.layout).toBe('mosaic')

    events.seed(anEvent({ id: 'event-1', settings: { wall: { ...mixed, layout: 'spotlight' } } }))
    const spotlight = await ask()
    expect(spotlight.ok && spotlight.value.mixed?.layout).toBe('mosaic')
  })

  it('reads an enabled mode with no anchor as off', async () => {
    events.seed(anEvent({ id: 'event-1', settings: { wall: { mixedEnabled: true } } }))

    const result = await ask()

    expect(result.ok && result.value.mixed).toBeNull()
  })

  it('hands the invitation card settings to the wall, defaults first (spec 14)', async () => {
    events.seed(wedding)
    const none = await ask()
    expect(none.ok && none.value.joinCard).toEqual({
      visible: true,
      scale: 1,
      placement: 'bottom-end',
      qrOnly: true,
    })

    events.seed(
      anEvent({
        id: 'event-1',
        settings: {
          wall: { qrVisible: false, qrScale: 1.3, qrPlacement: 'top-start', qrOnly: false },
        },
      }),
    )
    const chosen = await ask()
    expect(chosen.ok && chosen.value.joinCard).toEqual({
      visible: false,
      scale: 1.3,
      placement: 'top-start',
      qrOnly: false,
    })
  })

  it('lets the screen own choice beat the event one, and says nothing was chosen by default', async () => {
    events.seed(
      anEvent({
        id: 'event-1',
        settings: { wall: { layout: 'polaroid', slideIntervalMs: 12_000 } },
      }),
    )

    const own = await ask({ layout: 'mosaic', slideIntervalMs: 4_000 })
    expect(own.ok && own.value.layout).toBe('mosaic')
    expect(own.ok && own.value.slideIntervalMs).toBe(4_000)

    events.seed(wedding)
    const none = await ask()
    expect(none.ok && none.value.layoutChosen).toBe(false)
  })

  it('refuses a slide interval the room could not follow', async () => {
    events.seed(wedding)

    const result = await ask({ slideIntervalMs: 500 })

    expect(!result.ok && result.error.code).toBe('slideInterval.tooShort')
  })

  it('defaults to the layout that never crops a guest photo', async () => {
    events.seed(wedding)

    const result = await ask()

    expect(result.ok && result.value.layout).toBe('spotlight')
    expect(result.ok && result.value.layoutSpec).toEqual({
      slotCount: 1,
      crops: false,
      showsCaption: true,
      showsAuthor: true,
      playsVideo: true,
    })
  })

  it('reports the slot count of a host-chosen layout', async () => {
    events.seed(wedding)

    const result = await ask({ layout: 'mosaic' })

    expect(result.ok && result.value.layoutSpec.slotCount).toBe(6)
  })

  it('hands back the published photos themselves, so the caller needs no second read', async () => {
    events.seed(wedding)
    photos.seed(aPhoto({ id: 'photo-1', eventId: 'event-1', status: 'published' }))

    const result = await ask()

    expect(result.ok && result.value.photos.map((photo) => photo.id)).toEqual(['photo-1'])
  })

  // ------------------------------------------------------------- attribution --

  /** `authorNames` as a plain object, so a test states the credits and nothing else. */
  const creditsOf = (result: Awaited<ReturnType<GetWallPlaylist>>): Record<string, string> =>
    result.ok ? Object.fromEntries(result.value.authorNames) : { refused: 'refused' }

  it('names the guest who sent each photo, so the wall can credit them', async () => {
    events.seed(wedding)
    guests.seed(
      aGuest({ id: 'guest-lea', eventId: 'event-1', displayName: 'Léa' }),
      aGuest({ id: 'guest-sacha', eventId: 'event-1', displayName: 'Sacha' }),
    )
    photos.seed(
      aPhoto({
        id: 'photo-1',
        eventId: 'event-1',
        status: 'published',
        author: { kind: 'guest', id: 'guest-lea' },
      }),
      aPhoto({
        id: 'photo-2',
        eventId: 'event-1',
        status: 'published',
        author: { kind: 'guest', id: 'guest-sacha' },
        createdAt: atPlus(MINUTE),
      }),
    )

    expect(creditsOf(await ask())).toEqual({ 'photo-1': 'Léa', 'photo-2': 'Sacha' })
  })

  it('credits an accented name exactly as the guest typed it', async () => {
    events.seed(wedding)
    guests.seed(aGuest({ id: 'guest-zoe', eventId: 'event-1', displayName: 'Zoé Müller' }))
    photos.seed(
      aPhoto({
        id: 'photo-1',
        eventId: 'event-1',
        status: 'published',
        author: { kind: 'guest', id: 'guest-zoe' },
      }),
    )

    expect(creditsOf(await ask())).toEqual({ 'photo-1': 'Zoé Müller' })
  })

  it('leaves an anonymous guest unnamed rather than labelling them on the projector', async () => {
    // Uploading without giving a name is a supported choice, not a degraded one.
    // `Guest.label()` answers `null` and this read carries that through: a stand-in
    // ("Invité") is French UI copy, it belongs in web/src/lib/i18n/, and stamping it
    // under someone's photo in front of the room names them something they declined.
    events.seed(wedding)
    guests.seed(aGuest({ id: 'guest-timide', eventId: 'event-1', displayName: null }))
    photos.seed(
      aPhoto({
        id: 'photo-1',
        eventId: 'event-1',
        status: 'published',
        author: { kind: 'guest', id: 'guest-timide' },
      }),
    )

    const result = await ask()

    expect(creditsOf(result)).toEqual({})
    expect(result.ok && result.value.playlist.items).toEqual(['photo-1'])
  })

  it('credits nobody for a photo the host uploaded from the venue camera', async () => {
    events.seed(wedding)
    photos.seed(
      aPhoto({
        id: 'photo-1',
        eventId: 'event-1',
        status: 'published',
        author: { kind: 'host', id: 'user-camille' },
      }),
    )

    expect(creditsOf(await ask())).toEqual({})
  })

  it('credits nobody when the sender row is gone, instead of dropping the slide', async () => {
    events.seed(wedding)
    photos.seed(
      aPhoto({
        id: 'photo-1',
        eventId: 'event-1',
        status: 'published',
        author: { kind: 'guest', id: 'guest-parti' },
      }),
    )

    const result = await ask()

    expect(creditsOf(result)).toEqual({})
    expect(result.ok && result.value.playlist.items).toEqual(['photo-1'])
  })

  it('never reads a name from another event, because the wall is public', async () => {
    // A guest id is opaque, but it is the only thing standing between one party's
    // projector and another party's guest list. The lookup is scoped by event id.
    events.seed(wedding)
    guests.seed(aGuest({ id: 'guest-sam', eventId: 'event-2', displayName: 'Sam' }))
    photos.seed(
      aPhoto({
        id: 'photo-1',
        eventId: 'event-1',
        status: 'published',
        author: { kind: 'guest', id: 'guest-sam' },
      }),
    )

    expect(creditsOf(await ask())).toEqual({})
  })

  it('resolves the senders in one batched read, never one per slide', async () => {
    // A playlist is many photos by few guests, and this is the surface that has to stay
    // smooth for eight hours. The assertion is on the access shape, not on the answer:
    // an N+1 here passes every other test in this file.
    events.seed(wedding)
    guests.seed(aGuest({ id: 'guest-lea', eventId: 'event-1', displayName: 'Léa' }))
    photos.seed(
      ...Array.from({ length: 10 }, (_, index) =>
        aPhoto({
          id: `photo-${index}`,
          eventId: 'event-1',
          status: 'published',
          author: { kind: 'guest', id: 'guest-lea' },
          createdAt: atPlus(index * MINUTE),
        }),
      ),
    )
    const recorded = recording(guests)
    getWallPlaylist = makeGetWallPlaylist({
      events,
      photos,
      guests: recorded.repo,
      missions,
      guestbook: new FakeGuestbookRepository(),
      challenges: new FakeChallengeRepository(photos),
      announcements: new FakeAnnouncementRepository(),
      wallRemote: new FakeWallRemoteRepository(),
      clock: new FakeClock(AT),
    })

    const result = await ask()

    // One read, carrying the one distinct sender behind all ten slides.
    expect(recorded.batches).toEqual([1])
    expect(Object.keys(creditsOf(result))).toHaveLength(10)
  })

  it('resolves names for the playlist window only, not for every candidate read', async () => {
    // Photos outside the window never reach the screen. Naming their senders would be a
    // read the room cannot see the result of.
    events.seed(wedding)
    guests.seed(
      aGuest({ id: 'guest-lea', eventId: 'event-1', displayName: 'Léa' }),
      aGuest({ id: 'guest-sacha', eventId: 'event-1', displayName: 'Sacha' }),
    )
    photos.seed(
      aPhoto({
        id: 'photo-1',
        eventId: 'event-1',
        status: 'published',
        author: { kind: 'guest', id: 'guest-lea' },
        createdAt: AT,
      }),
      aPhoto({
        id: 'photo-2',
        eventId: 'event-1',
        status: 'published',
        author: { kind: 'guest', id: 'guest-sacha' },
        createdAt: atPlus(MINUTE),
      }),
    )

    expect(creditsOf(await ask({ windowSize: 1 }))).toEqual({ 'photo-2': 'Sacha' })
  })

  it('asks for no names at all when the wall has nothing to play', async () => {
    events.seed(wedding)

    expect(creditsOf(await ask())).toEqual({})
  })
})

describe('getWallPlaylist and "Première photo de …"', () => {
  let events: FakeEventRepository
  let photos: FakePhotoRepository
  let guests: FakeGuestRepository
  let getWallPlaylist: GetWallPlaylist

  beforeEach(() => {
    events = new FakeEventRepository()
    photos = new FakePhotoRepository()
    guests = new FakeGuestRepository()
    getWallPlaylist = makeGetWallPlaylist({
      events,
      photos,
      guests,
      missions: new FakeMissionRepository(photos),
      guestbook: new FakeGuestbookRepository(),
      challenges: new FakeChallengeRepository(photos),
      announcements: new FakeAnnouncementRepository(),
      wallRemote: new FakeWallRemoteRepository(),
      clock: new FakeClock(AT),
    })
    events.seed(wedding)
    guests.seed(
      aGuest({ id: 'guest-julie', eventId: 'event-1', displayName: 'Julie' }),
      aGuest({ id: 'guest-timide', eventId: 'event-1', displayName: null }),
    )
  })

  const firstOf = async (windowSize: number | null = null): Promise<readonly string[]> => {
    const result = await getWallPlaylist({
      slug: wedding.slug,
      layout: null,
      slideIntervalMs: null,
      windowSize,
    })
    return result.ok ? [...result.value.firstFromGuest].sort() : ['refused']
  }

  const fromJulie = (id: string, minutes: number, clip?: { readonly durationMs: number }) =>
    aPhoto({
      id,
      eventId: 'event-1',
      status: 'published',
      author: { kind: 'guest', id: 'guest-julie' },
      createdAt: atPlus(minutes * MINUTE),
      ...(clip === undefined ? {} : { clip }),
    })

  it('marks the first photo a named guest has on the wall, and only that one', async () => {
    photos.seed(fromJulie('photo-2', 5), fromJulie('photo-1', 1), fromJulie('photo-3', 9))

    expect(await firstOf()).toEqual(['photo-1'])
  })

  it('does not count a photo that is still waiting for the host', async () => {
    photos.seed(
      aPhoto({
        id: 'photo-0',
        eventId: 'event-1',
        status: 'pending',
        author: { kind: 'guest', id: 'guest-julie' },
        createdAt: atPlus(0),
      }),
      fromJulie('photo-1', 3),
    )

    expect(await firstOf()).toEqual(['photo-1'])
  })

  it('says nothing for an anonymous guest, whose name the room never reads', async () => {
    photos.seed(
      aPhoto({
        id: 'photo-1',
        eventId: 'event-1',
        status: 'published',
        author: { kind: 'guest', id: 'guest-timide' },
      }),
    )

    expect(await firstOf()).toEqual([])
  })

  it('says nothing for the host’s own upload', async () => {
    photos.seed(
      aPhoto({
        id: 'photo-1',
        eventId: 'event-1',
        status: 'published',
        author: { kind: 'host', id: 'user-camille' },
      }),
    )

    expect(await firstOf()).toEqual([])
  })

  it('says nothing for a clip', async () => {
    photos.seed(fromJulie('clip-1', 1, { durationMs: 6_000 }), fromJulie('photo-2', 4))

    expect(await firstOf()).toEqual([])
  })

  it('says nothing at all when the candidate read was cut short, since an earlier photo may be missing', async () => {
    for (let index = 0; index < 501; index += 1) {
      photos.seed(fromJulie(`photo-${String(index).padStart(3, '0')}`, index))
    }

    // The whole read is in the window here, so the oldest photo in it is on the wall and
    // would be called her first if the cut were ignored: photo-000 is not in the list.
    expect(await firstOf(10_000)).toEqual([])
  })

  it('gives the title to nothing when the guest’s first photo is outside the playlist window', async () => {
    photos.seed(fromJulie('photo-1', 1), fromJulie('photo-2', 2), fromJulie('photo-3', 3))

    const result = await getWallPlaylist({
      slug: wedding.slug,
      layout: null,
      slideIntervalMs: null,
      windowSize: 1,
    })

    // The window holds photo-3 only; photo-1 is her first, is not on the wall, and so
    // nothing on the wall may claim the title.
    expect(result.ok && [...result.value.firstFromGuest]).toEqual([])
  })
})

describe('getWallPlaylist and the mission panel', () => {
  let events: FakeEventRepository
  let photos: FakePhotoRepository
  let missions: FakeMissionRepository
  let getWallPlaylist: GetWallPlaylist

  const wedding = anEvent({ id: 'event-1', slug: 'camille-et-sacha', status: 'live' })

  beforeEach(() => {
    events = new FakeEventRepository()
    photos = new FakePhotoRepository()
    missions = new FakeMissionRepository(photos)
    getWallPlaylist = makeGetWallPlaylist({
      events,
      photos,
      guests: new FakeGuestRepository(),
      missions,
      guestbook: new FakeGuestbookRepository(),
      challenges: new FakeChallengeRepository(photos),
      announcements: new FakeAnnouncementRepository(),
      wallRemote: new FakeWallRemoteRepository(),
      clock: new FakeClock(AT),
    })
    events.seed(wedding)
  })

  const ask = () =>
    getWallPlaylist({ slug: wedding.slug, layout: null, slideIntervalMs: null, windowSize: null })

  const standings = async () => {
    const result = await ask()
    if (!result.ok) throw new Error(`wall refused: ${result.error.code}`)
    return result.value.missions
  }

  it('carries nothing for an event whose host set no prompts, so the wall draws no panel', async () => {
    // What keeps every wall that does not use this feature pixel-identical to what it
    // was — including the committed visual baselines.
    expect(await standings()).toEqual([])
  })

  it('carries the prompts in the order the host wrote them', async () => {
    missions.seed(
      aMission({ id: 'm2', eventId: 'event-1', createdAt: atPlus(2 * MINUTE) }),
      aMission({ id: 'm1', eventId: 'event-1', createdAt: atPlus(MINUTE) }),
    )

    expect((await standings()).map((row) => row.mission.id)).toEqual(['m1', 'm2'])
  })

  it('marks a prompt answered once a published photograph names it', async () => {
    missions.seed(aMission({ id: 'm1', eventId: 'event-1', scope: 'event' }))
    photos.seed(aPhoto({ id: 'photo-1', eventId: 'event-1', status: 'published', missionId: 'm1' }))

    expect((await standings())[0]?.achieved).toBe(true)
  })

  it('unmarks it the moment the host takes that photograph down', async () => {
    // Derived rather than stored, so a refusal takes effect on the next read with
    // nothing to undo — the wall must never say "fait" over a photograph just removed.
    missions.seed(aMission({ id: 'm1', eventId: 'event-1', scope: 'event' }))
    const photo = aPhoto({
      id: 'photo-1',
      eventId: 'event-1',
      status: 'published',
      missionId: 'm1',
    })
    photos.seed(photo)
    expect((await standings())[0]?.achieved).toBe(true)

    await photos.save(
      aPhoto({ id: 'photo-1', eventId: 'event-1', status: 'hidden', missionId: 'm1' }),
    )

    expect((await standings())[0]?.achieved).toBe(false)
  })

  it('carries how many guests have answered a per-guest prompt', async () => {
    // The number the wall prints beside a per-guest row, and the reason `scope` earns a
    // column: a tick would be wrong for a prompt two hundred people can each answer.
    missions.seed(aMission({ id: 'm1', eventId: 'event-1', scope: 'guest' }))
    photos.seed(
      aPhoto({
        id: 'photo-1',
        eventId: 'event-1',
        status: 'published',
        missionId: 'm1',
        author: { kind: 'guest', id: 'guest-lea' },
      }),
      aPhoto({
        id: 'photo-2',
        eventId: 'event-1',
        status: 'published',
        missionId: 'm1',
        author: { kind: 'guest', id: 'guest-sacha' },
      }),
    )

    expect((await standings())[0]?.progress.completedByGuests).toBe(2)
  })

  it('never carries another event"s prompts to this wall', async () => {
    missions.seed(aMission({ id: 'm-gala', eventId: 'event-2' }))

    expect(await standings()).toEqual([])
  })

  describe('the souvenir total (spec 11)', () => {
    const withCounter = anEvent({
      id: 'event-1',
      settings: { wall: { souvenirCounter: true } },
    })

    it('counts the published photos and clips, and nothing a host has not let through', async () => {
      events.seed(withCounter)
      photos.seed(
        aPhoto({ id: 'p-1', eventId: 'event-1', status: 'published', createdAt: AT }),
        aPhoto({ id: 'p-2', eventId: 'event-1', status: 'published', createdAt: atPlus(1) }),
        aPhoto({
          id: 'c-1',
          eventId: 'event-1',
          status: 'published',
          createdAt: atPlus(2),
          clip: {},
        }),
        aPhoto({ id: 'p-3', eventId: 'event-1', status: 'pending', createdAt: atPlus(3) }),
        aPhoto({ id: 'p-4', eventId: 'event-1', status: 'rejected', createdAt: atPlus(4) }),
        aPhoto({ id: 'p-5', eventId: 'event-1', status: 'hidden', createdAt: atPlus(5) }),
        aPhoto({ id: 'p-6', eventId: 'event-1', status: 'published', createdAt: atPlus(6) }),
        aPhoto({ id: 'other', eventId: 'event-2', status: 'published', createdAt: atPlus(7) }),
      )
      await photos.setTakenDown(asEventId('event-1'), asPhotoId('p-6'), AT)

      const result = await ask()

      expect(result.ok && result.value.souvenirCount).toBe(3)
    })

    it('is the server’s total, not the length of a window of two hundred', async () => {
      events.seed(withCounter)
      photos.seed(
        ...Array.from({ length: 230 }, (_, i) =>
          aPhoto({ id: `p-${i}`, eventId: 'event-1', status: 'published', createdAt: atPlus(i) }),
        ),
      )

      const result = await ask()

      expect(result.ok && result.value.playlist.items).toHaveLength(200)
      expect(result.ok && result.value.souvenirCount).toBe(230)
    })

    it('reads no counts and answers null when neither switch is on', async () => {
      events.seed(wedding)
      let reads = 0
      const counting = new (class extends FakePhotoRepository {
        override async countsByStatus(
          ...args: Parameters<FakePhotoRepository['countsByStatus']>
        ): ReturnType<FakePhotoRepository['countsByStatus']> {
          reads += 1
          return super.countsByStatus(...args)
        }
      })()
      const recorded = makeGetWallPlaylist({
        events,
        photos: counting,
        guests: new FakeGuestRepository(),
        missions: new FakeMissionRepository(counting),
        guestbook: new FakeGuestbookRepository(),
        challenges: new FakeChallengeRepository(counting),
        announcements: new FakeAnnouncementRepository(),
        wallRemote: new FakeWallRemoteRepository(),
        clock: new FakeClock(AT),
      })

      const result = await recorded({
        slug: wedding.slug,
        layout: null,
        slideIntervalMs: null,
        windowSize: null,
      })

      expect(result.ok && result.value.souvenirCount).toBeNull()
      expect(result.ok && [result.value.souvenirCounter, result.value.newPhotoSignal]).toEqual([
        false,
        false,
      ])
      expect(reads).toBe(0)
    })

    it('is also computed when only the new-photo signal is on, which needs it for its guard', async () => {
      events.seed(anEvent({ id: 'event-1', settings: { wall: { newPhotoSignal: true } } }))
      photos.seed(aPhoto({ id: 'p-1', eventId: 'event-1', status: 'published', createdAt: AT }))

      const result = await ask()

      expect(result.ok && result.value.souvenirCount).toBe(1)
      expect(result.ok && result.value.newPhotoSignal).toBe(true)
    })

    it('is also computed when only the arrival sound is on, which needs it for the same guard (spec 12)', async () => {
      events.seed(anEvent({ id: 'event-1', settings: { wall: { soundEnabled: true } } }))
      photos.seed(aPhoto({ id: 'p-1', eventId: 'event-1', status: 'published', createdAt: AT }))

      const result = await ask()

      expect(result.ok && result.value.souvenirCount).toBe(1)
    })
  })
})
