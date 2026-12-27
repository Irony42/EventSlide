import { FakeGuestInviteRepository } from '../../testing/fakeGuestInviteRepository'
import { beforeEach, describe, expect, it } from 'vitest'
import { FakeGuestRepository } from '../../testing/fakeGuestRepository'
import { legacyBookOptions } from '../../../domain/book/bookOptionsV2'
import { requestBook, type BookOptions } from '../../../domain/book/albumBook'
import { BOOK_WINDOW_MS } from '../../../domain/book/bookCaps'
import { asEventId } from '../../../domain/shared/ids'
import {
  AT,
  aClient,
  aClip,
  aGuestbookEntry,
  anEvent,
  aPhoto,
  atPlus,
} from '../../testing/builders'
import { CapturingLogger } from '../../testing/capturingLogger'
import { FakeAlbumBookDraftRepository } from '../../testing/fakeAlbumBookDraftRepository'
import { FakeBookTextMeasurer } from '../../testing/fakeBookTextMeasurer'
import { FakeReactionRepository } from '../../testing/fakeReactionRepository'
import { makeReadBookFacts } from './readBookFacts'
import { FakeAlbumBookRepository } from '../../testing/fakeAlbumBookRepository'
import { FakeGuestbookRepository } from '../../testing/fakeGuestbookRepository'
import { FakeBookFileStore } from '../../testing/fakeBookFileStore'
import { FakeClientRepository } from '../../testing/fakeClientRepository'
import { FakeClock } from '../../testing/fakeClock'
import { FakeEventRepository } from '../../testing/fakeEventRepository'
import { FakePhotoRepository } from '../../testing/fakePhotoRepository'
import { RecordingEventBus } from '../../testing/recordingEventBus'
import { makeDeleteAlbumBook } from './deleteAlbumBook'
import { makeDownloadAlbumBook } from './downloadAlbumBook'
import { makeGetAlbumBook } from './getAlbumBook'
import { makeInvalidateAlbumBook } from './invalidateAlbumBook'
import {
  makeRequestAlbumBook,
  type RequestAlbumBookInput,
  type RequestAlbumBookV1,
} from './requestAlbumBook'

const EVENT = asEventId('event-1')
const OTHER = asEventId('event-2')

const OPTIONS: BookOptions = {
  title: 'Mariage de Léa',
  subtitle: '',
  language: 'fr',
  style: 'classique',
  selection: { kind: 'all' },
  showAuthors: true,
  showCaptions: true,
  includeGuestbook: false,
  printVersion: false,
  timeZone: 'Europe/Paris',
}

const INPUT: RequestAlbumBookV1 = {
  eventId: EVENT,
  title: '  Mariage de Léa ',
  layout: 'four',
  showAuthors: false,
  showCaptions: true,
}

let clients: FakeClientRepository
let events: FakeEventRepository
let photos: FakePhotoRepository
let books: FakeAlbumBookRepository
let bookFiles: FakeBookFileStore
let bus: RecordingEventBus
let clock: FakeClock
let logger: CapturingLogger
let enabled: boolean

const request = (input: Partial<RequestAlbumBookV1> = {}) =>
  makeRequestAlbumBook({
    events,
    clients,
    photos,
    books,
    ...draftDeps(),
    bus,
    clock,
    policy: { enabled, maxPerEventPerDay: 3, printEnabled: true, maxMessages: 60 },
  })({ ...INPUT, ...input })

const invalidate = () => makeInvalidateAlbumBook({ books, bookFiles, bus, clock, logger })
const download = () => makeDownloadAlbumBook({ events, books, bookFiles, clock })
let guestbook: FakeGuestbookRepository
let drafts: FakeAlbumBookDraftRepository
const draftDeps = () => ({
  drafts,
  readFacts: makeReadBookFacts({
    invites: new FakeGuestInviteRepository(),
    guests: new FakeGuestRepository(),
    photos,
    reactions: new FakeReactionRepository(),
    guestbook,
  }),
  measurer: new FakeBookTextMeasurer(),
})
const get = (over: { readonly maxMessages?: number } = {}) =>
  makeGetAlbumBook({
    events,
    books,
    photos,
    guestbook,
    bookFiles,
    drafts,
    maxPhotos: 300,
    maxMessages: over.maxMessages ?? 60,
    printEnabled: true,
    maxPerEventPerDay: 3,
    clock,
  })
