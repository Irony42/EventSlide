import { beforeEach, describe, expect, it } from 'vitest'
import { requestBook, type AlbumBook, type BookOptions } from '../../../domain/book/albumBook'
import { GuestbookEntry } from '../../../domain/guestbook/guestbookEntry'
import { asGuestbookEntryId } from '../../../domain/shared/ids'
import { BOOK_STYLES } from '../../../domain/book/bookOptionsV2'
import { PRINT_MIN_PAGES } from '../../../domain/book/bookPrint'
import { pageCountOf } from '../../../domain/book/bookTemplates'
import { DomainError } from '../../../domain/shared/errors'
import { DEFAULT_RSVP_FORM, type RsvpMoment } from '../../../domain/guestRsvps/rsvpForm'
import { DEFAULT_RSVP_SETTINGS } from '../../../domain/guestRsvps/rsvpSettings'
import { asEventId } from '../../../domain/shared/ids'
import {
  AT,
  aClient,
  aClipJob,
  aGuest,
  aGuestInvite,
  aGuestbookEntry,
  aMission,
  aReaction,
  aVoiceEntry,
  anEvent,
  aPhoto,
  atPlus,
  type PhotoInput,
} from '../../testing/builders'
import type { JobFinished } from '../notices/notifyJobDone'
import { CapturingLogger } from '../../testing/capturingLogger'
import { FakeAlbumBookRepository } from '../../testing/fakeAlbumBookRepository'
import { FakeBookFileStore } from '../../testing/fakeBookFileStore'
import { FakeBookRenderer } from '../../testing/fakeBookRenderer'
import { FakeGuestInviteRepository } from '../../testing/fakeGuestInviteRepository'
import { FakeClientRepository } from '../../testing/fakeClientRepository'
import { FakeClipJobRepository } from '../../testing/fakeClipJobRepository'
import { FakeClock } from '../../testing/fakeClock'
import { FakeEventRepository } from '../../testing/fakeEventRepository'
import { FakeGuestRepository } from '../../testing/fakeGuestRepository'
import { FakeGuestbookRepository } from '../../testing/fakeGuestbookRepository'
import { FakeMissionRepository } from '../../testing/fakeMissionRepository'
import { FakeReactionRepository } from '../../testing/fakeReactionRepository'
import { FakePhotoRepository } from '../../testing/fakePhotoRepository'
import { InMemoryMediaStore } from '../../testing/inMemoryMediaStore'
import { RecordingEventBus } from '../../testing/recordingEventBus'
import {
  makeBuildNextAlbumBook,
  type BuildAlbumBookPolicy,
  type BuildNextAlbumBookDeps,
  type BuildNextAlbumBook,
} from './buildNextAlbumBook'

const EVENT = asEventId('event-1')
const OTHER_EVENT = asEventId('event-2')

const OPTIONS: BookOptions = {
  title: 'Mariage de Léa',
  subtitle: '14 juin 2026',
  language: 'fr',
  style: 'classique',
  selection: { kind: 'all' },
  showAuthors: true,
  showCaptions: true,
  includeGuestbook: false,
  printVersion: false,
  timeZone: 'Europe/Paris',
}

const POLICY: BuildAlbumBookPolicy = {
  maxPhotos: 300,
  maxBytes: 20_000_000,
  maxPrintBytes: 50_000_000,
  maxMessages: 60,
  ttlDays: 7,
  maxTotalBytes: 100_000_000,
  maxWaitMs: 10 * 60_000,
  capNoticeDays: 30,
}

const DISPLAY_BYTES = new TextEncoder().encode('jpeg-bytes')
const THUMB_BYTES = new TextEncoder().encode('thumb-bytes')
const ORIGINAL_BYTES = new TextEncoder().encode('original-jpeg-bytes')

interface World {
  events: FakeEventRepository
  clients: FakeClientRepository
  guests: FakeGuestRepository
  photos: FakePhotoRepository
  reactions: FakeReactionRepository
  guestbook: FakeGuestbookRepository
  missions: FakeMissionRepository
  invites: FakeGuestInviteRepository
  media: InMemoryMediaStore
  books: FakeAlbumBookRepository
  bookFiles: FakeBookFileStore
  renderer: FakeBookRenderer
  clips: FakeClipJobRepository
  bus: RecordingEventBus
  clock: FakeClock
  logger: CapturingLogger
  diskHasRoom: boolean
  build: BuildNextAlbumBook
}

let world: World

const makeWorld = (policy: BuildAlbumBookPolicy = POLICY): World => {
  const clients = new FakeClientRepository()
  const photos = new FakePhotoRepository()
  const state: World = {
    clients,
    events: new FakeEventRepository({ clients }),
    guests: new FakeGuestRepository(),
    photos,
    reactions: new FakeReactionRepository(),
    guestbook: new FakeGuestbookRepository(),
    missions: new FakeMissionRepository(photos),
    invites: new FakeGuestInviteRepository(),
    media: new InMemoryMediaStore(),
    books: new FakeAlbumBookRepository(),
    bookFiles: new FakeBookFileStore(),
    renderer: new FakeBookRenderer(),
    clips: new FakeClipJobRepository(),
    bus: new RecordingEventBus(),
    clock: new FakeClock(atPlus(60 * 60_000)),
    logger: new CapturingLogger(),
    diskHasRoom: true,
    build: async () => ({ kind: 'idle' }),
  }
  state.build = makeBuildNextAlbumBook(depsOf(state, policy))
  return state
}

const depsOf = (state: World, policy: BuildAlbumBookPolicy): BuildNextAlbumBookDeps => ({
  events: state.events,
  clients: state.clients,
  guests: state.guests,
  photos: state.photos,
  reactions: state.reactions,
  guestbook: state.guestbook,
  missions: state.missions,
  invites: state.invites,
  media: state.media,
  books: state.books,
  bookFiles: state.bookFiles,
  renderer: state.renderer,
  clips: state.clips,
  bus: state.bus,
  clock: state.clock,
  logger: state.logger,
  diskHasRoom: async () => state.diskHasRoom,
  policy,
})

/** A published photograph with its `display` and `original` files on the disk (ingest writes both together). */
const seedPhoto = async (input: PhotoInput & { id: string }): Promise<void> => {
  const photo = aPhoto({ eventId: 'event-1', status: 'published', ...input })
  world.photos.seed(photo)
  if (photo.kind === 'photo') {
    await world.media.put(photo.eventId, photo.hashFor('display'), 'display', DISPLAY_BYTES)
    await world.media.put(photo.eventId, photo.hashFor('original'), 'original', ORIGINAL_BYTES)
    await world.media.put(photo.eventId, photo.hashFor('thumb'), 'thumb', THUMB_BYTES)
  }
}

const askForBook = async (
  options: Partial<BookOptions> = {},
  at = world.clock.now(),
): Promise<AlbumBook> => {
  const book = requestBook(EVENT, { ...OPTIONS, ...options }, at)
  await world.books.saveRequest(book)
  return book
}

beforeEach(() => {
  world = makeWorld()
  world.events.seed(anEvent({ id: 'event-1' }))
})