const remove = () => makeDeleteAlbumBook({ events, books, bookFiles, bus })

/** A finished book with its file, valid for a week. */
const seedDoneBook = async (options: Partial<BookOptions> = {}, eventId = EVENT) => {
  const queued = requestBook(eventId, { ...OPTIONS, ...options }, AT)
  await books.saveRequest(queued)
  const claimed = await books.claimNext(AT)
  if (claimed === null) throw new Error('no book to claim')
  await books.save({
    ...claimed,
    status: 'done',
    doneAt: AT,
    photoCount: 2,
    skippedCount: 0,
    pageCount: 4,
    byteSize: 4,
    expiresAt: new Date(AT.getTime() + 7 * 24 * 3_600_000),
  })
  bookFiles.seed(eventId, new Uint8Array([1, 2, 3, 4]))
}

const drain = async (stream: AsyncIterable<Uint8Array>): Promise<number> => {
  let size = 0
  for await (const chunk of stream) size += chunk.length
  return size
}

beforeEach(() => {
  clients = new FakeClientRepository()
  events = new FakeEventRepository({ clients })
  photos = new FakePhotoRepository()
  books = new FakeAlbumBookRepository()
  bookFiles = new FakeBookFileStore()
  guestbook = new FakeGuestbookRepository()
  drafts = new FakeAlbumBookDraftRepository()
  bus = new RecordingEventBus()
  clock = new FakeClock(atPlus(60_000))
  logger = new CapturingLogger()
  enabled = true
  events.seed(
    anEvent({ id: 'event-1' }),
    anEvent({ id: 'event-2', slug: 'gala', joinCode: 'BBBBBB' }),
  )
  photos.seed(aPhoto({ id: 'p1', eventId: 'event-1', status: 'published' }))
})

describe('requestAlbumBook', () => {
  it('queues the book with the host options, a clean title, the wall language and a snapshot', async () => {
    const result = await request()

    expect(result.ok && result.value).toMatchObject({
      status: 'queued',
      snapshotAt: clock.now(),
      options: {
        title: 'Mariage de Léa',
        subtitle: '',
        language: 'fr',
        style: 'classique',
        selection: { kind: 'all' },
        showAuthors: false,
        showCaptions: true,
        includeGuestbook: false,
        printVersion: false,
        timeZone: 'Europe/Paris',
      },
    })
    expect(await books.find(EVENT)).toMatchObject({ status: 'queued' })
  })

  it('turns a 3.14 body (a layout, nothing else) into the options legacyBookOptions makes', async () => {
    const result = await request({ layout: 'one', showAuthors: true })

    expect(result.ok && result.value.options).toEqual(
      legacyBookOptions({
        title: 'Mariage de Léa',
        subtitle: '',
        language: 'fr',
        layout: 'one',
        showAuthors: true,
        showCaptions: true,
      }),
    )
  })

  describe('a v2 body', () => {
    const V2 = {
      eventId: EVENT,
      title: 'Mariage',
      style: 'magazine',
      selection: { kind: 'best', target: 60 },
      showAuthors: true,
      showCaptions: false,
      includeGuestbook: true,
      printVersion: true,
      timeZone: 'America/New_York',
    } as const satisfies RequestAlbumBookInput

    const requestV2 = (input: { timeZone?: string | undefined; layout?: undefined } = {}) =>
      makeRequestAlbumBook({
        events,
        clients,
        photos,
        books,
        ...draftDeps(),
        bus,
        clock,
        policy: { enabled, maxPerEventPerDay: 3, printEnabled: true, maxMessages: 60 },
      })({ ...V2, ...input })

    it('is a v2 body even when the layout key is present but undefined', async () => {
      const result = await requestV2({ layout: undefined })

      expect(result.ok && result.value.options.style).toBe('magazine')
    })

    it('keeps every choice, and a zone it can read', async () => {
      const result = await requestV2()

      expect(result.ok && result.value.options).toEqual({
        title: 'Mariage',
        subtitle: '',
        language: 'fr',
        style: 'magazine',
        selection: { kind: 'best', target: 60 },
        showAuthors: true,
        showCaptions: false,
        includeGuestbook: true,
        printVersion: true,
        timeZone: 'America/New_York',
      })
    })

    it('stores the canonical zone, keeps UTC, and falls back to Paris for a zone it cannot read', async () => {
      const zoneOf = async (timeZone: string | undefined): Promise<string | undefined> => {
        await books.delete(EVENT)
        const result = await requestV2({ timeZone })
        return result.ok ? result.value.options.timeZone : undefined
      }

      expect(await zoneOf('UTC')).toBe('UTC')
      expect(await zoneOf('Not/AZone')).toBe('Europe/Paris')
      expect(await zoneOf(undefined)).toBe('Europe/Paris')
    })
  })

  it('wakes the worker once the row exists', async () => {
    await request()

    expect(bus.published).toEqual([{ type: 'book.changed', eventId: EVENT }])
  })

  it('keeps the language the host picked over the wall language', async () => {
    const result = await request({ language: 'de' })

    expect(result.ok && result.value.options.language).toBe('de')
  })

  it('refuses an event that does not exist', async () => {
    const result = await request({ eventId: asEventId('nope') })

    expect(!result.ok && result.error.code).toBe('event.notFound')
  })

  it('answers event.notFound for an event the operator took down, and writes nothing', async () => {
    await events.setTakenDown(EVENT, AT)

    const result = await request()

    expect(!result.ok && result.error.code).toBe('event.notFound')
    expect(await books.find(EVENT)).toBeNull()
  })

  it('answers client.suspended for a suspended client', async () => {
    events.seed(anEvent({ id: 'event-1', clientSuspendedAt: AT }))

    const result = await request()

    expect(!result.ok && result.error.code).toBe('client.suspended')
  })

  it('answers book.unavailable when the box switched the function off', async () => {
    enabled = false

    const result = await request()

    expect(!result.ok && result.error.code).toBe('book.unavailable')
  })

  it('refuses a client whose plan has no books, and lets one that has them through', async () => {
    clients.seed(aClient({ id: 'client-1', ceilings: { booksAllowed: false } }))
    clients.seed(aClient({ id: 'client-2', ceilings: { booksAllowed: true } }))
    events.seed(
      anEvent({ id: 'event-3', slug: 'sans-livre', joinCode: 'CCCCCC', clientId: 'client-1' }),
      anEvent({ id: 'event-4', slug: 'avec-livre', joinCode: 'DDDDDD', clientId: 'client-2' }),
    )
    photos.seed(
      aPhoto({ id: 'p3', eventId: 'event-3', status: 'published' }),
      aPhoto({ id: 'p4', eventId: 'event-4', status: 'published' }),
    )

    const refused = await request({ eventId: asEventId('event-3') })
    expect(!refused.ok && refused.error.code).toBe('book.notAllowed')
    expect((await request({ eventId: asEventId('event-4') })).ok).toBe(true)
  })

  it('refuses a second request while one is queued or running: book.alreadyRunning', async () => {
    await request()

    const queued = await request()
    expect(!queued.ok && queued.error.code).toBe('book.alreadyRunning')

    await books.claimNext(clock.now())
    const running = await request()
    expect(!running.ok && running.error.code).toBe('book.alreadyRunning')
  })

  it('answers with the count of books the event already finished, not a fresh zero (spec 47)', async () => {
    await seedDoneBook()
    const done = await books.find(EVENT)
    if (done === null) throw new Error('arrange')
    await books.save({ ...done, version: 2 })

    const again = await request()

    expect(again.ok && again.value.version).toBe(2)
  })

  it('lets the host ask again once the book is done, failed or stale', async () => {
    await seedDoneBook()

    expect((await request()).ok).toBe(true)
  })

  it('refuses a title that is empty or too long, and a subtitle that is too long', async () => {
    const empty = await request({ title: '   ' })
    const long = await request({ title: 'x'.repeat(81) })
    const subtitle = await request({ subtitle: 'y'.repeat(81) })

    expect(!empty.ok && empty.error.code).toBe('book.titleEmpty')
    expect(!long.ok && long.error.code).toBe('book.titleTooLong')
    expect(!subtitle.ok && subtitle.error.code).toBe('book.subtitleTooLong')
  })

  it('answers book.empty for an album with nothing published', async () => {
    const result = await request({ eventId: OTHER })

    expect(!result.ok && result.error.code).toBe('book.empty')
  })

  it('refuses the fourth book of a rolling day, and says when a slot frees up', async () => {
    for (let index = 0; index < 3; index += 1) {
      expect((await request()).ok).toBe(true)
      await books.claimNext(clock.now())
      const queued = await books.find(EVENT)
      if (queued !== null) await books.save({ ...queued, status: 'done', doneAt: clock.now() })
      clock.advance(60_000)
    }

    const fourth = await request()

    expect(!fourth.ok && fourth.error.code).toBe('book.dailyLimitReached')
    expect(!fourth.ok && fourth.error.details['max']).toBe(3)
    expect(!fourth.ok && fourth.error.details['retryAfterSeconds']).toBe(
      Math.ceil((BOOK_WINDOW_MS - 3 * 60_000) / 1000),
    )
  })

  it('does not let deleting the book reset the daily ceiling', async () => {
    for (let index = 0; index < 3; index += 1) {
      expect((await request()).ok).toBe(true)
      await remove()({ eventId: EVENT })
    }

    const fourth = await request()

    expect(!fourth.ok && fourth.error.code).toBe('book.dailyLimitReached')
  })

  it('counts the ceiling per event, not per box', async () => {
    photos.seed(aPhoto({ id: 'p2', eventId: 'event-2', status: 'published' }))
    for (let index = 0; index < 3; index += 1) {
      await request()
      await remove()({ eventId: EVENT })
    }

    expect((await request({ eventId: OTHER })).ok).toBe(true)
  })

  it('frees the ceiling once the oldest request leaves the rolling day', async () => {
    for (let index = 0; index < 3; index += 1) {
      await request()
      await remove()({ eventId: EVENT })
    }
    clock.advance(BOOK_WINDOW_MS + 1)

    expect((await request()).ok).toBe(true)
  })
})