describe('buildNextAlbumBook', () => {
  it('does nothing when no book was asked for', async () => {
    expect(await world.build()).toEqual({ kind: 'idle' })
  })

  describe('one page count everywhere (spec 53)', () => {
    it.each(
      BOOK_STYLES.flatMap((style) => [false, true].map((printer) => [style, printer] as const)),
    )(
      'is the inside pages, the same on the screens and on the ready book: %s, printer %s',
      async (style, printVersion) => {
        for (let index = 0; index < 30; index += 1) {
          await seedPhoto({
            id: `p-${String(index).padStart(3, '0')}`,
            createdAt: atPlus((index < 15 ? index : 200 + index) * 60_000),
          })
        }
        await askForBook({ style, printVersion }, atPlus(1_000_000_000))
        const outcome = await world.build()
        const book = await world.books.find(EVENT)
        const inside = pageCountOf(book?.plan?.pages ?? [])
        expect(outcome).toMatchObject({ kind: 'built', pageCount: inside })
        expect(book?.pageCount).toBe(inside)
        // Folios count from the first inside page to the last one.
        expect(inside % 2).toBe(0)
        const printed = world.renderer.books.at(-1)!.input.printPages
        if (printVersion && inside >= PRINT_MIN_PAGES) expect(pageCountOf(printed!)).toBe(inside)
      },
    )
  })

  describe('a book that goes well', () => {
    /** The words the renderer pulled, page after page. */
    const pulled = (): { captions: (string | null)[]; authors: (string | null)[] } => {
      const texts = world.renderer.books[0]?.texts ?? []
      return {
        captions: texts.flatMap((t) => t.captions),
        authors: texts.flatMap((t) => t.authors),
      }
    }

    it('makes the book from a plan, oldest photograph first, and records its measures', async () => {
      await seedPhoto({ id: 'p-late', createdAt: atPlus(2_000) })
      await seedPhoto({ id: 'p-early', createdAt: atPlus(1_000), caption: 'Le gâteau' })
      await askForBook({}, atPlus(10_000))

      const outcome = await world.build()

      expect(outcome).toMatchObject({ kind: 'built', eventId: EVENT, photoCount: 2 })
      const book = await world.books.find(EVENT)
      expect(book).toMatchObject({
        status: 'done',
        photoCount: 2,
        selectedCount: 2,
        skippedCount: 0,
      })
      expect(book?.plan?.selectedCount).toBe(2)
      // the inside pages: the cover is counted apart
      expect(book?.pageCount).toBe(pageCountOf(book?.plan?.pages ?? []))
      expect((book?.pageCount ?? 1) % 2).toBe(0)
      expect(pulled().captions).toContain('Le gâteau')
      const order = world.renderer.books[0]?.photos.filter((id, i, all) => all.indexOf(id) === i)
      expect(new Set(order)).toEqual(new Set(['p-early', 'p-late']))
      expect(book?.byteSize).toBe((await world.bookFiles.stat(EVENT))?.size)
      expect(book?.printByteSize).toBeNull()
      expect(book?.expiresAt).toEqual(new Date(world.clock.now().getTime() + 7 * 86_400_000))
    })

    it('hands the renderer the style, the cover with safe text, the plan and the closing notes', async () => {
      await seedPhoto({ id: 'p1' })
      await askForBook(
        { title: 'Fête 🎉 de Léa', style: 'souvenir', selection: { kind: 'best', target: 60 } },
        atPlus(10_000),
      )

      await world.build()

      const input = world.renderer.books[0]?.input
      expect(input?.style.id).toBe('souvenir')
      expect(input?.cover).toEqual({
        title: 'Fête de Léa',
        subtitle: '14 juin 2026',
        photoId: 'p1',
        roll: [],
        backPhotoId: null,
        photoAuthor: null,
        photoTime: '23 h 00',
      })
      expect(input?.closing).toEqual({
        videosNote: null,
        voicesNote: null,
        extraMessagesNote: null,
        lastPhoto: expect.objectContaining({ author: null }),
      })
      expect(input?.timeZone).toBe('Europe/Paris')
      expect(input?.printPages).toBeNull()
      expect(input?.plan.selectedCount).toBe(1)
    })

    it('hands the renderer the roll of film and the back photograph, without what was removed (spec 53, P11)', async () => {
      for (let index = 0; index < 14; index += 1) {
        await seedPhoto({ id: `p-${index + 10}`, createdAt: atPlus(index * 120_000) })
      }
      await seedPhoto({ id: 'hidden', status: 'hidden', createdAt: atPlus(30 * 120_000) })
      await askForBook({ style: 'planche' })

      await world.build()

      const cover = world.renderer.books[0]!.input.cover
      expect(cover.roll).toHaveLength(12)
      expect(cover.roll).toContain(cover.photoId)
      expect(cover.roll).not.toContain('hidden')
      // The last one of the evening (p-23) is the closing page's: the back takes the one before.
      const last = cover.photoId === 'p-22' ? 'p-21' : 'p-22'
      expect(cover.backPhotoId).toBe(last)
    })

    it('hands the renderer the cover and the opener the host chose, over the style’s own (spec 49, PR 2)', async () => {
      await seedPhoto({ id: 'p1' })
      await askForBook(
        {
          style: 'classique',
          cover: 'cahier',
          opener: 'hour',
          selection: { kind: 'best', target: 60 },
        },
        atPlus(10_000),
      )

      await world.build()

      const input = world.renderer.books[0]?.input
      expect(input?.style.id).toBe('classique')
      expect(input?.style.cover).toBe('cahier')
      expect(input?.style.chapterOpener).toBe('hour')
    })

    it('writes the date of the first photograph as the subtitle when the host left it empty', async () => {
      await seedPhoto({ id: 'p1', createdAt: new Date('2026-06-14T10:00:00Z') })
      await askForBook({ subtitle: '', timeZone: 'UTC' }, atPlus(10_000))

      await world.build()

      expect(world.renderer.books[0]?.input.cover.subtitle).toBe('14 juin 2026')
    })

    it('writes the date of the party, not of the first photograph, when the event has one', async () => {
      world.events.seed(anEvent({ id: 'event-1', startsAt: new Date('2026-06-20T19:00:00Z') }))
      await seedPhoto({ id: 'p1', createdAt: new Date('2026-06-14T10:00:00Z') })
      await askForBook({ subtitle: '', timeZone: 'UTC' }, atPlus(10_000))

      await world.build()

      expect(world.renderer.books[0]?.input.cover.subtitle).toBe('20 juin 2026')
    })

    it('writes the date and the hours in the zone of the evening, not in the one the book was asked from (spec 54)', async () => {
      // 20 June in Auckland, no hour given: noon there, still 19 June in Los Angeles.
      world.events.seed(
        anEvent({
          id: 'event-1',
          startsAt: new Date('2026-06-20T00:00:00Z'),
          timeZone: 'Pacific/Auckland',
        }),
      )
      await seedPhoto({ id: 'p1', createdAt: new Date('2026-06-20T08:00:00Z') })
      await askForBook({ subtitle: '', timeZone: 'America/Los_Angeles' }, atPlus(10_000))

      await world.build()

      const input = world.renderer.books[0]!.input
      expect(input.timeZone).toBe('Pacific/Auckland')
      expect(input.cover.subtitle).toBe('20 juin 2026')
      expect(input.cover.photoTime).toBe('20 h 00')
    })

    it('gives the renderer the guest book object the host chose, else the style’s own look (spec 49)', async () => {
      await seedPhoto({ id: 'p1' })
      await askForBook({ style: 'classique', guestbook: 'postcards' })
      await world.build()
      expect(world.renderer.books[0]?.input.guestbook).toBe('postcards')
    })

    it('reads the colours of the theme of the event', async () => {
      await seedPhoto({ id: 'p1' })
      await askForBook({ style: 'magazine' })

      await world.build()

      const colours = world.renderer.books[0]?.input.colours
      expect(colours?.paper).toBe('#ffffff')
      expect(colours?.accent).toMatch(/^#[0-9a-f]{6}$/)
    })

    it('says in the language of the book how many videos are left out, and counts none as a photo', async () => {
      await seedPhoto({ id: 'p1' })
      await seedPhoto({ id: 'clip-1', clip: {} })
      await seedPhoto({ id: 'clip-2', clip: {} })
      await askForBook({ language: 'en' })

      const outcome = await world.build()

      expect(outcome).toMatchObject({ photoCount: 1 })
      expect(world.renderer.books[0]?.input.closing.videosNote).toBe(
        '2 videos from this event are not in this book',
      )
    })

    it('names the guest only when the host asked for names, and never invents one', async () => {
      world.guests.seed(aGuest({ id: 'guest-1', eventId: 'event-1', displayName: 'Zoë 🎉' }))
      world.guests.seed(aGuest({ id: 'guest-2', eventId: 'event-1', displayName: null }))
      await seedPhoto({ id: 'p1', createdAt: atPlus(1), author: { kind: 'guest', id: 'guest-1' } })
      await seedPhoto({ id: 'p2', createdAt: atPlus(2), author: { kind: 'guest', id: 'guest-2' } })
      await seedPhoto({ id: 'p3', createdAt: atPlus(3), author: { kind: 'host', id: 'user-1' } })
      await askForBook()

      await world.build()

      expect(pulled().authors.filter((a) => a !== null)).toEqual(['Zoë'])
      expect(pulled().authors.filter((a) => a === null)).toHaveLength(2)
    })

    it('leaves out the names, and the captions, when the host turned them off', async () => {
      world.guests.seed(aGuest({ id: 'guest-1', eventId: 'event-1', displayName: 'Zoë' }))
      await seedPhoto({
        id: 'p1',
        caption: 'Secret',
        author: { kind: 'guest', id: 'guest-1' },
      })
      await askForBook({ showAuthors: false, showCaptions: false })

      await world.build()

      expect(pulled().captions.every((c) => c === null)).toBe(true)
      expect(pulled().authors.every((a) => a === null)).toBe(true)
    })

    it('signs the cover photograph with its guest only when the host asked for names', async () => {
      world.guests.seed(aGuest({ id: 'guest-1', eventId: 'event-1', displayName: 'Zoë 🎉' }))
      await seedPhoto({ id: 'p1', author: { kind: 'guest', id: 'guest-1' } })
      await askForBook()
      await world.build()
      expect(world.renderer.books[0]?.input.cover.photoAuthor).toBe('Zoë')
    })

    it('leaves the cover photograph unsigned when the host turned names off', async () => {
      world.guests.seed(aGuest({ id: 'guest-1', eventId: 'event-1', displayName: 'Zoë' }))
      await seedPhoto({ id: 'p1', author: { kind: 'guest', id: 'guest-1' } })
      await askForBook({ showAuthors: false })
      await world.build()
      expect(world.renderer.books[0]?.input.cover.photoAuthor).toBeNull()
    })

    it('leaves the cover photograph unsigned when the host took it', async () => {
      await seedPhoto({ id: 'p1', author: { kind: 'host', id: 'user-1' } })
      await askForBook()
      await world.build()
      expect(world.renderer.books[0]?.input.cover.photoAuthor).toBeNull()
    })

    it('draws a caption that is only emoji as no caption at all', async () => {
      await seedPhoto({ id: 'p1', caption: '🎉🎉' })
      await askForBook()

      await world.build()

      expect(pulled().captions.every((c) => c === null)).toBe(true)
    })

    it('puts in only what is published: never pending, rejected or hidden', async () => {
      await seedPhoto({ id: 'ok' })
      await seedPhoto({ id: 'pending', status: 'pending' })
      await seedPhoto({ id: 'rejected', status: 'rejected' })
      await seedPhoto({ id: 'hidden', status: 'hidden' })
      await askForBook()

      expect(await world.build()).toMatchObject({ photoCount: 1 })
    })

    it('freezes the book at the instant it was asked for: a later photograph is not in it', async () => {
      await seedPhoto({ id: 'before', createdAt: atPlus(1_000) })
      await seedPhoto({ id: 'after', createdAt: atPlus(5_000) })
      await askForBook({}, atPlus(2_000))

      expect(await world.build()).toMatchObject({ photoCount: 1 })
    })

    it('never puts another event’s photograph in the book', async () => {
      world.events.seed(anEvent({ id: 'event-2', slug: 'autre', joinCode: 'B4N9PT' }))
      await seedPhoto({ id: 'mine' })
      const theirs = aPhoto({ id: 'theirs', eventId: 'event-2', status: 'published' })
      world.photos.seed(theirs)
      await world.media.put(OTHER_EVENT, theirs.hashFor('display'), 'display', DISPLAY_BYTES)
      await askForBook()

      expect(await world.build()).toMatchObject({ photoCount: 1 })
      expect(new Set(world.renderer.books[0]?.photos)).toEqual(new Set(['mine']))
    })

    it('skips a photograph whose file is missing, says so, and counts it', async () => {
      await seedPhoto({ id: 'ok', createdAt: atPlus(1) })
      world.photos.seed(
        aPhoto({ id: 'ghost', eventId: 'event-1', status: 'published', createdAt: atPlus(2) }),
      )
      await askForBook()

      const outcome = await world.build()

      expect(outcome).toMatchObject({ kind: 'built', photoCount: 1 })
      expect((await world.books.find(EVENT))?.skippedCount).toBe(1)
    })

    it('fails the book as unavailable when a file vanished between the first pass and the render, and keeps no file', async () => {
      await seedPhoto({ id: 'ok', createdAt: atPlus(1) })
      await seedPhoto({ id: 'gone-later', createdAt: atPlus(2) })
      const gone = aPhoto({ id: 'gone-later', eventId: 'event-1' })
      await askForBook()
      const realRead = world.media.read.bind(world.media)
      world.media.read = async (eventId, hash, variant) =>
        hash.value === gone.hashFor('display').value ? null : realRead(eventId, hash, variant)

      const outcome = await world.build()

      expect(outcome).toMatchObject({ kind: 'failed', code: 'unavailable' })
      expect(world.bookFiles.has(EVENT)).toBe(false)
      expect(await world.books.find(EVENT)).toMatchObject({
        status: 'failed',
        failureCode: 'unavailable',
        plan: null,
      })
    })

    it('announces the book to the console when it starts and when it ends, and logs no title nor caption', async () => {
      await seedPhoto({ id: 'p1', caption: 'Un secret' })
      await askForBook()

      await world.build()

      expect(world.bus.published.filter((fact) => fact.type === 'book.changed')).toHaveLength(2)
      expect(JSON.stringify(world.logger.lines)).not.toContain('Un secret')
      expect(JSON.stringify(world.logger.lines)).not.toContain('Mariage de Léa')
    })

    it('does not let the book outlive the purge date of the album', async () => {
      world.events.seed(
        anEvent({
          id: 'event-1',
          status: 'closed',
          closedAt: atPlus(0),
          settings: { retentionDays: 1 },
        }),
      )
      await seedPhoto({ id: 'p1' })
      await askForBook()

      await world.build()

      const book = await world.books.find(EVENT)
      expect(book?.expiresAt?.getTime()).toBeLessThan(
        (book?.doneAt?.getTime() ?? 0) + 7 * 86_400_000,
      )
    })
  })

  describe('waiting behind the transcoder (one core)', () => {
    it('waits while a clip is being transcoded and the request is recent', async () => {
      await seedPhoto({ id: 'p1' })
      await askForBook({}, world.clock.now())
      world.clips.seed(aClipJob({ id: 'job-1', eventId: 'event-1', status: 'queued' }))

      expect(await world.build()).toEqual({ kind: 'waiting' })
      expect((await world.books.find(EVENT))?.status).toBe('queued')
    })

    it('starts anyway once the request has waited the whole allowance', async () => {
      await seedPhoto({ id: 'p1' })
      await askForBook({}, world.clock.now())
      world.clips.seed(aClipJob({ id: 'job-1', eventId: 'event-1', status: 'queued' }))
      world.clock.advance(10 * 60_000)

      expect(await world.build()).toMatchObject({ kind: 'built' })
    })

    it('does not wait when no clip is active', async () => {
      await seedPhoto({ id: 'p1' })
      await askForBook({}, world.clock.now())

      expect(await world.build()).toMatchObject({ kind: 'built' })
    })
  })

  describe('an event nobody may be given a book of any more', () => {
    it('fails a book of a suspended client as unavailable, and the queue moves on', async () => {
      world.events.seed(anEvent({ id: 'event-1', clientSuspendedAt: AT }))
      await seedPhoto({ id: 'p1' })
      await askForBook()

      expect(await world.build()).toEqual({ kind: 'failed', eventId: EVENT, code: 'unavailable' })
      expect(await world.books.find(EVENT)).toMatchObject({
        status: 'failed',
        failureCode: 'unavailable',
      })
      expect(await world.books.findNextQueued()).toBeNull()
    })

    it('fails a book of an event the operator took down', async () => {
      await world.events.setTakenDown(EVENT, AT)
      await seedPhoto({ id: 'p1' })
      await askForBook()

      expect(await world.build()).toMatchObject({ kind: 'failed', code: 'unavailable' })
    })

    it('fails a book of a client whose plan no longer has books', async () => {
      world = makeWorld()
      world.clients.seed(aClient({ id: 'client-1', ceilings: { booksAllowed: false } }))
      world.events.seed(anEvent({ id: 'event-1', clientId: 'client-1' }))
      await seedPhoto({ id: 'p1' })
      await askForBook()

      expect(await world.build()).toMatchObject({ kind: 'failed', code: 'unavailable' })
    })

    it('makes the book of a client whose plan has books', async () => {
      world = makeWorld()
      world.clients.seed(aClient({ id: 'client-1' }))
      world.events.seed(anEvent({ id: 'event-1', clientId: 'client-1' }))
      await seedPhoto({ id: 'p1' })
      await askForBook()

      expect(await world.build()).toMatchObject({ kind: 'built' })
    })

    it('fails a book whose event disappeared', async () => {
      await world.events.delete(EVENT)
      await askForBook()

      expect(await world.build()).toMatchObject({ kind: 'failed', code: 'unavailable' })
    })

    it('fails the book when the event is taken down during the render, before the closing page', async () => {
      await seedPhoto({ id: 'p1' })
      await askForBook()
      const realRead = world.media.read.bind(world.media)
      world.media.read = async (eventId, hash, variant) => {
        await world.events.setTakenDown(EVENT, AT)
        return realRead(eventId, hash, variant)
      }

      expect(await world.build()).toMatchObject({ kind: 'failed', code: 'unavailable' })
      expect(world.bookFiles.has(EVENT)).toBe(false)
    })

    it('fails the book when the disk has no room', async () => {
      await seedPhoto({ id: 'p1' })
      await askForBook()
      world.diskHasRoom = false

      expect(await world.build()).toMatchObject({ kind: 'failed', code: 'unavailable' })
      expect(world.renderer.books).toHaveLength(0)
    })
  })

  describe('limits, judged before anything is rendered', () => {
    it('fails an empty book as empty', async () => {
      await askForBook()

      expect(await world.build()).toMatchObject({ kind: 'failed', code: 'empty' })
    })

    it('fails a book with only clips as empty', async () => {
      await seedPhoto({ id: 'clip-1', clip: {} })
      await askForBook()

      expect(await world.build()).toMatchObject({ kind: 'failed', code: 'empty' })
    })

    it('allows exactly the photo ceiling and refuses one more', async () => {
      world = makeWorld({ ...POLICY, maxPhotos: 2 })
      world.events.seed(anEvent({ id: 'event-1' }))
      await seedPhoto({ id: 'p1', createdAt: atPlus(1) })
      await seedPhoto({ id: 'p2', createdAt: atPlus(2) })
      await askForBook()
      expect(await world.build()).toMatchObject({ kind: 'built', photoCount: 2 })

      await seedPhoto({ id: 'p3', createdAt: atPlus(3) })
      await askForBook({}, atPlus(10))

      expect(await world.build()).toMatchObject({ kind: 'failed', code: 'tooLarge' })
    })

    it('fails a book that would weigh too much, before rendering it', async () => {
      world = makeWorld({ ...POLICY, maxBytes: 4 })
      world.events.seed(anEvent({ id: 'event-1' }))
      await seedPhoto({ id: 'p1' })
      await seedPhoto({ id: 'p2', createdAt: atPlus(1) })
      await askForBook()

      expect(await world.build()).toMatchObject({ kind: 'failed', code: 'tooLarge' })
      expect(world.renderer.books).toHaveLength(0)
    })

    it('fails a book the box has no room to keep next to the others', async () => {
      world = makeWorld({ ...POLICY, maxTotalBytes: 3_000_000 })
      world.events.seed(
        anEvent({ id: 'event-1' }),
        anEvent({ id: 'event-2', slug: 'event-two-slug', joinCode: 'B4N9PT' }),
      )
      await seedPhoto({ id: 'p1' })
      await askForBook()
      world.renderer.paddingBytes = 2_500_000
      expect(await world.build()).toMatchObject({ kind: 'built' })

      world.renderer.paddingBytes = 0
      const second = requestBook(OTHER_EVENT, OPTIONS, atPlus(5))
      await world.books.saveRequest(second)
      const theirs = aPhoto({ id: 'theirs', eventId: 'event-2', status: 'published' })
      world.photos.seed(theirs)
      await world.media.put(OTHER_EVENT, theirs.hashFor('display'), 'display', new Uint8Array(40))

      expect(await world.build()).toMatchObject({ kind: 'failed', code: 'unavailable' })
    })

    it('fails a book that grows past the ceiling while it is written, and leaves no file', async () => {
      world = makeWorld({ ...POLICY, maxBytes: 100 })
      world.events.seed(anEvent({ id: 'event-1' }))
      await seedPhoto({ id: 'p1' })
      await askForBook()
      world.renderer.paddingBytes = 500

      expect(await world.build()).toMatchObject({ kind: 'failed', code: 'tooLarge' })
      expect(world.bookFiles.has(EVENT)).toBe(false)
    })
  })

  describe('a failure of the render', () => {
    it('fails the book as unexpected, writes no file and logs without the cause’s text', async () => {
      await seedPhoto({ id: 'p1' })
      await askForBook()
      world.renderer.failsAfter = 0
      world.renderer.failure = new Error('secret /path/to/file')

      expect(await world.build()).toMatchObject({ kind: 'failed', code: 'unexpected' })
      expect(world.bookFiles.has(EVENT)).toBe(false)
      expect(JSON.stringify(world.logger.lines)).not.toContain('secret')
    })

    it('fails a book as unexpected when the failure is a domain error it does not know', async () => {
      await seedPhoto({ id: 'p1' })
      await askForBook()
      world.renderer.failsAfter = 0
      world.renderer.failure = DomainError.invalid('something.else')

      expect(await world.build()).toMatchObject({ kind: 'failed', code: 'unexpected' })
    })

    it('records no failure on a book the host deleted during a render that then failed', async () => {
      await seedPhoto({ id: 'p1' })
      await askForBook()
      const realRead = world.media.read.bind(world.media)
      world.media.read = async (eventId, hash, variant) => {
        await world.books.delete(EVENT)
        return realRead(eventId, hash, variant)
      }
      world.renderer.failsAfter = 1
      await seedPhoto({ id: 'p2', createdAt: atPlus(1) })

      expect(await world.build()).toMatchObject({ kind: 'failed', code: 'unexpected' })
      expect(await world.books.find(EVENT)).toBeNull()
    })

    it('records no failure on a book the host asked for again during a render that then failed', async () => {
      await seedPhoto({ id: 'p1' })
      await askForBook()
      const realRead = world.media.read.bind(world.media)
      world.media.read = async (eventId, hash, variant) => {
        await world.books.saveRequest(requestBook(EVENT, OPTIONS, atPlus(9_000_000)))
        return realRead(eventId, hash, variant)
      }
      world.renderer.failsAfter = 1
      await seedPhoto({ id: 'p2', createdAt: atPlus(1) })

      await world.build()

      expect((await world.books.find(EVENT))?.status).toBe('queued')
    })

    it('can be asked again after a failure, which is a new request', async () => {
      await seedPhoto({ id: 'p1' })
      await askForBook()
      world.renderer.failsAfter = 0
      await world.build()
      world.renderer.failsAfter = null

      await askForBook({}, atPlus(5_000_000))

      expect(await world.build()).toMatchObject({ kind: 'built' })
    })
  })

  describe('a failure after the claim, before the render (BUG-26)', () => {
    it('gives the book up as unexpected when the disk probe throws, instead of leaving it running', async () => {
      await seedPhoto({ id: 'p1' })
      await askForBook()
      const probe = new Error('statfs: secret /path')
      const failing = makeBuildNextAlbumBook({
        ...depsOf(world, POLICY),
        diskHasRoom: async () => {
          throw probe
        },
      })

      expect(await failing()).toMatchObject({ kind: 'failed', eventId: EVENT, code: 'unexpected' })
      expect((await world.books.find(EVENT))?.status).toBe('failed')
      expect(JSON.stringify(world.logger.lines)).not.toContain('secret')
    })

    it('gives the book up when a read of the album throws, keeping a domain error’s own code', async () => {
      await seedPhoto({ id: 'p1' })
      await askForBook()
      world.media.stat = async () => {
        throw DomainError.unexpected('book.unavailable')
      }

      expect(await world.build()).toMatchObject({ kind: 'failed', code: 'unavailable' })
      expect((await world.books.find(EVENT))?.status).toBe('failed')
    })

    it('leaves the row running when it was the shutdown that interrupted it', async () => {
      await seedPhoto({ id: 'p1' })
      await askForBook()
      const stop = new AbortController()
      world.media.stat = async () => {
        stop.abort()
        throw new Error('interrupted')
      }

      expect(await world.build(stop.signal)).toEqual({ kind: 'aborted', eventId: EVENT })
      expect((await world.books.find(EVENT))?.status).toBe('running')
    })
  })

  describe('a fact that arrives while the book renders', () => {
    it('ends the book stale, never done, and deletes the file, when a photograph left meanwhile', async () => {
      await seedPhoto({ id: 'p1' })
      await askForBook()
      const realRead = world.media.read.bind(world.media)
      world.media.read = async (eventId, hash, variant) => {
        await world.books.invalidate(EVENT, 'photoRemoved', world.clock.now())
        return realRead(eventId, hash, variant)
      }

      expect(await world.build()).toEqual({ kind: 'stale', eventId: EVENT })
      expect(await world.books.find(EVENT)).toMatchObject({
        status: 'stale',
        staleReason: 'photoRemoved',
      })
      expect(world.bookFiles.has(EVENT)).toBe(false)
    })

    it('deletes the file when the host deleted the book while it rendered', async () => {
      await seedPhoto({ id: 'p1' })
      await askForBook()
      const realRead = world.media.read.bind(world.media)
      world.media.read = async (eventId, hash, variant) => {
        await world.books.delete(EVENT)
        return realRead(eventId, hash, variant)
      }

      expect(await world.build()).toEqual({ kind: 'superseded', eventId: EVENT })
      expect(world.bookFiles.has(EVENT)).toBe(false)
    })

    it('deletes the file when the host asked again while it rendered', async () => {
      await seedPhoto({ id: 'p1' })
      await askForBook()
      const realRead = world.media.read.bind(world.media)
      world.media.read = async (eventId, hash, variant) => {
        await world.books.saveRequest(requestBook(EVENT, OPTIONS, atPlus(9_000_000)))
        return realRead(eventId, hash, variant)
      }

      expect(await world.build()).toEqual({ kind: 'superseded', eventId: EVENT })
      expect(world.bookFiles.has(EVENT)).toBe(false)
    })
  })

  describe('shutdown', () => {
    it('stops at the next photograph, leaves the row running for the boot to re-queue, and keeps no file', async () => {
      await seedPhoto({ id: 'p1' })
      await askForBook()
      const stop = new AbortController()
      const realRead = world.media.read.bind(world.media)
      world.media.read = async (eventId, hash, variant) => {
        stop.abort()
        return realRead(eventId, hash, variant)
      }
      await seedPhoto({ id: 'p2', createdAt: atPlus(1) })

      expect(await world.build(stop.signal)).toEqual({ kind: 'aborted', eventId: EVENT })
      expect((await world.books.find(EVENT))?.status).toBe('running')
      expect(world.bookFiles.has(EVENT)).toBe(false)
    })
  })

  it('walks an album longer than one page of rows', async () => {
    world = makeWorld({ ...POLICY, maxBytes: 900_000_000, maxTotalBytes: 2_000_000_000 })
    world.events.seed(anEvent({ id: 'event-1' }))
    for (let index = 0; index < 205; index += 1) {
      await seedPhoto({ id: `p-${String(index).padStart(3, '0')}`, createdAt: atPlus(index) })
    }
    await askForBook()

    const outcome = await world.build()
    expect(outcome).toMatchObject({ kind: 'built', photoCount: 205 })
    expect(outcome.kind === 'built' && outcome.pageCount > 60 && outcome.pageCount % 2 === 0).toBe(
      true,
    )
  })

  it('does nothing when another process claimed the book first', async () => {
    await seedPhoto({ id: 'p1' })
    await askForBook()
    world.books.claimNext = async () => null

    expect(await world.build()).toEqual({ kind: 'idle' })
  })

  it('replaces the older file of a rebuilt book', async () => {
    await seedPhoto({ id: 'p1' })
    world.bookFiles.seed(EVENT, new TextEncoder().encode('older'))
    await askForBook()

    await world.build()

    expect((await world.bookFiles.stat(EVENT))?.size).not.toBe(5)
  })

  it('reads only the display rendition of a photograph, and its thumb to measure the light', async () => {
    await seedPhoto({ id: 'p1' })
    await askForBook()
    const read: string[] = []
    const realRead = world.media.read.bind(world.media)
    world.media.read = async (eventId, hash, variant) => {
      read.push(variant)
      return realRead(eventId, hash, variant)
    }

    await world.build()

    expect(read.length).toBeGreaterThan(0)
    expect(new Set(read)).toEqual(new Set(['display', 'thumb']))
  })

  describe('the plan (spec 26)', () => {
    const photosOf = async (count: number, over: Partial<PhotoInput> = {}): Promise<void> => {
      for (let index = 0; index < count; index += 1) {
        await seedPhoto({
          id: `p-${String(index).padStart(3, '0')}`,
          createdAt: atPlus(index * 120_000),
          author: { kind: 'guest', id: `guest-${index % 9}` },
          ...over,
        })
      }
    }

    it('makes a book of a selection of an event larger than the photo ceiling, and refuses "all" for it', async () => {
      world = makeWorld({ ...POLICY, maxPhotos: 60, maxBytes: 900_000_000, maxTotalBytes: 2e9 })
      world.events.seed(anEvent({ id: 'event-1' }))
      await photosOf(70)
      await askForBook({ selection: { kind: 'best', target: 60 } }, atPlus(1_000_000_000))

      const built = await world.build()

      expect(built).toMatchObject({ kind: 'built', photoCount: 60 })
      expect(await world.books.find(EVENT)).toMatchObject({ selectedCount: 60 })

      await askForBook({ selection: { kind: 'all' } }, atPlus(2_000_000_000))
      expect(await world.build()).toMatchObject({ kind: 'failed', code: 'tooLarge' })
    })

    it('reads the hearts once, at the first pass, and freezes them in the plan', async () => {
      await photosOf(3)
      world.reactions.seed(
        aReaction({ id: 'r1', photoId: 'p-001', guestId: 'guest-a' }),
        aReaction({ id: 'r2', photoId: 'p-001', guestId: 'guest-b' }),
      )
      let reads = 0
      const real = world.reactions.countsForEvent.bind(world.reactions)
      world.reactions.countsForEvent = async (eventId) => {
        reads += 1
        return real(eventId)
      }
      await askForBook()

      await world.build()

      expect(reads).toBe(1)
      const plan = (await world.books.find(EVENT))?.plan
      expect(plan?.hearts).toEqual({ 'p-001': 2 })
      expect(plan?.counts.hearts).toBe(2)
    })

    it('counts the evening on the event: photographs, photographers, videos', async () => {
      await photosOf(4)
      await seedPhoto({ id: 'clip-1', clip: {} })
      await askForBook()

      await world.build()

      expect((await world.books.find(EVENT))?.plan?.counts).toMatchObject({
        photos: 4,
        photographers: 4,
        videos: 1,
        messages: 0,
        voices: 0,
      })
    })

    describe('the guest book', () => {
      const written = (id: string, minutes: number, text = `Mot ${id}`) =>
        aGuestbookEntry({
          id,
          eventId: 'event-1',
          guestId: 'guest-1',
          text,
          createdAt: atPlus(minutes),
          moderation: 'auto',
        })

      it('puts the published messages of the snapshot in the book, and no other, when the host asks', async () => {
        await photosOf(3)
        world.guestbook.seed(
          written('m-before', 5),
          written('m-after', 5_000_000),
          aGuestbookEntry({ id: 'm-pending', eventId: 'event-1', guestId: 'guest-1' }),
        )
        await askForBook({ includeGuestbook: true }, atPlus(60_000))

        await world.build()

        const plan = (await world.books.find(EVENT))?.plan
        const ids = plan?.pages.flatMap((page) => page.messageIds ?? [])
        expect(ids).toEqual(['m-before'])
        const texts = world.renderer.books[0]?.texts.flatMap((t) => t.messages.map((m) => m.text))
        expect(texts).toEqual(['Mot m-before'])
      })

      it('keeps a guillemet with its word in a message page', async () => {
        await photosOf(3)
        world.guestbook.seed(written('m1', 5, 'On dit « bravo » !'))
        await askForBook({ includeGuestbook: true }, atPlus(60_000))

        await world.build()

        const texts = world.renderer.books[0]?.texts.flatMap((t) => t.messages.map((m) => m.text))
        const kept = String.fromCharCode(0xa0)
        expect(texts).toEqual([`On dit «${kept}bravo${kept}»${kept}!`])
      })

      it('reads no message when the host did not ask for the guest book', async () => {
        await photosOf(3)
        world.guestbook.seed(written('m1', 5))
        await askForBook({ includeGuestbook: false })

        await world.build()

        expect((await world.books.find(EVENT))?.plan?.counts.messages).toBe(0)
        expect(world.renderer.books[0]?.texts.every((t) => t.messages.length === 0)).toBe(true)
      })

      it('counts a voice message and says it is not in the book, and never prints it', async () => {
        await photosOf(3)
        world.guestbook.seed(
          written('m1', 5),
          aVoiceEntry({
            id: 'v1',
            state: 'ready',
            eventId: 'event-1',
            guestId: 'guest-1',
            moderation: 'auto',
            createdAt: atPlus(6),
          }),
        )
        await askForBook({ includeGuestbook: true })

        await world.build()

        const book = await world.books.find(EVENT)
        expect(book?.plan?.counts).toMatchObject({ messages: 1, voices: 1 })
        expect(book?.plan?.pages.flatMap((p) => p.messageIds ?? [])).toEqual(['m1'])
        expect(world.renderer.books[0]?.input.closing.voicesNote).toContain('vocal')
      })

      it('names the author of a message only when the host asked for names', async () => {
        world.guests.seed(aGuest({ id: 'guest-1', eventId: 'event-1', displayName: 'Zoë' }))
        await photosOf(3)
        world.guestbook.seed(written('m1', 5))
        await askForBook({ includeGuestbook: true, showAuthors: true })
        await world.build()
        const named = world.renderer.books[0]?.texts.flatMap((t) => t.messages.map((m) => m.author))

        world.renderer.books.length = 0
        await askForBook({ includeGuestbook: true, showAuthors: false }, atPlus(10_000_000))
        await world.build()
        const anonymous = world.renderer.books[0]?.texts.flatMap((t) =>
          t.messages.map((m) => m.author),
        )

        expect(named).toEqual(['Zoë'])
        expect(anonymous).toEqual([null])
      })

      it('gives a message alone on its page the photograph of the same guest, only with names', async () => {
        world.guests.seed(aGuest({ id: 'guest-1', eventId: 'event-1', displayName: 'Zoë' }))
        await photosOf(3)
        world.guestbook.seed(written('m1', 5))
        await askForBook({ includeGuestbook: true, showAuthors: true })
        await world.build()
        const shown = world.renderer.books[0]?.texts.flatMap((t) =>
          t.messagePhoto ? [t.messagePhoto] : [],
        )

        world.renderer.books.length = 0
        await askForBook({ includeGuestbook: true, showAuthors: false }, atPlus(10_000_000))
        await world.build()
        const anonymous = world.renderer.books[0]?.texts.flatMap((t) =>
          t.messagePhoto ? [t.messagePhoto] : [],
        )

        expect(shown).toHaveLength(1)
        expect(shown?.[0]?.caption).toContain('Une photo de Zoë, ')
        expect(anonymous).toEqual([])
      })

      it('says how many messages are left in the album export when the book holds the first 60', async () => {
        await photosOf(3)
        for (let index = 0; index < 65; index += 1) {
          world.guestbook.seed(
            aGuestbookEntry({
              id: `m-${String(index).padStart(2, '0')}`,
              eventId: 'event-1',
              guestId: `guest-${index % 9}`,
              text: `Mot ${index}`,
              createdAt: atPlus(index),
              moderation: 'auto',
            }),
          )
        }
        await askForBook({ includeGuestbook: true })

        await world.build()

        expect((await world.books.find(EVENT))?.plan).toMatchObject({
          includedMessages: 60,
          extraMessages: 5,
        })
        expect(world.renderer.books[0]?.input.closing.extraMessagesNote).toContain('5')
      })
    })

    it('keeps only the first maxMessages messages when the box lowers the ceiling', async () => {
      world = makeWorld({ ...POLICY, maxMessages: 3 })
      world.events.seed(anEvent({ id: 'event-1' }))
      await photosOf(3)
      for (let index = 0; index < 5; index += 1) {
        world.guestbook.seed(
          aGuestbookEntry({
            id: `m-${index}`,
            eventId: 'event-1',
            guestId: `guest-${index}`,
            text: `Mot ${index}`,
            createdAt: atPlus(index),
            moderation: 'auto',
          }),
        )
      }
      await askForBook({ includeGuestbook: true })

      await world.build()

      expect((await world.books.find(EVENT))?.plan).toMatchObject({
        includedMessages: 3,
        extraMessages: 2,
      })
    })

    describe('the printer version', () => {
      it('is drawn from the same plan, and its two files are measured together', async () => {
        await photosOf(3)
        world.renderer.printPaddingBytes = 10
        await askForBook({ printVersion: true })

        await world.build()

        const book = await world.books.find(EVENT)
        const interior = await world.bookFiles.stat(EVENT, 'printInterior')
        const cover = await world.bookFiles.stat(EVENT, 'printCover')
        expect(interior).not.toBeNull()
        expect(book?.printByteSize).toBe((interior?.size ?? 0) + (cover?.size ?? 0))
        expect(book?.printSkipped).toBeNull()
        const printed = world.renderer.books[0]?.input.printPages
        expect(printed).not.toBeNull()
        expect(printed?.length).toBeGreaterThanOrEqual(24)
      })

      it('hands the renderer the preset the host chose, and none when the host chose none (standard)', async () => {
        await photosOf(3)
        await askForBook({ printVersion: true, printPreset: 'layflat' })
        await world.build()
        expect(world.renderer.books[0]?.input.printPreset).toBe('layflat')
      })

      it('plans the printer pages with the chosen preset: a layflat book keeps its double pages, a glued one splits them', async () => {
        for (let index = 0; index < 30; index += 1) {
          await seedPhoto({
            id: `p-${String(index).padStart(3, '0')}`,
            createdAt: atPlus((index < 15 ? index : 200 + index) * 60_000),
            author: { kind: 'guest', id: `guest-${index % 9}` },
            width: 3840,
            height: 2160,
          })
        }
        const wides = async (printPreset: 'layflat' | 'glued'): Promise<number> => {
          await askForBook(
            { printVersion: true, style: 'magazine', printPreset },
            atPlus(1_000_000_000 * (printPreset === 'glued' ? 1 : 2)),
          )
          await world.build()
          const books = world.renderer.books
          return books[books.length - 1]!.input.printPages!.filter((p) => p.template === 'wide')
            .length
        }
        expect(await wides('glued')).toBe(0)
        expect(await wides('layflat')).toBeGreaterThan(0)
      })

      it('says nothing of a preset for a book that never chose one', async () => {
        await photosOf(3)
        await askForBook({ printVersion: true })
        await world.build()
        expect(world.renderer.books[0]?.input).not.toHaveProperty('printPreset')
      })

      it('draws from the original when a printer version is made, and from the display file for a screen book alone', async () => {
        await photosOf(3)
        const read: string[] = []
        const realRead = world.media.read.bind(world.media)
        world.media.read = async (eventId, hash, variant) => {
          read.push(variant)
          return realRead(eventId, hash, variant)
        }
        await askForBook({ printVersion: true })
        await world.build()
        const printed = world.renderer.books[0]
        expect(printed?.sources.length).toBeGreaterThan(0)
        expect(new Set(printed?.sources)).toEqual(new Set(['original']))
        expect(new Set(read)).toEqual(new Set(['original', 'thumb']))
        read.length = 0

        await world.books.delete(EVENT)
        await askForBook({ printVersion: false }, atPlus(1_000_000_000))
        await world.build()

        const screen = world.renderer.books[1]
        expect(screen?.sources.length).toBeGreaterThan(0)
        expect(new Set(screen?.sources)).toEqual(new Set(['display']))
        expect(read).not.toContain('original')
      })

      it('hands the renderer the thumb of a photograph to measure its light, never its original', async () => {
        await photosOf(2)
        const read: string[] = []
        const realRead = world.media.read.bind(world.media)
        world.media.read = async (eventId, hash, variant) => {
          read.push(variant)
          return realRead(eventId, hash, variant)
        }
        await askForBook({ printVersion: false })

        await world.build()

        expect(read).toContain('thumb')
        expect(world.renderer.books[0]?.photos.length).toBeGreaterThan(0)
      })

      it('measures a photograph that has no thumb on its display file', async () => {
        await seedPhoto({ id: 'old', createdAt: atPlus(1) })
        const old = aPhoto({ id: 'old', eventId: 'event-1' })
        await askForBook({ printVersion: false })
        const read: string[] = []
        const realRead = world.media.read.bind(world.media)
        world.media.read = async (eventId, hash, variant) => {
          read.push(variant)
          return variant === 'thumb' && hash.value === old.hashFor('thumb').value
            ? null
            : realRead(eventId, hash, variant)
        }

        const outcome = await world.build()

        expect(outcome).toMatchObject({ kind: 'built' })
        expect(read).toContain('thumb')
      })

      it('fails the book as unavailable when a photograph has neither a thumb nor a display file to measure', async () => {
        await seedPhoto({ id: 'ok', createdAt: atPlus(1) })
        await askForBook({ printVersion: false })
        const realRead = world.media.read.bind(world.media)
        world.media.read = async (eventId, hash, variant) =>
          variant === 'thumb' || variant === 'display' ? null : realRead(eventId, hash, variant)

        const outcome = await world.build()

        expect(outcome).toMatchObject({ kind: 'failed', code: 'unavailable' })
      })

      it('fails the book as unavailable when only the original is gone', async () => {
        await seedPhoto({ id: 'ok', createdAt: atPlus(1) })
        await seedPhoto({ id: 'no-original', createdAt: atPlus(2) })
        const gone = aPhoto({ id: 'no-original', eventId: 'event-1' })
        await askForBook({ printVersion: true })
        const realRead = world.media.read.bind(world.media)
        world.media.read = async (eventId, hash, variant) =>
          variant === 'original' && hash.value === gone.hashFor('original').value
            ? null
            : realRead(eventId, hash, variant)

        const outcome = await world.build()

        expect(outcome).toMatchObject({ kind: 'failed', code: 'unavailable' })
      })

      it('is not asked of the renderer when the host did not ask for it', async () => {
        await photosOf(3)
        await askForBook({ printVersion: false })

        await world.build()

        expect(world.renderer.books[0]?.input.printPages).toBeNull()
        expect(world.bookFiles.has(EVENT, 'printInterior')).toBe(false)
        expect((await world.books.find(EVENT))?.printByteSize).toBeNull()
      })

      it('is skipped, the screen book being made, when the plan has more than 200 pages', async () => {
        world = makeWorld({ ...POLICY, maxBytes: 900_000_000, maxTotalBytes: 2e9 })
        world.events.seed(anEvent({ id: 'event-1' }))
        await photosOf(260, { width: 6000, height: 2000 })
        await askForBook({ printVersion: true }, atPlus(1_000_000_000))

        const outcome = await world.build()

        expect(outcome).toMatchObject({ kind: 'built' })
        expect(await world.books.find(EVENT)).toMatchObject({
          status: 'done',
          printSkipped: 'tooManyPages',
          printByteSize: null,
        })
        expect(world.renderer.books[0]?.input.printPages).toBeNull()
        expect(world.bookFiles.has(EVENT, 'printInterior')).toBe(false)
      })

      it('is skipped when it would weigh more than its ceiling, judged before rendering', async () => {
        world = makeWorld({ ...POLICY, maxPrintBytes: 10 })
        world.events.seed(anEvent({ id: 'event-1' }))
        await photosOf(3)
        await askForBook({ printVersion: true })

        await world.build()

        expect(await world.books.find(EVENT)).toMatchObject({
          status: 'done',
          printSkipped: 'tooLarge',
          printByteSize: null,
        })
        expect(world.renderer.books[0]?.input.printPages).toBeNull()
      })

      it('is abandoned, the screen book carrying on, when the two files outgrow the ceiling while they are written', async () => {
        world = makeWorld({ ...POLICY, maxPrintBytes: 20_000_000 })
        world.events.seed(anEvent({ id: 'event-1' }))
        await photosOf(3)
        world.renderer.printPaddingBytes = 25_000_000
        await askForBook({ printVersion: true })

        await world.build()

        expect(await world.books.find(EVENT)).toMatchObject({
          status: 'done',
          printSkipped: 'tooLarge',
          printByteSize: null,
        })
        expect(world.bookFiles.has(EVENT)).toBe(true)
        expect(world.bookFiles.has(EVENT, 'printInterior')).toBe(false)
      })
    })

    describe('a fact that arrives before the render', () => {
      it('ends the book stale and renders nothing when a fact voided it during the first pass', async () => {
        await photosOf(2)
        await askForBook()
        const real = world.reactions.countsForEvent.bind(world.reactions)
        world.reactions.countsForEvent = async (eventId) => {
          await world.books.invalidate(EVENT, 'messageRemoved', world.clock.now())
          return real(eventId)
        }

        const outcome = await world.build()

        expect(outcome).toEqual({ kind: 'stale', eventId: EVENT })
        expect(world.renderer.books).toHaveLength(0)
        expect(await world.books.find(EVENT)).toMatchObject({
          status: 'stale',
          staleReason: 'messageRemoved',
          plan: null,
        })
      })

      it('renders nothing when the host deleted the book during the first pass', async () => {
        await photosOf(2)
        await askForBook()
        const real = world.reactions.countsForEvent.bind(world.reactions)
        world.reactions.countsForEvent = async (eventId) => {
          await world.books.delete(EVENT)
          return real(eventId)
        }

        expect(await world.build()).toEqual({ kind: 'superseded', eventId: EVENT })
        expect(world.renderer.books).toHaveLength(0)
      })
    })

    it('draws the logo of the event when it has one', async () => {
      const logo = aPhoto({ id: 'logo-source', eventId: 'event-1' }).hashFor('display')
      world.events.seed(anEvent({ id: 'event-1', settings: { logo } }))
      await world.media.put(EVENT, logo, 'logo', new TextEncoder().encode('logo-bytes'))
      await photosOf(3)
      await askForBook()

      await world.build()

      expect(world.renderer.books[0]?.input.logo).toEqual(new TextEncoder().encode('logo-bytes'))
    })

    it('names the host’s mission under a photograph that answers one', async () => {
      const mission = aMission({
        id: 'mission-1',
        eventId: 'event-1',
        prompt: 'La photo avec les mariés',
      })
      world.missions.seed(mission)
      await seedPhoto({ id: 'p-000', missionId: 'mission-1' })
      await askForBook()

      await world.build()

      expect(world.renderer.books[0]?.texts.flatMap((t) => t.missions)).toContain(
        'La photo avec les mariés',
      )
    })

    it('hands the renderer the shape of the photograph that opens a mission (spec 53, P13)', async () => {
      world.missions.seed(aMission({ id: 'mission-3', eventId: 'event-1', prompt: 'Un selfie' }))
      for (const id of ['p-000', 'p-001', 'p-002']) {
        await seedPhoto({ id, missionId: 'mission-3' })
      }
      await askForBook({ missions: true })
      await world.build()

      const shapes = world.renderer.books[0]!.texts.flatMap((t) =>
        t.headAspect === undefined ? [] : [t.headAspect],
      )
      // The seeded photographs are 4:3.
      expect(shapes).toEqual([4 / 3])
    })

    it('draws no mission line for a prompt that is only emoji', async () => {
      world.missions.seed(aMission({ id: 'mission-2', eventId: 'event-1', prompt: '🎉🎉' }))
      await seedPhoto({ id: 'p-000', missionId: 'mission-2' })
      await askForBook()

      await world.build()

      expect(world.renderer.books[0]?.texts.flatMap((t) => t.missions)).toEqual([null])
    })

    it('leaves the mission line out when the mission was deleted since', async () => {
      await seedPhoto({ id: 'p-000', missionId: 'ghost-mission' })
      await askForBook()

      await world.build()

      expect(world.renderer.books[0]?.texts.flatMap((t) => t.missions)).toEqual([null])
    })

    it('draws nothing for a message that vanished between the plan and the page, the book going stale on its own', async () => {
      await photosOf(3)
      world.guestbook.seed(
        aGuestbookEntry({
          id: 'm1',
          eventId: 'event-1',
          guestId: 'guest-1',
          createdAt: atPlus(5),
          moderation: 'auto',
        }),
      )
      await askForBook({ includeGuestbook: true })
      world.guestbook.findById = async () => null

      await world.build()

      expect(world.renderer.books[0]?.texts.flatMap((t) => t.messages)).toEqual([])
    })

    it('lists on the thanks page the photographers who have a name, with their photographs, when names are on', async () => {
      world.guests.seed(aGuest({ id: 'guest-0', eventId: 'event-1', displayName: 'Léa' }))
      world.guests.seed(aGuest({ id: 'guest-1', eventId: 'event-1', displayName: null }))
      await photosOf(4)
      await askForBook({ showAuthors: true })

      await world.build()

      const thanks = world.renderer.books[0]?.texts.flatMap((t) => t.photographers)
      expect(thanks).toEqual([{ name: 'Léa', photoCount: 1 }])
    })

    /** Two photographs big enough for a whole page, the later one by `guest-1`. */
    const twoBigPhotos = async (): Promise<void> => {
      world.guests.seed(aGuest({ id: 'guest-1', eventId: 'event-1', displayName: 'Zoé' }))
      for (const n of [1, 2]) {
        await seedPhoto({
          id: `big-${n}`,
          author: { kind: 'guest', id: 'guest-1' },
          createdAt: atPlus(n * 60_000),
          width: 3000,
          height: 2250,
        })
      }
    }

    it('gives the last page the last photograph of the evening, with who took it and when', async () => {
      await twoBigPhotos()
      await askForBook({ showAuthors: true }, atPlus(10_000_000))

      await world.build()

      expect(world.renderer.books[0]?.input.closing.lastPhoto).toMatchObject({
        id: 'big-2',
        width: 3000,
        height: 2250,
        author: 'Zoé',
        time: expect.stringMatching(/h/),
      })
    })

    it('names nobody under the last photograph when names are off', async () => {
      await twoBigPhotos()
      await askForBook({ showAuthors: false }, atPlus(10_000_000))

      await world.build()

      expect(world.renderer.books[0]?.input.closing.lastPhoto).toMatchObject({
        id: 'big-2',
        author: null,
      })
    })

    it('lists nobody on the thanks page when names are off', async () => {
      world.guests.seed(aGuest({ id: 'guest-0', eventId: 'event-1', displayName: 'Léa' }))
      await photosOf(4)
      await askForBook({ showAuthors: false })

      await world.build()

      expect(world.renderer.books[0]?.texts.flatMap((t) => t.photographers)).toEqual([])
    })
  })

  describe('what is read again at render time', () => {
    const entryWith = (id: string, status: 'published' | 'hidden' | 'rejected' | 'pending') => {
      const base = aGuestbookEntry({
        id,
        eventId: 'event-1',
        guestId: 'guest-1',
        text: 'Un mot',
        createdAt: atPlus(5),
        moderation: 'auto',
      })
      return GuestbookEntry.restore({ ...base.toProps(), status })
    }
    const photosOf = async (count: number): Promise<void> => {
      for (let index = 0; index < count; index += 1) {
        await seedPhoto({
          id: `p-${index}`,
          createdAt: atPlus(index * 120_000),
          author: { kind: 'guest', id: 'guest-1' },
        })
      }
    }
    /** Runs `change` the first time a photograph's bytes are read: after the first pass, before any page. */
    const beforeFirstPage = (change: () => unknown): void => {
      const real = world.media.read.bind(world.media)
      let done = false
      world.media.read = async (eventId, hash, variant) => {
        if (!done) {
          done = true
          await change()
        }
        return real(eventId, hash, variant)
      }
    }
    const captions = (): (string | null)[] =>
      world.renderer.books[0]?.texts.flatMap((t) => t.captions) ?? []

    it('prints the caption a guest wrote since the first pass, not the one the first pass saw', async () => {
      await seedPhoto({ id: 'p-0', caption: 'Avant', author: { kind: 'guest', id: 'guest-1' } })
      await askForBook()
      beforeFirstPage(() =>
        world.photos.seed(
          aPhoto({ id: 'p-0', eventId: 'event-1', status: 'published', caption: 'Après' }),
        ),
      )

      await world.build()

      expect(captions()).toEqual(['Après'])
    })

    it('prints no caption when it was erased since the first pass', async () => {
      await seedPhoto({ id: 'p-0', caption: 'Secret' })
      await askForBook()
      beforeFirstPage(() =>
        world.photos.seed(
          aPhoto({ id: 'p-0', eventId: 'event-1', status: 'published', caption: null }),
        ),
      )

      await world.build()

      expect(captions()).toEqual([null])
    })

    it('prints no caption for a photograph that is gone when its page is drawn', async () => {
      await seedPhoto({ id: 'p-0', caption: 'Parti' })
      await askForBook()
      world.photos.findById = async () => null

      await world.build()

      expect(captions()).toEqual([null])
    })

    it.each(['hidden', 'rejected', 'pending'] as const)(
      'does not print a message that is %s now, although it was published at the first pass',
      async (status) => {
        await photosOf(3)
        world.guestbook.seed(entryWith('m1', 'published'))
        await askForBook({ includeGuestbook: true })
        beforeFirstPage(() => world.guestbook.seed(entryWith('m1', status)))

        await world.build()

        expect(world.renderer.books[0]?.texts.flatMap((t) => t.messages)).toEqual([])
      },
    )

    it('does not print a message the operator took down since the first pass', async () => {
      await photosOf(3)
      world.guestbook.seed(entryWith('m1', 'published'))
      await askForBook({ includeGuestbook: true })
      beforeFirstPage(() => world.guestbook.takeDown(EVENT, asGuestbookEntryId('m1'), atPlus(9)))

      await world.build()

      expect(world.renderer.books[0]?.texts.flatMap((t) => t.messages)).toEqual([])
    })

    it('does not print a message whose words are gone (the id now names a voice message)', async () => {
      await photosOf(3)
      world.guestbook.seed(entryWith('m1', 'published'))
      await askForBook({ includeGuestbook: true })
      beforeFirstPage(() =>
        world.guestbook.seed(
          aVoiceEntry({
            id: 'm1',
            state: 'ready',
            eventId: 'event-1',
            guestId: 'guest-1',
            moderation: 'auto',
          }),
        ),
      )

      await world.build()

      expect(world.renderer.books[0]?.texts.flatMap((t) => t.messages)).toEqual([])
    })

    it('prints the name a guest has now, not the one they had at the first pass', async () => {
      world.guests.seed(aGuest({ id: 'guest-1', eventId: 'event-1', displayName: 'Zoé' }))
      await seedPhoto({ id: 'p-0', author: { kind: 'guest', id: 'guest-1' } })
      await askForBook({ showAuthors: true })
      beforeFirstPage(() =>
        world.guests.seed(aGuest({ id: 'guest-1', eventId: 'event-1', displayName: 'Zoë-Anne' })),
      )

      await world.build()

      expect(world.renderer.books[0]?.texts.flatMap((t) => t.authors)).toEqual(['Zoë-Anne'])
    })

    it('prints a name, or no name, according to the host, whichever way he decided', async () => {
      world.guests.seed(aGuest({ id: 'guest-1', eventId: 'event-1', displayName: 'Zoé' }))
      await seedPhoto({ id: 'p-0', author: { kind: 'guest', id: 'guest-1' } })
      const authors = (): (string | null)[] =>
        world.renderer.books.at(-1)?.texts.flatMap((t) => t.authors) ?? []

      await askForBook({ showAuthors: true })
      await world.build()
      const withNames = authors()
      await askForBook({ showAuthors: false }, atPlus(10_000_000))
      await world.build()
      const withoutNames = authors()
      await askForBook({ showAuthors: true }, atPlus(20_000_000))
      await world.build()

      expect(withNames).toEqual(['Zoé'])
      expect(withoutNames).toEqual([null])
      expect(authors()).toEqual(['Zoé'])
    })
  })

  describe('a book that cannot be finished', () => {
    it('ends stale, not failed, when the photograph vanished because it was removed', async () => {
      await seedPhoto({ id: 'p-0' })
      await askForBook()
      world.media.read = async () => {
        await world.books.invalidate(EVENT, 'photoRemoved', world.clock.now())
        return null
      }

      const outcome = await world.build()

      expect(outcome).toEqual({ kind: 'stale', eventId: EVENT })
      expect(await world.books.find(EVENT)).toMatchObject({
        status: 'stale',
        staleReason: 'photoRemoved',
      })
    })

    it('stops at the next page when the shutdown arrives while words are read, not only at a photograph', async () => {
      await seedPhoto({ id: 'p-0' })
      world.guestbook.seed(
        aGuestbookEntry({
          id: 'm1',
          eventId: 'event-1',
          guestId: 'guest-1',
          createdAt: atPlus(5),
          moderation: 'auto',
        }),
      )
      await askForBook({ includeGuestbook: true })
      const stop = new AbortController()
      const real = world.photos.findById.bind(world.photos)
      world.photos.findById = async (eventId, id) => {
        stop.abort()
        return real(eventId, id)
      }

      expect(await world.build(stop.signal)).toEqual({ kind: 'aborted', eventId: EVENT })
      expect((await world.books.find(EVENT))?.status).toBe('running')
      // no page after the one being read had its words pulled
      expect(world.renderer.books[0]?.texts).toHaveLength(1)
    })

    it('writes no verdict, and leaves no file, when the shutdown arrives after the last byte', async () => {
      await seedPhoto({ id: 'p-0' })
      await askForBook()
      const stop = new AbortController()
      const real = world.bookFiles.writeSet.bind(world.bookFiles)
      world.bookFiles.writeSet = async (eventId, chunks, options) => {
        const result = await real(eventId, chunks, options)
        stop.abort()
        return result
      }

      expect(await world.build(stop.signal)).toEqual({ kind: 'aborted', eventId: EVENT })
      expect(world.bookFiles.has(EVENT)).toBe(false)
      expect((await world.books.find(EVENT))?.status).toBe('running')
    })

    it('stops feeding the printer version the moment the store drops it', async () => {
      world = makeWorld({ ...POLICY, maxPrintBytes: 20_000_000 })
      world.events.seed(anEvent({ id: 'event-1' }))
      for (let index = 0; index < 6; index += 1) {
        await seedPhoto({
          id: 'p-' + index,
          createdAt: atPlus(index * 120_000),
          width: 6000,
          height: 2000,
        })
      }
      world.renderer.printPaddingBytes = 25_000_000
      await askForBook({ printVersion: true }, atPlus(1_000_000_000))

      await world.build()

      const book = world.renderer.books[0]
      expect(book?.printMarkers).toBe(0)
      expect(book?.printMarkersSkipped).toBeGreaterThan(0)
    })

    it('keeps feeding it while it fits', async () => {
      for (let index = 0; index < 3; index += 1) {
        await seedPhoto({ id: 'p-' + index, createdAt: atPlus(index * 120_000) })
      }
      await askForBook({ printVersion: true }, atPlus(1_000_000_000))

      await world.build()

      expect(world.renderer.books[0]?.printMarkers).toBeGreaterThan(0)
      expect(world.renderer.books[0]?.printMarkersSkipped).toBe(0)
    })
  })
})

describe('the end of the job is told to the hook (spec 32, A2)', () => {
  let told: JobFinished[]

  beforeEach(() => {
    told = []
    world.build = makeBuildNextAlbumBook({
      ...depsOf(world, POLICY),
      onFinished: (finished) => told.push(finished),
    })
  })

  it('tells that the book is done, when it was asked for and when it ended, with nobody who asked', async () => {
    await seedPhoto({ id: 'p1' })
    const book = await askForBook()
    world.clock.advance(5 * 60_000)

    await world.build()

    expect(told).toEqual([
      {
        job: 'book',
        eventId: EVENT,
        requestedAt: book.requestedAt,
        requestedBy: null,
        outcome: 'done',
        finishedAt: world.clock.now(),
      },
    ])
  })

  it('tells that the book failed', async () => {
    const book = await askForBook()
    world.clock.advance(5 * 60_000)

    expect(await world.build()).toMatchObject({ kind: 'failed', code: 'empty' })

    expect(told).toEqual([
      {
        job: 'book',
        eventId: EVENT,
        requestedAt: book.requestedAt,
        requestedBy: null,
        outcome: 'failed',
        finishedAt: world.clock.now(),
      },
    ])
  })

  it('tells nothing of a book that was replaced while it ran', async () => {
    await askForBook()
    const replaced = Object.assign(Object.create(world.books) as FakeAlbumBookRepository, {
      finish: async () => 'superseded' as const,
    })
    world.build = makeBuildNextAlbumBook({
      ...depsOf(world, POLICY),
      books: replaced,
      onFinished: (finished) => told.push(finished),
    })

    await world.build()

    expect(told).toEqual([])
  })
})

describe('buildNextAlbumBook: the invitation’s programme (spec 47, PR 6)', () => {
  const MOMENT = { id: 'aaaaaaaa', label: 'Le dîner', day: 1, time: '01:45', place: 'La grange' }

  /** Two chapters: 14 photographs at 23:00 in Paris, 14 more three hours later (the moment is at 01:45). */
  const seedTwoChapters = async (): Promise<void> => {
    for (let i = 0; i < 28; i += 1) {
      await seedPhoto({
        id: `p-${String(i).padStart(2, '0')}`,
        createdAt: atPlus((i < 14 ? i : 180 + i) * 60_000),
      })
    }
  }
  const inviteWith = async (moments: readonly RsvpMoment[]): Promise<void> => {
    world.invites.seed(aGuestInvite({ startsAt: AT.toISOString(), timeZone: 'Europe/Paris' }))
    await world.invites.saveRsvpSettings(EVENT, {
      ...DEFAULT_RSVP_SETTINGS,
      form: { ...DEFAULT_RSVP_FORM, moments },
    })
  }

  it('names the chapter that starts near a moment, and hands the renderer the words', async () => {
    await seedTwoChapters()
    await inviteWith([MOMENT])
    await askForBook({}, atPlus(10 * 3_600_000))
    expect(await world.build()).toMatchObject({ kind: 'built' })
    const input = world.renderer.books[0]!.input
    expect(input.plan.chapters.map((chapter) => chapter.programmeMomentId)).toEqual([
      undefined,
      'aaaaaaaa',
    ])
    expect(input.programme?.get('aaaaaaaa')).toEqual({ label: 'Le dîner', place: 'La grange' })
    // The words are not in the stored plan: only the id is.
    expect(JSON.stringify((await world.books.find(EVENT))?.plan)).not.toContain('Le dîner')
  })

  it('makes the book it always made when the event has no invitation', async () => {
    await seedTwoChapters()
    await askForBook({}, atPlus(10 * 3_600_000))
    await world.build()
    const input = world.renderer.books[0]!.input
    expect(input.plan.chapters.every((chapter) => chapter.programmeMomentId === undefined)).toBe(
      true,
    )
    expect(input.programme?.size).toBe(0)
  })

  it('reads the words again when it draws: a moment deleted meanwhile names nothing', async () => {
    await seedTwoChapters()
    await inviteWith([MOMENT])
    let reads = 0
    const held = world.invites
    world.invites.findRsvpSettings = async (eventId) => {
      reads += 1
      const settings = await FakeGuestInviteRepository.prototype.findRsvpSettings.call(
        held,
        eventId,
      )
      // The first read composes the plan; the host deletes the moment before the pages are drawn.
      return reads === 1 || settings === null ? settings : { ...settings, form: DEFAULT_RSVP_FORM }
    }
    await askForBook({}, atPlus(10 * 3_600_000))
    await world.build()
    const input = world.renderer.books[0]!.input
    expect(input.plan.chapters[1]!.programmeMomentId).toBe('aaaaaaaa')
    expect(input.programme?.has('aaaaaaaa')).toBe(false)
  })
})

describe('buildNextAlbumBook: the endpapers (spec 49)', () => {
  const THUMB_BYTES = new TextEncoder().encode('thumb-bytes')

  it('hands the renderer none when the book has none', async () => {
    await seedPhoto({ id: 'p1' })
    await askForBook()
    await world.build()
    expect(world.renderer.books[0]?.input.endpapers).toBeNull()
  })

  it('makes the mosaic of the published photographs of the album, and nothing else', async () => {
    await seedPhoto({ id: 'p1', createdAt: atPlus(1) })
    await seedPhoto({ id: 'p2', createdAt: atPlus(2) })
    world.photos.seed(
      aPhoto({ id: 'draft', eventId: 'event-1', status: 'pending', createdAt: atPlus(3) }),
    )
    await askForBook({ endpapers: 'mosaic' })
    await world.build()
    const endpapers = world.renderer.books[0]?.input.endpapers
    expect(endpapers?.kind).toBe('mosaic')
    expect([...(endpapers?.tiles ?? [])].sort()).toEqual(['p1', 'p2'])
    expect(
      world.renderer.books[0]?.input.plan.pages.filter((p) => p.template === 'endpaper'),
    ).toHaveLength(4)
  })

  it('reads the thumbnail of a tile, the display rendition when the thumbnail is missing, and fails when neither exists', async () => {
    await seedPhoto({ id: 'p1' })
    await seedPhoto({ id: 'p2' })
    const p1 = aPhoto({ id: 'p1', eventId: 'event-1', status: 'published' })
    await world.media.put(p1.eventId, p1.hashFor('thumb'), 'thumb', THUMB_BYTES)
    // p2 lost its thumbnail (seedPhoto stores one): its tile falls back on the display file.
    const p2Thumb = aPhoto({ id: 'p2', eventId: 'event-1', status: 'published' }).hashFor('thumb')
    const seededRead = world.media.read.bind(world.media)
    world.media.read = async (eventId, hash, kind) =>
      kind === 'thumb' && hash.value === p2Thumb.value ? null : seededRead(eventId, hash, kind)
    await askForBook({ endpapers: 'mosaic' })
    await world.build()
    const thumb = world.renderer.books[0]?.input.thumb
    expect(await thumb?.('p1' as never)).toEqual(THUMB_BYTES)
    expect(await thumb?.('p2' as never)).toEqual(DISPLAY_BYTES)
    world.media.read = async () => null
    await expect(thumb?.('p2' as never)).rejects.toThrow()
    world.media.read = seededRead
  })

  it('stops reading a tile when the build was aborted', async () => {
    await seedPhoto({ id: 'p1' })
    await askForBook({ endpapers: 'mosaic' })
    const controller = new AbortController()
    await world.build(controller.signal)
    controller.abort()
    await expect(world.renderer.books[0]?.input.thumb?.('p1' as never)).rejects.toThrow()
  })
})

describe("buildNextAlbumBook: the words of La Gazette's opening pages (spec 53, P14)", () => {
  /** Two sections of photographs, all captioned, by one named guest. */
  const seedSections = async (
    captionOf = (i: number): string | null => `Légende ${i}`,
  ): Promise<void> => {
    world.guests.seed(aGuest({ id: 'guest-1', eventId: 'event-1', displayName: 'Zoë' }))
    for (let i = 0; i < 28; i += 1) {
      await seedPhoto({
        id: `p-${String(i).padStart(2, '0')}`,
        createdAt: atPlus((i < 14 ? i : 180 + i) * 60_000),
        caption: captionOf(i),
        author: { kind: 'guest', id: 'guest-1' },
      })
    }
  }
  const openings = () =>
    (world.renderer.books[0]?.texts ?? []).flatMap((t) => (t.lead === undefined ? [] : [t.lead]))
  const words = () => openings().flatMap((lead) => (lead.aspect === null ? [] : lead.words))

  it('hands the renderer the shape of the lead photograph and the captions with their author', async () => {
    await seedSections()
    await askForBook({ style: 'gazette' }, atPlus(10 * 3_600_000))
    await world.build()

    expect(openings().filter((lead) => lead.aspect !== null)).toHaveLength(2)
    expect(words().length).toBeGreaterThan(0)
    for (const word of words()) expect(word).toMatchObject({ author: 'Zoë' })
  })

  it.each([
    { after: 'auto' as const, printed: true },
    { after: 'manual' as const, printed: false },
    { after: null, printed: false },
  ])(
    'a message of the plan is in the columns only while it is published (%o)',
    async ({ after, printed }) => {
      await seedSections()
      const entry = (moderation: 'auto' | 'manual') =>
        aGuestbookEntry({
          id: 'entry-1',
          eventId: 'event-1',
          guestId: 'guest-1',
          text: 'Quelle « fête »',
          createdAt: atPlus(60_000),
          moderation,
        })
      world.guestbook.seed(entry('auto'))
      await askForBook({ style: 'gazette', includeGuestbook: true }, atPlus(10 * 3_600_000))
      world.guestbook.findById = async () => (after === null ? null : entry(after))
      await world.build()

      const kept = String.fromCharCode(0xa0)
      expect(words().some((word) => word.text === `Quelle «${kept}fête${kept}»`)).toBe(printed)
    },
  )

  it('takes no word from a photograph that has no caption', async () => {
    await seedSections(() => null)
    await askForBook({ style: 'gazette' }, atPlus(10 * 3_600_000))
    await world.build()

    expect(openings().length).toBeGreaterThan(0)
    expect(words()).toEqual([])
  })

  it('carries no name when names are off, and no word when captions are off', async () => {
    await seedSections()
    await askForBook({ style: 'gazette', showAuthors: false }, atPlus(10 * 3_600_000))
    await world.build()
    expect(words().length).toBeGreaterThan(0)
    expect(words().every((word) => word.author === null)).toBe(true)

    world = makeWorld()
    world.events.seed(anEvent({ id: 'event-1' }))
    await seedSections()
    await askForBook({ style: 'gazette', showCaptions: false }, atPlus(10 * 3_600_000))
    await world.build()
    expect(words()).toEqual([])
  })
})