describe('invalidateAlbumBook', () => {
  it('turns a done book stale, deletes its file and tells the host screen', async () => {
    await seedDoneBook()

    await invalidate()(EVENT, 'photoRemoved')

    expect(await books.find(EVENT)).toMatchObject({ status: 'stale', staleReason: 'photoRemoved' })
    expect(await bookFiles.stat(EVENT)).toBeNull()
    expect(bus.published).toContainEqual({ type: 'book.changed', eventId: EVENT })
  })

  it('only records the instant for a book still being rendered: the worker rules at the end', async () => {
    await request()
    await books.claimNext(clock.now())

    await invalidate()(EVENT, 'photoRemoved')

    expect(await books.find(EVENT)).toMatchObject({
      status: 'running',
      invalidatedAt: clock.now(),
    })
  })

  it('does nothing for an event with no book', async () => {
    await invalidate()(EVENT, 'photoRemoved')

    expect(bus.published).toEqual([])
  })

  it('ignores a caption change when the book prints no captions, and acts when it does', async () => {
    await seedDoneBook({ showCaptions: false })
    await invalidate()(EVENT, 'captionChanged')
    expect(await books.find(EVENT)).toMatchObject({ status: 'done' })
    expect(await bookFiles.stat(EVENT)).not.toBeNull()

    await seedDoneBook({ showCaptions: true }, OTHER)
    await invalidate()(OTHER, 'captionChanged')
    expect(await books.find(OTHER)).toMatchObject({
      status: 'stale',
      staleReason: 'captionChanged',
    })
  })

  it('is idempotent: a second call on a stale book changes nothing and announces nothing', async () => {
    await seedDoneBook()
    await invalidate()(EVENT, 'photoRemoved')
    bus.clear()

    await invalidate()(EVENT, 'photoRemoved')

    expect(bus.published).toEqual([])
    expect(await books.find(EVENT)).toMatchObject({ status: 'stale' })
  })

  it('never throws: a failing disk is logged for the sweep, the book is no longer served', async () => {
    await seedDoneBook()
    bookFiles.delete = async () => {
      throw new Error('disk gone')
    }

    await expect(invalidate()(EVENT, 'photoRemoved')).resolves.toBeUndefined()

    expect(
      logger.lines.some((line) => line.message.includes('could not retire a photo book')),
    ).toBe(true)
    expect(await books.find(EVENT)).toMatchObject({ status: 'stale' })
    expect((await download()({ eventId: EVENT })).ok).toBe(false)
  })

  it('touches only the event it is told about', async () => {
    await seedDoneBook()
    await seedDoneBook({}, OTHER)

    await invalidate()(EVENT, 'photoRemoved')

    expect(await books.find(OTHER)).toMatchObject({ status: 'done' })
    expect(await bookFiles.stat(OTHER)).not.toBeNull()
  })
})

describe('getAlbumBook', () => {
  it('returns the row, or null when none was ever asked for', async () => {
    const none = await get()({ eventId: EVENT })
    expect(none.ok && none.value.book).toBeNull()

    await request()
    const some = await get()({ eventId: EVENT })
    expect(some.ok && some.value.book?.status).toBe('queued')
  })

  it('is event.notFound for an unknown or taken-down event and client.suspended for a suspended one', async () => {
    const unknown = await get()({ eventId: asEventId('nope') })
    expect(!unknown.ok && unknown.error.code).toBe('event.notFound')

    await events.setTakenDown(EVENT, AT)
    const down = await get()({ eventId: EVENT })
    expect(!down.ok && down.error.code).toBe('event.notFound')

    events.seed(anEvent({ id: 'event-2', slug: 'gala', joinCode: 'BBBBBB', clientSuspendedAt: AT }))
    const suspended = await get()({ eventId: OTHER })
    expect(!suspended.ok && suspended.error.code).toBe('client.suspended')
  })
})

describe('getAlbumBook, what the guest book received since the book', () => {
  const read = async (maxMessages = 60) => {
    const result = await get({ maxMessages })({ eventId: EVENT })
    return result.ok ? result.value.messagesSince : null
  }
  const message = async (id: string, createdAt: number, approvedAt?: number) => {
    const sent = aGuestbookEntry({
      id,
      createdAt: atPlus(createdAt),
      moderation: approvedAt === undefined ? 'auto' : 'manual',
    })
    if (approvedAt === undefined) return void guestbook.seed(sent)
    const approved = sent.publish({ kind: 'automatic' }, atPlus(approvedAt))
    if (!approved.ok) throw new Error('arrange')
    return void guestbook.seed(approved.value)
  }

  it('counts the messages sent or approved after a finished book with a guest book', async () => {
    await message('before', 0)
    await seedDoneBook({ includeGuestbook: true })
    expect(await read()).toBe(0)

    await message('late', 120_000)
    await message('approved', 0, 120_000)
    expect(await read()).toBe(2)
  })

  it('counts none for a book made without the guest book, or one that was already full', async () => {
    await seedDoneBook()
    await message('late', 120_000)
    expect(await read()).toBe(0)

    await seedDoneBook({ includeGuestbook: true })
    await message('before', 0)
    expect(await read(1)).toBe(0)
  })
})

describe('getAlbumBook, what was published since the book', () => {
  const read = async () => {
    const result = await get()({ eventId: EVENT })
    return result.ok ? result.value.publishedSince : null
  }
  const later = () =>
    photos.seed(
      aPhoto({ id: 'late', eventId: 'event-1', status: 'published', createdAt: atPlus(120_000) }),
    )

  it('counts only what joined the album after a finished book was frozen', async () => {
    await seedDoneBook()
    expect(await read()).toBe(0)

    later()
    expect(await read()).toBe(1)
  })

  /** A photograph and a message sent before the request, approved while the book waited its turn. */
  const approvedInTheQueue = async (fromDraftRevision: number | null) => {
    await seedDoneBook({ includeGuestbook: true })
    const row = (await books.find(EVENT))!
    await books.save({ ...row, startedAt: atPlus(180_000), fromDraftRevision })
    photos.seed(
      aPhoto({
        id: 'approved',
        eventId: 'event-1',
        status: 'published',
        createdAt: atPlus(0),
        review: { kind: 'automatic', at: atPlus(120_000) },
      }),
    )
    const sent = aGuestbookEntry({ id: 'word', createdAt: atPlus(0), moderation: 'manual' })
    const approved = sent.publish({ kind: 'automatic' }, atPlus(120_000))
    if (!approved.ok) throw new Error('arrange')
    guestbook.seed(approved.value)
    const result = await get()({ eventId: EVENT })
    return result.ok ? [result.value.publishedSince, result.value.messagesSince] : null
  }

  it('does not count what was approved before the render read the album: the book holds it', async () => {
    expect(await approvedInTheQueue(null)).toEqual([0, 0])
  })

  it('counts it for a book validated from a draft, whose pages were fixed at the request', async () => {
    expect(await approvedInTheQueue(3)).toEqual([1, 1])
  })

  it('counts nothing while no finished book exists', async () => {
    later()
    expect(await read()).toBe(0)

    await request()
    expect(await read()).toBe(0)
  })
})

describe('downloadAlbumBook', () => {
  it('serves a done book, whole or by range, with its size', async () => {
    await seedDoneBook()

    const result = await download()({ eventId: EVENT })

    expect(result.ok && result.value.byteSize).toBe(4)
    expect(result.ok && (await drain(await result.value.open()))).toBe(4)
    expect(result.ok && (await drain(await result.value.open({ start: 1, end: 2 })))).toBe(2)
  })

  it('says book.notFound for every reason there is nothing to give', async () => {
    const codeOf = async () => {
      const result = await download()({ eventId: EVENT })
      return result.ok ? 'served' : result.error.code
    }

    expect(await codeOf()).toBe('book.notFound')

    await request()
    expect(await codeOf()).toBe('book.notFound')

    await seedDoneBook()
    expect(await codeOf()).toBe('served')

    await invalidate()(EVENT, 'photoRemoved')
    expect(await codeOf()).toBe('book.notFound')
  })

  it('does not serve a book past its expiry, nor a done row whose file is gone', async () => {
    await seedDoneBook()
    await bookFiles.delete(EVENT)
    expect((await download()({ eventId: EVENT })).ok).toBe(false)

    await seedDoneBook()
    clock.advance(8 * 24 * 3_600_000)
    expect((await download()({ eventId: EVENT })).ok).toBe(false)
  })

  it('does not serve a done row that has no expiry', async () => {
    await seedDoneBook()
    const row = await books.find(EVENT)
    if (row !== null) await books.save({ ...row, expiresAt: null })

    expect((await download()({ eventId: EVENT })).ok).toBe(false)
  })

  it('never serves the book of another event', async () => {
    await seedDoneBook({}, OTHER)

    const result = await download()({ eventId: EVENT })

    expect(!result.ok && result.error.code).toBe('book.notFound')
  })

  it('is event.notFound for an unknown or taken-down event, client.suspended for a suspended one, and keeps the file', async () => {
    await seedDoneBook()
    const unknown = await download()({ eventId: asEventId('nope') })
    expect(!unknown.ok && unknown.error.code).toBe('event.notFound')

    events.seed(anEvent({ id: 'event-1', clientSuspendedAt: AT }))
    const suspended = await download()({ eventId: EVENT })
    expect(!suspended.ok && suspended.error.code).toBe('client.suspended')
    expect(await bookFiles.stat(EVENT)).not.toBeNull()

    events.seed(anEvent({ id: 'event-1' }))
    await events.setTakenDown(EVENT, AT)
    const down = await download()({ eventId: EVENT })
    expect(!down.ok && down.error.code).toBe('event.notFound')
    expect(await bookFiles.stat(EVENT)).not.toBeNull()
  })

  it('fails the stream when the file vanishes between the stat and the read', async () => {
    await seedDoneBook()
    const result = await download()({ eventId: EVENT })
    await bookFiles.delete(EVENT)

    if (!result.ok) throw new Error('expected a file')
    await expect(result.value.open()).rejects.toThrow('disappeared')
  })
})

describe('deleteAlbumBook', () => {
  it('removes the row and the file, announces it, and is idempotent', async () => {
    await seedDoneBook()

    expect((await remove()({ eventId: EVENT })).ok).toBe(true)
    expect((await remove()({ eventId: EVENT })).ok).toBe(true)

    expect(await books.find(EVENT)).toBeNull()
    expect(await bookFiles.stat(EVENT)).toBeNull()
    expect(bus.published).toContainEqual({ type: 'book.changed', eventId: EVENT })
  })

  it('leaves the book of another event alone', async () => {
    await seedDoneBook()
    await seedDoneBook({}, OTHER)

    await remove()({ eventId: EVENT })

    expect(await books.find(OTHER)).toMatchObject({ status: 'done' })
    expect(await bookFiles.stat(OTHER)).not.toBeNull()
  })

  it('refuses an unknown event, an event taken down and a suspended client, and deletes nothing', async () => {
    await seedDoneBook()
    const unknown = await remove()({ eventId: asEventId('nope') })
    expect(!unknown.ok && unknown.error.code).toBe('event.notFound')

    events.seed(anEvent({ id: 'event-1', clientSuspendedAt: AT }))
    const suspended = await remove()({ eventId: EVENT })
    expect(!suspended.ok && suspended.error.code).toBe('client.suspended')

    events.seed(anEvent({ id: 'event-1' }))
    await events.setTakenDown(EVENT, AT)
    const down = await remove()({ eventId: EVENT })
    expect(!down.ok && down.error.code).toBe('event.notFound')

    expect(await books.find(EVENT)).not.toBeNull()
    expect(await bookFiles.stat(EVENT)).not.toBeNull()
  })
})

describe('getAlbumBook, the form counts and the printer files', () => {
  it('counts the published photographs without the clips, and the published messages only', async () => {
    photos.seed(
      aPhoto({ id: 'p2', eventId: 'event-1', status: 'published' }),
      aClip({ id: 'c1', eventId: 'event-1', status: 'published' }),
      aPhoto({ id: 'p-pending', eventId: 'event-1', status: 'pending' }),
      aPhoto({ id: 'p-other', eventId: 'event-2', status: 'published' }),
    )
    guestbook.seed(
      aGuestbookEntry({ id: 'm1', eventId: 'event-1', moderation: 'auto' }),
      aGuestbookEntry({ id: 'm-other', eventId: 'event-2', moderation: 'auto' }),
    )

    const result = await get()({ eventId: EVENT })

    expect(result.ok && result.value.counts).toEqual({ photos: 2, messages: 1 })
  })

  it('counts an album of more than one page of photographs, clips left out', async () => {
    for (let index = 0; index < 205; index += 1) {
      photos.seed(aPhoto({ id: `bulk-${index}`, eventId: 'event-1', status: 'published' }))
    }
    photos.seed(aClip({ id: 'bulk-clip', eventId: 'event-1', status: 'published' }))

    const result = await get()({ eventId: EVENT })

    expect(result.ok && result.value.counts.photos).toBe(206)
  })

  it('tells the form what the box offers: the ceiling of photographs and the printer version', async () => {
    const offered = await get()({ eventId: EVENT })
    expect(offered.ok && offered.value.offer).toEqual({
      maxPhotos: 300,
      maxMessages: 60,
      printVersion: true,
    })

    const limited = await makeGetAlbumBook({
      events,
      books,
      photos,
      guestbook,
      bookFiles,
      drafts,
      maxPhotos: 120,
      maxMessages: 25,
      printEnabled: false,
      maxPerEventPerDay: 3,
      clock,
    })({ eventId: EVENT })
    expect(limited.ok && limited.value.offer).toEqual({
      maxPhotos: 120,
      maxMessages: 25,
      printVersion: false,
    })
  })

  it('gives the sizes of the two printer files of a finished book that has them', async () => {
    await seedDoneBook({ printVersion: true })
    const done = await books.find(EVENT)
    if (done === null) throw new Error('no book')
    await books.save({ ...done, printByteSize: 9 })
    bookFiles.seed(EVENT, new Uint8Array(7), 'printInterior')
    bookFiles.seed(EVENT, new Uint8Array(2), 'printCover')

    const result = await get()({ eventId: EVENT })

    expect(result.ok && result.value.printFiles).toEqual({ interior: 7, cover: 2 })
  })

  it('gives none when the book has no printer version, or one of its files is gone', async () => {
    await seedDoneBook()
    const none = await get()({ eventId: EVENT })
    expect(none.ok && none.value.printFiles).toBeNull()

    const done = await books.find(EVENT)
    if (done === null) throw new Error('no book')
    await books.save({ ...done, printByteSize: 9 })
    bookFiles.seed(EVENT, new Uint8Array(7), 'printInterior')
    const half = await get()({ eventId: EVENT })
    expect(half.ok && half.value.printFiles).toBeNull()
  })
})

describe('downloadAlbumBook, the printer files', () => {
  const seedPrint = async () => {
    await seedDoneBook({ printVersion: true })
    const done = await books.find(EVENT)
    if (done === null) throw new Error('no book')
    await books.save({ ...done, printByteSize: 9 })
    bookFiles.seed(EVENT, new Uint8Array(7), 'printInterior')
    bookFiles.seed(EVENT, new Uint8Array(2), 'printCover')
  }

  it('serves each of the three files with its own size', async () => {
    await seedPrint()

    const screen = await download()({ eventId: EVENT })
    const interior = await download()({ eventId: EVENT, kind: 'printInterior' })
    const cover = await download()({ eventId: EVENT, kind: 'printCover' })

    expect(screen.ok && screen.value.byteSize).toBe(4)
    expect(interior.ok && interior.value.byteSize).toBe(7)
    expect(cover.ok && cover.value.byteSize).toBe(2)
    expect(interior.ok && (await drain(await interior.value.open()))).toBe(7)
  })

  it('says book.notFound for a printer file of a book that has none, even if a file lingers', async () => {
    await seedDoneBook()
    bookFiles.seed(EVENT, new Uint8Array(7), 'printInterior')

    const result = await download()({ eventId: EVENT, kind: 'printInterior' })

    expect(!result.ok && result.error.code).toBe('book.notFound')
  })

  it('says book.notFound when the printer row says yes but the file is gone', async () => {
    await seedPrint()
    await bookFiles.delete(EVENT)

    const result = await download()({ eventId: EVENT, kind: 'printCover' })

    expect(!result.ok && result.error.code).toBe('book.notFound')
  })
})

describe('requestAlbumBook, the printer switch', () => {
  it('makes the book without a printer version when the box does not offer it', async () => {
    const result = await makeRequestAlbumBook({
      events,
      clients,
      photos,
      books,
      ...draftDeps(),
      bus,
      clock,
      policy: { enabled, maxPerEventPerDay: 3, printEnabled: false, maxMessages: 60 },
    })({
      eventId: EVENT,
      title: 'Mariage',
      style: 'souvenir',
      selection: { kind: 'all' },
      showAuthors: true,
      showCaptions: true,
      includeGuestbook: false,
      printVersion: true,
    })

    expect(result.ok && result.value.options.printVersion).toBe(false)
  })
})
