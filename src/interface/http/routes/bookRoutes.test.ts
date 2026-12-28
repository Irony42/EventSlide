import { BOOK_DOWNLOADS_PER_ACCOUNT_PER_MINUTE } from '../middleware/rateLimit'
import { FakeGuestRepository } from '../../../application/testing/fakeGuestRepository'
import request from '../testing/request'
import { beforeEach, describe, expect, it } from 'vitest'
import { bookRoutes } from './bookRoutes'
import { buildHarness, signInAs, testHttpConfig, type Harness } from '../testing/middlewareHarness'
import { notWiredUseCases } from '../testing/serverHarness'
import { GUEST_COOKIE } from '../middleware/authz'
import type { PresenterContext } from '../presenters/presenters'
import type { HttpConfig } from '../types'
import type { HttpUseCases } from '../useCases'
import { AT, aGuest, aGuestbookEntry, anEvent, aPhoto } from '../../../application/testing/builders'
import { FakeGuestInviteRepository } from '../../../application/testing/fakeGuestInviteRepository'
import { FakeGuestbookRepository } from '../../../application/testing/fakeGuestbookRepository'
import { FakeAlbumBookDraftRepository } from '../../../application/testing/fakeAlbumBookDraftRepository'
import { FakeBookTextMeasurer } from '../../../application/testing/fakeBookTextMeasurer'
import { FakeReactionRepository } from '../../../application/testing/fakeReactionRepository'
import { makeReadBookFacts } from '../../../application/usecases/book/readBookFacts'
import { FakeAlbumBookRepository } from '../../../application/testing/fakeAlbumBookRepository'
import { FakeBookFileStore } from '../../../application/testing/fakeBookFileStore'
import { FakePhotoRepository } from '../../../application/testing/fakePhotoRepository'
import { makeDeleteAlbumBook } from '../../../application/usecases/book/deleteAlbumBook'
import { makeDownloadAlbumBook } from '../../../application/usecases/book/downloadAlbumBook'
import { makeGetAlbumBook } from '../../../application/usecases/book/getAlbumBook'
import { makePreviewAlbumBook } from '../../../application/usecases/book/previewAlbumBook'
import { FakeMissionRepository } from '../../../application/testing/fakeMissionRepository'
import { makeRequestAlbumBook } from '../../../application/usecases/book/requestAlbumBook'
import { asEventId, asUserId } from '../../../domain/shared/ids'
import { CapturingLogger } from '../../../application/testing/capturingLogger'
import type { BookDraftDeps } from '../../../application/usecases/book/bookDraftAccess'
import { makeCreateBookDraft } from '../../../application/usecases/book/createBookDraft'
import { makeDeleteBookDraft } from '../../../application/usecases/book/deleteBookDraft'
import { makeEditBookDraft } from '../../../application/usecases/book/editBookDraft'
import { makeGetBookDraft } from '../../../application/usecases/book/getBookDraft'
import {
  makePreviewBookDraft,
  type PreviewBookDraftDeps,
} from '../../../application/usecases/book/previewBookDraft'
import { makeRecomposeBookDraft } from '../../../application/usecases/book/recomposeBookDraft'

/**
 * The photo book's HTTP surface (spec 04, ring 4): who may call what, what each answer looks like,
 * and that one event's book never reaches another event's moderator. The rules themselves are the
 * use cases' own tests; this asserts the contract around them.
 */

const WEDDING = 'wedding-id'
const GALA = 'gala-id'
const OWNER = 'owner-id'
const MODERATOR = 'moderator-id'
const GALA_OWNER = 'gala-owner-id'
const GUEST = 'guest-1'

const PRESENTER: PresenterContext = {
  publicUrl: 'http://localhost:4300',
  uploadLimits: { maxBytes: 25_000_000, maxFiles: 20 },
  clipLimits: { maxBytes: 80_000_000, maxSeconds: 15, supported: true },
}

const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a, 0x25])
const COVER = new Uint8Array([...PDF, 0x0a, 0x25])

const BODY = {
  title: 'Mariage de Camille',
  subtitle: '14 juin 2026',
  layout: 'four',
  showAuthors: true,
  showCaptions: false,
} as const

interface World extends Harness {
  readonly photos: FakePhotoRepository
  readonly received: FakeGuestbookRepository
  readonly books: FakeAlbumBookRepository
  readonly bookFiles: FakeBookFileStore
  readonly drafts: FakeAlbumBookDraftRepository
  readonly state: { enabled: boolean; printEnabled: boolean; failCounts: boolean }
}

const draftUseCases = (input: {
  readonly events: BookDraftDeps['events']
  readonly clients: BookDraftDeps['clients']
  readonly drafts: BookDraftDeps['drafts']
  readonly photos: FakePhotoRepository
  readonly bus: BookDraftDeps['bus']
  readonly clock: BookDraftDeps['clock']
  readonly guests: PreviewBookDraftDeps['guests']
  readonly missions: PreviewBookDraftDeps['missions']
  readonly state: { enabled: boolean }
}) => {
  const draftDeps: BookDraftDeps = {
    events: input.events,
    clients: input.clients,
    drafts: input.drafts,
    invites: new FakeGuestInviteRepository(),
    readFacts: makeReadBookFacts({
      invites: new FakeGuestInviteRepository(),
      guests: new FakeGuestRepository(),
      photos: input.photos,
      reactions: new FakeReactionRepository(),
      guestbook: new FakeGuestbookRepository(),
    }),
    measurer: new FakeBookTextMeasurer(),
    bus: input.bus,
    clock: input.clock,
    logger: new CapturingLogger(),
    policy: {
      get enabled() {
        return input.state.enabled
      },
      maxPhotos: 300,
      maxMessages: 60,
      printEnabled: true,
    },
  }
  return {
    getBookDraft: makeGetBookDraft(draftDeps),
    createBookDraft: makeCreateBookDraft(draftDeps),
    editBookDraft: makeEditBookDraft(draftDeps),
    recomposeBookDraft: makeRecomposeBookDraft(draftDeps),
    deleteBookDraft: makeDeleteBookDraft(draftDeps),
    previewBookDraft: makePreviewBookDraft({
      ...draftDeps,
      guests: input.guests,
      missions: input.missions,
    }),
  }
}

const world = (rateLimits: Partial<HttpConfig['rateLimits']> = {}): World => {
  const books = new FakeAlbumBookRepository()
  const bookFiles = new FakeBookFileStore()
  const photos = new FakePhotoRepository()
  const drafts = new FakeAlbumBookDraftRepository()
  const received = new FakeGuestbookRepository()
  const state = { enabled: true, printEnabled: true, failCounts: false }

  const harness = buildHarness({
    config: { rateLimits: { ...testHttpConfig().rateLimits, ...rateLimits } },
    routes: (app, deps, base) => {
      app.post('/sign-in/owner', signInAs({ userId: OWNER, email: 'hote@example.test' }))
      app.post(
        '/sign-in/moderator',
        signInAs({ userId: MODERATOR, email: 'moderateur@example.test' }),
      )
      app.post('/sign-in/gala', signInAs({ userId: GALA_OWNER, email: 'gala@example.test' }))
      const usecases: HttpUseCases = {
        ...notWiredUseCases(),
        requestAlbumBook: (input) =>
          makeRequestAlbumBook({
            events: deps.events,
            clients: base.clients,
            photos,
            books,
            drafts,
            readFacts: makeReadBookFacts({
              invites: new FakeGuestInviteRepository(),
              guests: new FakeGuestRepository(),
              photos,
              reactions: new FakeReactionRepository(),
              guestbook: new FakeGuestbookRepository(),
            }),
            measurer: new FakeBookTextMeasurer(),
            bus: deps.bus,
            clock: deps.clock,
            policy: {
              maxMessages: 60,
              get enabled() {
                return state.enabled
              },
              maxPerEventPerDay: 3,
              get printEnabled() {
                return state.printEnabled
              },
            },
          })(input),
        // Built per call, so a test can switch the printer version off or make the counts unreadable
        // once the server is up.
        getAlbumBook: async (input) => {
          if (state.failCounts) throw new Error('the counts are unreadable')
          return makeGetAlbumBook({
            events: deps.events,
            books,
            photos,
            guestbook: received,
            bookFiles,
            drafts,
            maxPhotos: 300,
            maxMessages: 60,
            printEnabled: state.printEnabled,
            maxPerEventPerDay: 3,
            clock: deps.clock,
          })(input)
        },
        previewAlbumBook: makePreviewAlbumBook({
          events: deps.events,
          clients: base.clients,
          photos,
          reactions: new FakeReactionRepository(),
          guests: base.guests,
          guestbook: new FakeGuestbookRepository(),
          missions: new FakeMissionRepository(photos),
          invites: new FakeGuestInviteRepository(),
          clock: deps.clock,
          measurer: new FakeBookTextMeasurer(),
          policy: { enabled: state.enabled, maxPhotos: 300, maxMessages: 60 },
        }),
        downloadAlbumBook: makeDownloadAlbumBook({
          events: deps.events,
          books,
          bookFiles,
          clock: deps.clock,
        }),
        deleteAlbumBook: makeDeleteAlbumBook({
          events: deps.events,
          books,
          bookFiles,
          bus: deps.bus,
        }),
        ...draftUseCases({
          events: deps.events,
          clients: base.clients,
          drafts,
          photos,
          bus: deps.bus,
          clock: deps.clock,
          guests: base.guests,
          missions: new FakeMissionRepository(photos),
          state,
        }),
      }
      app.use('/api', bookRoutes({ deps, usecases, presenter: PRESENTER }))
    },
  })

  harness.events.seed(
    anEvent({ id: WEDDING, slug: 'mariage', name: 'Camille & Sacha', ownerId: OWNER }),
    anEvent({ id: GALA, slug: 'gala', name: 'Gala', ownerId: GALA_OWNER, joinCode: 'B4N9PT' }),
  )
  harness.memberships.seed(
    { eventId: asEventId(WEDDING), userId: asUserId(OWNER), role: 'owner', grantedAt: AT },
    { eventId: asEventId(WEDDING), userId: asUserId(MODERATOR), role: 'moderator', grantedAt: AT },
    { eventId: asEventId(GALA), userId: asUserId(GALA_OWNER), role: 'owner', grantedAt: AT },
  )
  harness.guests.seed(aGuest({ id: GUEST, eventId: WEDDING, displayName: 'Léa' }))
  photos.seed(
    aPhoto({ id: 'p-wedding', eventId: WEDDING, status: 'published' }),
    aPhoto({ id: 'p-gala', eventId: GALA, status: 'published' }),
  )

  return Object.assign(harness, { books, bookFiles, drafts, photos, received, state })
}

const signedIn = async (subject: World, who: 'owner' | 'moderator' | 'gala') => {
  const agent = request.agent(subject.app)
  await agent.post(`/sign-in/${who}`).expect(204)
  return agent
}

/** A finished book for an event, with a file of ten bytes. */
const seedDoneBook = async (
  subject: World,
  eventId: string,
  slug: string,
  withPrint = true,
): Promise<void> => {
  const agent = await signedIn(subject, eventId === WEDDING ? 'moderator' : 'gala')
  await agent.post(`/api/events/${slug}/book`).send(BODY).expect(202)
  const id = asEventId(eventId)
  const claimed = await subject.books.claimNext(AT)
  if (claimed === null) throw new Error('fixture')
  await subject.books.save({
    ...claimed,
    status: 'done',
    doneAt: subject.clock.now(),
    photoCount: 1,
    skippedCount: 0,
    pageCount: 3,
    byteSize: PDF.length,
    selectedCount: 1,
    printByteSize: withPrint ? PDF.length * 2 : null,
    expiresAt: new Date(subject.clock.now().getTime() + 7 * 86_400_000),
  })
  subject.bookFiles.seed(id, PDF)
  if (withPrint) {
    subject.bookFiles.seed(id, PDF, 'printInterior')
    subject.bookFiles.seed(id, COVER, 'printCover')
  }
}

const PREVIEW_QUERY =
  'title=Camille&style=classique&selection=all&showAuthors=true&showCaptions=true&includeGuestbook=false'

let subject: World

beforeEach(() => {
  subject = world()
})

describe('who may call the book routes', () => {
  const ROUTES = [
    ['post', '/api/events/mariage/book'],
    ['get', '/api/events/mariage/book'],
    ['get', `/api/events/mariage/book/preview?${PREVIEW_QUERY}`],
    ['get', '/api/events/mariage/book.pdf'],
    ['get', '/api/events/mariage/book-print.pdf'],
    ['get', '/api/events/mariage/book-cover.pdf'],
    ['delete', '/api/events/mariage/book'],
  ] as const

  it.each(ROUTES)('%s %s answers 401 without a session', async (method, url) => {
    const response = await request(subject.app)[method](url).send(BODY)

    expect(response.status).toBe(401)
  })

  it.each(ROUTES)('%s %s answers 404 to a moderator of another event', async (method, url) => {
    const agent = await signedIn(subject, 'gala')

    const response = await agent[method](url).send(BODY)

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('event.notFound')
  })

  it.each(ROUTES)('%s %s refuses a guest device token', async (method, url) => {
    const cookie = `${GUEST_COOKIE}=${subject.issueGuestToken(WEDDING, GUEST)}`

    const response = await request(subject.app)[method](url).set('Cookie', cookie).send(BODY)

    expect(response.status).toBe(401)
  })

  it('lets a moderator, not only the owner, ask for the book', async () => {
    const agent = await signedIn(subject, 'moderator')

    const response = await agent.post('/api/events/mariage/book').send(BODY)

    expect(response.status).toBe(202)
  })
})

describe('POST /api/events/:eventSlug/book', () => {
  it('answers 202 with the queued book, never stored by a cache', async () => {
    const agent = await signedIn(subject, 'owner')

    const response = await agent.post('/api/events/mariage/book').send(BODY)

    expect(response.status).toBe(202)
    expect(response.headers['cache-control']).toBe('no-store')
    expect(response.body).toEqual({
      status: 'queued',
      options: {
        title: 'Mariage de Camille',
        subtitle: '14 juin 2026',
        language: 'fr',
        // The 3.14 body is accepted and converted (a Classique book, every photograph): the layout it
        // asked for is gone, and the worker draws one photograph a page until the new renderer.
        style: 'classique',
        selection: { kind: 'all' },
        showAuthors: true,
        showCaptions: false,
        includeGuestbook: false,
        printVersion: false,
        timeZone: 'Europe/Paris',
      },
      requestedAt: AT.toISOString(),
      doneAt: null,
      photoCount: null,
      skippedCount: null,
      pageCount: null,
      byteSize: null,
      selectedCount: null,
      version: 0,
      fromDraftRevision: null,
      printSkipped: null,
      publishedSince: 0,
      messagesSince: 0,
      expiresAt: null,
      failureCode: null,
      staleReason: null,
      albumCounts: { photos: 1, messages: 0 },
      offer: { maxPhotos: 300, maxMessages: 60, printVersion: true },
      requestsLeftToday: 2,
      draft: null,
    })
  })

  it.each([
    ['an unknown field', { ...BODY, path: '/etc/passwd' }],
    ['a layout that does not exist', { ...BODY, layout: 'six' }],
    ['a title that is not a string', { ...BODY, title: 12 }],
    ['a missing flag', { title: 'x', layout: 'one', showAuthors: true }],
    ['a language the product does not speak', { ...BODY, language: 'pl' }],
    ['a title far past any bound', { ...BODY, title: 'x'.repeat(401) }],
  ])('answers 400 request.invalid for %s', async (_name, body) => {
    const agent = await signedIn(subject, 'owner')

    const response = await agent.post('/api/events/mariage/book').send(body)

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('request.invalid')
  })

  it('answers 400 with the domain code for an empty title', async () => {
    const agent = await signedIn(subject, 'owner')

    const response = await agent.post('/api/events/mariage/book').send({ ...BODY, title: '  ' })

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('book.titleEmpty')
  })

  it('answers 409 book.alreadyRunning for a second request while one is queued', async () => {
    const agent = await signedIn(subject, 'owner')
    await agent.post('/api/events/mariage/book').send(BODY).expect(202)

    const response = await agent.post('/api/events/mariage/book').send(BODY)

    expect(response.status).toBe(409)
    expect(response.body.error.code).toBe('book.alreadyRunning')
  })

  it('answers 409 book.empty for an album with nothing published', async () => {
    const agent = await signedIn(subject, 'gala')
    // The gala's only photograph is published; remove the possibility by asking a fresh event.
    subject.events.seed(
      anEvent({ id: 'empty-id', slug: 'vide', ownerId: GALA_OWNER, joinCode: 'C5M8QR' }),
    )
    subject.memberships.seed({
      eventId: asEventId('empty-id'),
      userId: asUserId(GALA_OWNER),
      role: 'owner',
      grantedAt: AT,
    })

    const response = await agent.post('/api/events/vide/book').send(BODY)

    expect(response.status).toBe(409)
    expect(response.body.error.code).toBe('book.empty')
  })

  it('answers 429 with Retry-After on the fourth book of the day', async () => {
    const agent = await signedIn(subject, 'owner')
    for (let index = 0; index < 3; index += 1) {
      await agent.post('/api/events/mariage/book').send(BODY).expect(202)
      await agent.delete('/api/events/mariage/book').expect(204)
    }

    const response = await agent.post('/api/events/mariage/book').send(BODY)

    expect(response.status).toBe(429)
    expect(response.body.error.code).toBe('book.dailyLimitReached')
    expect(Number(response.headers['retry-after'])).toBeGreaterThan(0)
  })

  it('takes the requests an account may send in an hour from the configuration', async () => {
    const narrow = world({ bookRequestsPerHour: 1 })
    const agent = await signedIn(narrow, 'owner')

    await agent.post('/api/events/mariage/book').send(BODY).expect(202)
    const refused = await agent.post('/api/events/mariage/book').send(BODY)

    expect(refused.status).toBe(429)
    expect(refused.body.error.code).toBe('rate.limited')
  })

  it('answers 503 book.unavailable when the box switched the function off', async () => {
    subject.state.enabled = false
    const agent = await signedIn(subject, 'owner')

    const response = await agent.post('/api/events/mariage/book').send(BODY)

    expect(response.status).toBe(503)
    expect(response.body.error.code).toBe('book.unavailable')
  })

  it('answers 403 client.suspended for a suspended client, and writes nothing', async () => {
    subject.events.seed(
      anEvent({ id: WEDDING, slug: 'mariage', ownerId: OWNER, clientSuspendedAt: AT }),
    )
    const agent = await signedIn(subject, 'owner')

    const response = await agent.post('/api/events/mariage/book').send(BODY)

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('client.suspended')
    expect(await subject.books.find(asEventId(WEDDING))).toBeNull()
  })
})

describe('GET /api/events/:eventSlug/book', () => {
  it('says none when no book was ever asked for, and the state afterwards, never cached', async () => {
    const agent = await signedIn(subject, 'moderator')

    const none = await agent.get('/api/events/mariage/book')
    expect(none.status).toBe(200)
    expect(none.headers['cache-control']).toBe('no-store')
    expect(none.body).toEqual({
      status: 'none',
      albumCounts: { photos: 1, messages: 0 },
      offer: { maxPhotos: 300, maxMessages: 60, printVersion: true },
      requestsLeftToday: 3,
      draft: null,
    })

    await agent.post('/api/events/mariage/book').send(BODY).expect(202)
    expect((await agent.get('/api/events/mariage/book')).body.status).toBe('queued')
  })

  it('says how many photos and messages joined since a finished book was made', async () => {
    const agent = await signedIn(subject, 'moderator')
    await agent.post('/api/events/mariage/book').send(BODY).expect(202)
    const claimed = await subject.books.claimNext(AT)
    if (claimed === null) throw new Error('fixture')
    await subject.books.save({
      ...claimed,
      options: { ...claimed.options, includeGuestbook: true },
      status: 'done',
      doneAt: AT,
      byteSize: PDF.length,
    })
    const later = new Date(AT.getTime() + 120_000)
    subject.photos.seed(
      aPhoto({ id: 'p-late', eventId: WEDDING, status: 'published', createdAt: later }),
      aPhoto({ id: 'p-later', eventId: WEDDING, status: 'published', createdAt: later }),
    )
    subject.received.seed(
      aGuestbookEntry({ id: 'm-late', eventId: WEDDING, createdAt: later, moderation: 'auto' }),
    )

    const response = await agent.get('/api/events/mariage/book')

    expect(response.body).toMatchObject({ publishedSince: 2, messagesSince: 1 })
  })

  it('shows nothing of another event', async () => {
    await seedDoneBook(subject, GALA, 'gala')
    const agent = await signedIn(subject, 'moderator')

    const response = await agent.get('/api/events/mariage/book')

    expect(response.body).toEqual({
      status: 'none',
      albumCounts: { photos: 1, messages: 0 },
      offer: { maxPhotos: 300, maxMessages: 60, printVersion: true },
      requestsLeftToday: 3,
      draft: null,
    })
  })
})

describe.each([
  ['book.pdf', 'mariage-livre.pdf', PDF],
  ['book-print.pdf', 'mariage-livre-imprimeur-interieur.pdf', PDF],
  ['book-cover.pdf', 'mariage-livre-imprimeur-couverture.pdf', COVER],
] as const)('GET /api/events/:eventSlug/%s', (file, filename, bytes) => {
  const url = `/api/events/mariage/${file}`

  it('answers 404 book.notFound when there is nothing to give, never a download', async () => {
    const agent = await signedIn(subject, 'moderator')

    const response = await agent.get(url)

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('book.notFound')
    expect(response.headers['content-disposition']).toBeUndefined()
  })

  it('serves the PDF as an attachment named from the slug, never from the title', async () => {
    await seedDoneBook(subject, WEDDING, 'mariage')
    const agent = await signedIn(subject, 'moderator')

    const response = await agent.get(url).buffer(true)

    expect(response.status).toBe(200)
    expect(response.headers['content-type']).toBe('application/pdf')
    expect(response.headers['content-disposition']).toBe(`attachment; filename="${filename}"`)
    expect(response.headers['content-disposition']).not.toContain('Camille')
    expect(response.headers['cache-control']).toBe('no-store')
    expect(response.headers['x-content-type-options']).toBe('nosniff')
    expect(response.headers['content-length']).toBe(String(bytes.length))
    expect(response.headers['accept-ranges']).toBe('bytes')
    expect(Buffer.from(response.body).equals(Buffer.from(bytes))).toBe(true)
  })

  it('answers a Range request with 206, and an impossible one with 416', async () => {
    await seedDoneBook(subject, WEDDING, 'mariage')
    const agent = await signedIn(subject, 'moderator')

    const part = await agent.get(url).set('Range', 'bytes=2-4').buffer(true)
    expect(part.status).toBe(206)
    expect(part.headers['content-range']).toBe(`bytes 2-4/${bytes.length}`)
    expect(part.headers['content-length']).toBe('3')
    expect(Buffer.from(part.body).equals(Buffer.from(bytes.subarray(2, 5)))).toBe(true)

    const past = await agent.get(url).set('Range', 'bytes=500-600')
    expect(past.status).toBe(416)
    expect(past.headers['content-range']).toBe(`bytes */${bytes.length}`)
    // The refusal is a JSON error, not a PDF: no download type, no attachment name (HTTP-04).
    expect(past.headers['content-type']).toContain('application/json')
    expect(past.headers['content-disposition']).toBeUndefined()
    expect(past.body.error.code).toBe('photo.rangeNotSatisfiable')
  })

  it('never serves the book of one event under the slug of another', async () => {
    await seedDoneBook(subject, WEDDING, 'mariage')
    const agent = await signedIn(subject, 'gala')

    const own = await agent.get(url.replace('mariage', 'gala'))
    const other = await agent.get(url)

    expect(own.status).toBe(404)
    expect(other.status).toBe(404)
    expect(other.body.error.code).toBe('event.notFound')
  })

  it('answers 403 client.suspended and keeps the file', async () => {
    await seedDoneBook(subject, WEDDING, 'mariage')
    subject.events.seed(
      anEvent({ id: WEDDING, slug: 'mariage', ownerId: OWNER, clientSuspendedAt: AT }),
    )
    const agent = await signedIn(subject, 'moderator')

    const response = await agent.get(url)

    expect(response.status).toBe(403)
    expect(await subject.bookFiles.stat(asEventId(WEDDING))).not.toBeNull()
  })

  it('answers 404 to a moderator once the box or the client switched books off, or the book is stale', async () => {
    await seedDoneBook(subject, WEDDING, 'mariage')
    await subject.books.invalidate(asEventId(WEDDING), 'photoRemoved', AT)
    const agent = await signedIn(subject, 'moderator')

    const response = await agent.get(url)

    expect(response.status).toBe(404)
  })

  it('shares the download limiter of the other files: the same account, the same minute', async () => {
    await seedDoneBook(subject, WEDDING, 'mariage')
    const agent = await signedIn(subject, 'moderator')

    const responses = []
    for (let i = 0; i < BOOK_DOWNLOADS_PER_ACCOUNT_PER_MINUTE + 2; i += 1) {
      responses.push((await agent.get(url).buffer(true)).status)
    }

    expect(responses).toContain(429)
  })
})

describe('the book without a printer version', () => {
  it.each(['book-print.pdf', 'book-cover.pdf'])('answers 404 book.notFound to %s', async (file) => {
    await seedDoneBook(subject, WEDDING, 'mariage', false)
    const agent = await signedIn(subject, 'moderator')

    const response = await agent.get(`/api/events/mariage/${file}`)

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('book.notFound')
  })

  it('still serves the screen book', async () => {
    await seedDoneBook(subject, WEDDING, 'mariage', false)
    const agent = await signedIn(subject, 'moderator')

    expect((await agent.get('/api/events/mariage/book.pdf').buffer(true)).status).toBe(200)
  })
})

describe('GET /api/events/:eventSlug/book, what the box offers', () => {
  it('says the printer version is not offered when the box switched it off', async () => {
    subject.state.printEnabled = false
    const agent = await signedIn(subject, 'moderator')

    const response = await agent.get('/api/events/mariage/book')

    expect(response.body.offer).toEqual({ maxPhotos: 300, maxMessages: 60, printVersion: false })
  })
})

describe('POST /api/events/:eventSlug/book, when the counts cannot be read afterwards', () => {
  it('still answers 202 for the book it queued, never an error for a book that exists', async () => {
    subject.state.failCounts = true
    const agent = await signedIn(subject, 'owner')

    const response = await agent.post('/api/events/mariage/book').send(BODY)

    expect(response.status).toBe(202)
    expect(response.body).toMatchObject({
      status: 'queued',
      options: { title: 'Mariage de Camille' },
    })
    expect(await subject.books.find(asEventId(WEDDING))).toMatchObject({ status: 'queued' })
  })
})

describe('the request body, 3.14 and 3.15', () => {
  const V2 = {
    title: 'Mariage de Camille',
    language: 'en',
    style: 'souvenir',
    selection: { kind: 'best', target: 120 },
    showAuthors: false,
    showCaptions: true,
    includeGuestbook: true,
    printVersion: true,
    timeZone: 'America/New_York',
  } as const

  it('accepts the v2 body and says what it understood, the host’s zone included', async () => {
    const agent = await signedIn(subject, 'owner')

    const response = await agent.post('/api/events/mariage/book').send(V2)

    expect(response.status).toBe(202)
    expect(response.body.options).toMatchObject({
      style: 'souvenir',
      selection: { kind: 'best', target: 120 },
      includeGuestbook: true,
      printVersion: true,
      timeZone: 'America/New_York',
      language: 'en',
    })
  })

  it('keeps the design choices of spec 46 the body carries, and none when it carries none', async () => {
    const agent = await signedIn(subject, 'owner')
    const plain = await agent.post('/api/events/mariage/book').send(V2)
    for (const key of [
      'cover',
      'opener',
      'endpapers',
      'guestbook',
      'timeline',
      'hourFooter',
      'emptyCases',
      'autoRetouch',
      'missions',
      'printPreset',
    ]) {
      expect(plain.body.options, key).not.toHaveProperty(key)
    }
    await subject.books.delete(asEventId(WEDDING))

    const chosen = await agent.post('/api/events/mariage/book').send({
      ...V2,
      cover: 'masthead',
      opener: 'contact',
      endpapers: 'mosaic',
      guestbook: 'letters',
      timeline: true,
      hourFooter: false,
      emptyCases: true,
      autoRetouch: false,
      missions: true,
      printPreset: 'glued',
    })

    expect(chosen.status).toBe(202)
    expect(chosen.body.options).toMatchObject({
      cover: 'masthead',
      opener: 'contact',
      endpapers: 'mosaic',
      guestbook: 'letters',
      timeline: true,
      hourFooter: false,
      emptyCases: true,
      autoRetouch: false,
      missions: true,
      printPreset: 'glued',
    })
  })

  it.each([
    ['a printer preset that is not one', { printPreset: 'rigid' }],
    ['an unknown cover', { cover: 'gold' }],
    ['an unknown opener', { opener: 'slide' }],
    ['endpapers that are not one', { endpapers: 'marble' }],
    ['an unknown guest book object', { guestbook: 'scroll' }],
    ['a flag sent as a word', { timeline: 'yes' }],
    ['the retouch sent as a word', { autoRetouch: 'off' }],
  ])('refuses %s in the v2 body', async (_name, extra) => {
    const agent = await signedIn(subject, 'owner')

    const response = await agent.post('/api/events/mariage/book').send({ ...V2, ...extra })

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('request.invalid')
  })

  it('answers the printer version off when the box does not offer it', async () => {
    subject.state.printEnabled = false
    const agent = await signedIn(subject, 'owner')

    const response = await agent.post('/api/events/mariage/book').send(V2)

    expect(response.status).toBe(202)
    expect(response.body.options.printVersion).toBe(false)
  })

  it('falls back to Paris for a zone it cannot read, and accepts a body with none', async () => {
    const agent = await signedIn(subject, 'owner')
    const first = await agent
      .post('/api/events/mariage/book')
      .send({ ...V2, timeZone: 'Not/AZone' })
    expect(first.body.options.timeZone).toBe('Europe/Paris')
    await subject.books.delete(asEventId(WEDDING))

    const { timeZone: _zone, ...without } = V2
    const second = await agent.post('/api/events/mariage/book').send(without)

    expect(second.status).toBe(202)
    expect(second.body.options.timeZone).toBe('Europe/Paris')
  })

  it.each([
    ['a layout mixed with v2 fields', { ...V2, layout: 'one' }],
    ['a v1 body with a style', { ...BODY, style: 'souvenir' }],
    [
      'a selection target that is not one of the three',
      { ...V2, selection: { kind: 'best', target: 61 } },
    ],
    ['a selection with a stray key', { ...V2, selection: { kind: 'all', target: 60 } }],
    ['an unknown style', { ...V2, style: 'nuit' }],
    ['a zone of 65 characters', { ...V2, timeZone: 'x'.repeat(65) }],
    ['an empty zone', { ...V2, timeZone: '' }],
    ['no style and no layout', { title: 'x', showAuthors: true, showCaptions: true }],
    [
      'a v2 body missing the guest book switch',
      (() => {
        const { includeGuestbook: _g, ...rest } = V2
        return rest
      })(),
    ],
  ])('refuses %s with 400 request.invalid, and writes no book', async (_name, body) => {
    const agent = await signedIn(subject, 'owner')

    const response = await agent.post('/api/events/mariage/book').send(body)

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('request.invalid')
    expect(await subject.books.find(asEventId(WEDDING))).toBeNull()
  })
})

describe('DELETE /api/events/:eventSlug/book', () => {
  it('answers 204, deletes the row and the file, and is idempotent', async () => {
    await seedDoneBook(subject, WEDDING, 'mariage')
    const agent = await signedIn(subject, 'moderator')

    await agent.delete('/api/events/mariage/book').expect(204)
    await agent.delete('/api/events/mariage/book').expect(204)

    expect(await subject.books.find(asEventId(WEDDING))).toBeNull()
    expect(await subject.bookFiles.stat(asEventId(WEDDING))).toBeNull()
  })

  it('leaves the book of another event alone', async () => {
    await seedDoneBook(subject, GALA, 'gala')
    const agent = await signedIn(subject, 'moderator')

    await agent.delete('/api/events/mariage/book').expect(204)

    expect(await subject.books.find(asEventId(GALA))).not.toBeNull()
    expect(await subject.bookFiles.stat(asEventId(GALA))).not.toBeNull()
  })
})

describe('GET /api/events/:eventSlug/book, the files of a finished book', () => {
  it('lists the screen book and the two printer files with their own sizes', async () => {
    await seedDoneBook(subject, WEDDING, 'mariage')
    const agent = await signedIn(subject, 'moderator')

    const response = await agent.get('/api/events/mariage/book')

    expect(response.body.status).toBe('done')
    expect(response.body.files).toEqual({
      screen: { byteSize: PDF.length },
      printInterior: { byteSize: PDF.length },
      printCover: { byteSize: COVER.length },
    })
  })

  it('lists the screen book alone when there is no printer version', async () => {
    await seedDoneBook(subject, WEDDING, 'mariage', false)
    const agent = await signedIn(subject, 'moderator')

    const response = await agent.get('/api/events/mariage/book')

    expect(response.body.files).toEqual({ screen: { byteSize: PDF.length } })
  })
})

describe('GET /api/events/:eventSlug/book/preview', () => {
  const url = (query = PREVIEW_QUERY): string => `/api/events/mariage/book/preview?${query}`

  it('answers the plan of the book with the URLs the API already serves, never cached', async () => {
    const agent = await signedIn(subject, 'moderator')

    const response = await agent.get(url())

    expect(response.status).toBe(200)
    expect(response.headers['cache-control']).toBe('no-store')
    expect(response.body).toMatchObject({
      style: 'classique',
      photoCount: 1,
      albumPhotos: 1,
      cover: {
        title: 'Camille',
        photo: {
          id: 'p-wedding',
          thumbUrl: '/api/events/mariage/photos/p-wedding/thumb',
          displayUrl: '/api/events/mariage/photos/p-wedding/display',
        },
      },
    })
    expect(response.body.pages[0].template).toBe('title')
  })

  it('works for a moderator who is not the owner, and writes nothing', async () => {
    const agent = await signedIn(subject, 'moderator')

    await agent.get(url()).expect(200)

    expect(await subject.books.find(asEventId(WEDDING))).toBeNull()
  })

  it('reads the photographs of this event only', async () => {
    const agent = await signedIn(subject, 'gala')

    const response = await agent.get('/api/events/gala/book/preview?' + PREVIEW_QUERY)

    expect(response.status).toBe(200)
    expect(JSON.stringify(response.body)).not.toContain('p-wedding')
  })

  it('takes a selection with its length, defaulting to the medium one', async () => {
    const agent = await signedIn(subject, 'moderator')

    const explicit = await agent.get(
      url(PREVIEW_QUERY.replace('selection=all', 'selection=best&target=60')),
    )
    const implicit = await agent.get(url(PREVIEW_QUERY.replace('selection=all', 'selection=best')))

    expect(explicit.status).toBe(200)
    expect(implicit.status).toBe(200)
  })

  it('takes the design choices as a query: names for the enumerations, 0 or 1 for the flags', async () => {
    const agent = await signedIn(subject, 'moderator')
    const design =
      '&cover=cloth&opener=glassine&endpapers=pattern&guestbook=back&timeline=1&hourFooter=0&emptyCases=1&missions=1&autoRetouch=0'

    const response = await agent.get(url(PREVIEW_QUERY + design))

    expect(response.status).toBe(200)
  })

  it.each([
    ['an unknown style', PREVIEW_QUERY.replace('classique', 'neon')],
    ['an unknown cover', PREVIEW_QUERY + '&cover=gold'],
    ['a design flag spelled true', PREVIEW_QUERY + '&timeline=true'],
    ['a design flag of 2', PREVIEW_QUERY + '&hourFooter=2'],
    ['the retouch spelled false', PREVIEW_QUERY + '&autoRetouch=false'],
    ['the missions flag spelled true', PREVIEW_QUERY + '&missions=true'],
    ['the gallery QR, which is not an option', PREVIEW_QUERY + '&galleryQr=1'],
    ['an unknown guest book object', PREVIEW_QUERY + '&guestbook=scroll'],
    ['an unknown key', PREVIEW_QUERY + '&layout=four'],
    ['a flag that is not a boolean', PREVIEW_QUERY.replace('showCaptions=true', 'showCaptions=1')],
    [
      'a length that is not offered',
      PREVIEW_QUERY.replace('selection=all', 'selection=best&target=61'),
    ],
    ['no style at all', PREVIEW_QUERY.replace('style=classique&', '')],
  ])('answers 400 for %s', async (_name, query) => {
    const agent = await signedIn(subject, 'moderator')

    const response = await agent.get(url(query))

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('request.invalid')
  })

  it('answers 409 book.empty for an album with nothing published', async () => {
    subject.events.seed(
      anEvent({ id: 'empty-id', slug: 'vide', ownerId: OWNER, joinCode: 'C5M8QR' }),
    )
    subject.memberships.seed({
      eventId: asEventId('empty-id'),
      userId: asUserId(OWNER),
      role: 'owner',
      grantedAt: AT,
    })
    const agent = await signedIn(subject, 'owner')

    const response = await agent.get('/api/events/vide/book/preview?' + PREVIEW_QUERY)

    expect(response.status).toBe(409)
    expect(response.body.error.code).toBe('book.empty')
  })
})

// ------------------------------------------------------------------------- the host's draft (spec 47)

const SETTINGS = {
  title: 'Mariage de Camille',
  subtitle: '14 juin 2026',
  style: 'classique',
  selection: { kind: 'all' },
  showAuthors: true,
  showCaptions: true,
  includeGuestbook: false,
  printVersion: false,
} as const

const DRAFT_URL = '/api/events/mariage/book/draft'

/** A draft started by the owner, and the agent that started it. */
const withDraft = async (who: 'owner' | 'moderator' = 'owner') => {
  const agent = await signedIn(subject, who)
  const created = await agent.post(DRAFT_URL).send(SETTINGS)
  expect(created.status).toBe(201)
  return { agent, created }
}

describe('who may call the draft routes', () => {
  const DRAFT_ROUTES = [
    ['post', DRAFT_URL, SETTINGS],
    ['get', DRAFT_URL, undefined],
    [
      'post',
      `${DRAFT_URL}/edits`,
      { revision: 1, edit: { op: 'setText', key: 'title', text: 'x' } },
    ],
    ['put', `${DRAFT_URL}/options`, { revision: 1, options: SETTINGS }],
    ['delete', DRAFT_URL, undefined],
    ['get', `${DRAFT_URL}/preview`, undefined],
  ] as const

  it.each(DRAFT_ROUTES)('%s %s answers 401 without a session', async (method, url, body) => {
    const response = await request(subject.app)[method](url).send(body)

    expect(response.status).toBe(401)
  })

  it.each(DRAFT_ROUTES)(
    '%s %s answers 404 to a moderator of another event',
    async (method, url, body) => {
      const agent = await signedIn(subject, 'gala')

      const response = await agent[method](url).send(body)

      expect(response.status).toBe(404)
      expect(response.body.error.code).toBe('event.notFound')
    },
  )

  it.each(DRAFT_ROUTES)('%s %s refuses a guest device token', async (method, url, body) => {
    const cookie = `${GUEST_COOKIE}=${subject.issueGuestToken(WEDDING, GUEST)}`

    const response = await request(subject.app)[method](url).set('Cookie', cookie).send(body)

    expect(response.status).toBe(401)
  })

  it('lets a moderator, not only the owner, start, edit and read the draft (decision 2)', async () => {
    const { agent, created } = await withDraft('moderator')

    const edited = await agent.post(`${DRAFT_URL}/edits`).send({
      revision: created.body.revision,
      edit: { op: 'setText', key: 'title', text: 'Mine' },
    })
    const read = await agent.get(DRAFT_URL)

    expect(edited.status).toBe(200)
    expect(read.status).toBe(200)
    expect(read.body.edits.texts.title).toBe('Mine')
  })
})

describe('POST /api/events/:eventSlug/book/draft', () => {
  it('answers 201 with the draft at revision 1: options, pages with ids, proof and tray, never cached', async () => {
    const { created } = await withDraft()

    expect(created.headers['cache-control']).toBe('no-store')
    expect(created.body).toMatchObject({
      revision: 1,
      options: { title: 'Mariage de Camille', style: 'classique' },
      edits: { texts: {}, removedPhotos: [] },
      acks: [],
      tray: { photos: [], total: 0 },
    })
    expect(
      created.body.plan.pages.every((page: { id?: string }) => typeof page.id === 'string'),
    ).toBe(true)
    expect(created.body.proof).toHaveProperty('block')
    expect(JSON.stringify(created.body)).toContain('p-wedding')
  })

  it('announces book.draftChanged on the bus', async () => {
    await withDraft()

    expect(subject.bus.published).toContainEqual({
      type: 'book.draftChanged',
      eventId: asEventId(WEDDING),
      revision: 1,
    })
  })

  it('answers 409 book.draftExists to a second draft', async () => {
    const { agent } = await withDraft()

    const again = await agent.post(DRAFT_URL).send(SETTINGS)

    expect(again.status).toBe(409)
    expect(again.body.error.code).toBe('book.draftExists')
  })

  it.each([
    ['an unknown key', { ...SETTINGS, layout: 'four' }],
    ['no style', { ...SETTINGS, style: undefined }],
    ['an unknown style', { ...SETTINGS, style: 'neon' }],
  ])('answers 400 for %s', async (_name, body) => {
    const agent = await signedIn(subject, 'owner')

    const response = await agent.post(DRAFT_URL).send(body)

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('request.invalid')
  })

  it('answers 503 book.unavailable when the function is switched off', async () => {
    subject.state.enabled = false
    const agent = await signedIn(subject, 'owner')

    const response = await agent.post(DRAFT_URL).send(SETTINGS)

    expect(response.status).toBe(503)
    expect(response.body.error.code).toBe('book.unavailable')
  })

  it('makes an automatic request answer 409 book.draftExists, and leaves a finished book alone', async () => {
    const { agent } = await withDraft()

    const automatic = await agent.post('/api/events/mariage/book').send(BODY)

    expect(automatic.status).toBe(409)
    expect(automatic.body.error.code).toBe('book.draftExists')
  })
})

describe('GET /api/events/:eventSlug/book/draft', () => {
  it('answers 404 book.notFound while there is no draft', async () => {
    const agent = await signedIn(subject, 'owner')

    const response = await agent.get(DRAFT_URL)

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('book.notFound')
  })

  it('reads the draft, never stored by a cache, and refuses a query it does not know', async () => {
    const { agent } = await withDraft()

    const read = await agent.get(DRAFT_URL)
    const withOffset = await agent.get(`${DRAFT_URL}?tray=60`)
    const bad = await agent.get(`${DRAFT_URL}?tray=-1`)
    const extra = await agent.get(`${DRAFT_URL}?page=2`)

    expect(read.status).toBe(200)
    expect(read.headers['cache-control']).toBe('no-store')
    expect(read.body.revision).toBe(1)
    expect(withOffset.status).toBe(200)
    expect(bad.status).toBe(400)
    expect(extra.status).toBe(400)
  })

  it('fails closed: a photograph that is not published is never shown, stored in the draft or not', async () => {
    const { agent } = await withDraft()
    const stored = (await subject.drafts.find(asEventId(WEDDING)))!
    await subject.drafts.save(
      asEventId(WEDDING),
      {
        ...stored,
        revision: 2,
        plan: {
          ...stored.plan,
          pages: stored.plan.pages.map((page) =>
            page.slots.length > 0
              ? { ...page, slots: [...page.slots, { photoId: 'p-gone' as never }] }
              : page,
          ),
        },
      },
      1,
      subject.clock.now(),
    )

    const read = await agent.get(DRAFT_URL)

    expect(read.status).toBe(200)
    expect(JSON.stringify(read.body)).not.toContain('p-gone')
  })

  it('lists the photographs the plan does not place, with the thumbnail the API already serves', async () => {
    const { agent } = await withDraft()
    const stored = (await subject.drafts.find(asEventId(WEDDING)))!
    await subject.drafts.save(
      asEventId(WEDDING),
      {
        ...stored,
        revision: 2,
        plan: { ...stored.plan, pages: stored.plan.pages.map((page) => ({ ...page, slots: [] })) },
      },
      1,
      subject.clock.now(),
    )

    const read = await agent.get(DRAFT_URL)

    expect(read.body.tray.total).toBe(1)
    expect(read.body.tray.photos[0]).toMatchObject({ id: 'p-wedding', hearts: 0 })
    expect(read.body.tray.photos[0].thumbUrl).toContain('/api/events/mariage/photos/p-wedding/')
  })

  it('counts its reads apart from the writes and from the book request limiter, and the preview counts with the reads', async () => {
    const { agent } = await withDraft()
    const preview = `/api/events/mariage/book/preview?${PREVIEW_QUERY}`

    for (let n = 0; n < 30; n += 1) await agent.get(DRAFT_URL).expect(200)
    for (let n = 0; n < 30; n += 1) await agent.get(preview).expect(200)
    const limited = await agent.get(DRAFT_URL)
    const previewLimited = await agent.get(preview)
    const write = await agent
      .post(`${DRAFT_URL}/edits`)
      .send({ revision: 1, edit: { op: 'setText', key: 'title', text: 'still allowed' } })
    const request = await agent.get('/api/events/mariage/book')

    expect(limited.status).toBe(429)
    expect(limited.body.error.code).toBe('rate.limited')
    expect(previewLimited.status).toBe(429)
    expect(write.status).toBe(200)
    expect(request.status).toBe(200)
  })
})

describe('GET /api/events/:eventSlug/book/draft/preview', () => {
  const PREVIEW_URL = `${DRAFT_URL}/preview`

  it('answers 404 book.notFound while there is no draft', async () => {
    const agent = await signedIn(subject, 'owner')

    const response = await agent.get(PREVIEW_URL)

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('book.notFound')
  })

  it('draws the draft: page ids, no text origin yet, fits empty, never cached', async () => {
    const { agent } = await withDraft()

    const response = await agent.get(PREVIEW_URL)

    expect(response.status).toBe(200)
    expect(response.headers['cache-control']).toBe('no-store')
    expect(response.body.pages.length).toBeGreaterThan(0)
    expect(response.body.pages.every((page: { id?: string }) => typeof page.id === 'string')).toBe(
      true,
    )
    expect(response.body.textOrigins).toEqual({})
    expect(response.body.fits).toEqual({ texts: {}, captions: {} })
    expect(response.body.cover.title).toBe('Mariage de Camille')
    expect(response.body.cover.photo.thumbUrl).toContain('/api/events/mariage/photos/')
  })

  it('answers 409 book.empty once every photograph has been taken out, and draws again after the undo', async () => {
    const { agent, created } = await withDraft()
    const ids = new Set<string>(
      (await agent.get(PREVIEW_URL)).body.pages.flatMap((page: { photos: { id: string }[] }) =>
        page.photos.map((photo) => photo.id),
      ),
    )
    expect(ids.size).toBeGreaterThan(0)
    let revision: number = created.body.revision
    let inverse: unknown
    for (const photoId of ids) {
      const edited = await agent
        .post(`${DRAFT_URL}/edits`)
        .send({ revision, edit: { op: 'removePhoto', photoId } })
        .expect(200)
      revision = edited.body.revision
      inverse = edited.body.inverse
    }

    const emptied = await agent.get(PREVIEW_URL)
    await agent.post(`${DRAFT_URL}/edits`).send({ revision, edit: inverse }).expect(200)

    expect([emptied.status, emptied.body.error.code]).toEqual([409, 'book.empty'])
    expect((await agent.get(PREVIEW_URL)).status).toBe(200)
  })

  it('gives back what the guest wrote even when the host hid it, and the automatic preview does not', async () => {
    const { agent, created } = await withDraft()
    const first = (await agent.get(PREVIEW_URL)).body.pages.find(
      (page: { photos: unknown[] }) => page.photos.length > 0,
    ).photos[0]
    await agent
      .post(`${DRAFT_URL}/edits`)
      .send({
        revision: created.body.revision,
        edit: { op: 'setCaption', photoId: first.id, caption: { mode: 'hidden' } },
      })
      .expect(200)

    const draft = (await agent.get(PREVIEW_URL)).body.pages
      .flatMap((page: { photos: { id: string; caption: string | null }[] }) => page.photos)
      .find((photo: { id: string }) => photo.id === first.id)
    const automatic = (
      await agent.get(`/api/events/mariage/book/preview?${PREVIEW_QUERY}`)
    ).body.pages.flatMap((page: { photos: object[] }) => page.photos)[0]

    expect(draft.caption).toBeNull()
    expect(draft).toHaveProperty('guestCaption')
    expect(automatic).not.toHaveProperty('guestCaption')
  })

  it('applies the host texts and says where they come from and whether they fit', async () => {
    const { agent, created } = await withDraft()
    await agent
      .post(`${DRAFT_URL}/edits`)
      .send({
        revision: created.body.revision,
        edit: { op: 'setText', key: 'title', text: 'Titre du livre '.repeat(5).trim() },
      })
      .expect(200)
    await agent
      .post(`${DRAFT_URL}/edits`)
      .send({
        revision: created.body.revision + 1,
        edit: { op: 'setText', key: 'subtitle', text: 'Le 14 juin' },
      })
      .expect(200)

    const response = await agent.get(PREVIEW_URL)

    expect(response.body.cover.title).toBe('Titre du livre '.repeat(5).trim())
    expect(response.body.textOrigins).toMatchObject({ title: 'host', subtitle: 'host' })
    expect(response.body.fits.texts.title).toBe('smaller')
    expect(response.body.fits.texts.subtitle).toBe('ok')
  })

  it('is read by a moderator too, and fails closed on a photograph that is no longer published', async () => {
    const { agent } = await withDraft('moderator')
    const stored = (await subject.drafts.find(asEventId(WEDDING)))!
    await subject.drafts.save(
      asEventId(WEDDING),
      {
        ...stored,
        revision: 2,
        plan: {
          ...stored.plan,
          pages: stored.plan.pages.map((page) =>
            page.slots.length > 0
              ? { ...page, slots: [...page.slots, { photoId: 'p-gone' as never }] }
              : page,
          ),
        },
      },
      1,
      subject.clock.now(),
    )

    const response = await agent.get(PREVIEW_URL)

    expect(response.status).toBe(200)
    expect(JSON.stringify(response.body)).not.toContain('p-gone')
  })

  it('answers 503 book.unavailable when the function is switched off', async () => {
    const { agent } = await withDraft()
    subject.state.enabled = false

    const response = await agent.get(PREVIEW_URL)

    expect(response.status).toBe(503)
    expect(response.headers['cache-control']).toBe('no-store')
  })

  it('leaves the automatic preview as it was: no page id, no fits, no origins', async () => {
    const agent = await signedIn(subject, 'owner')

    const response = await agent.get(`/api/events/mariage/book/preview?${PREVIEW_QUERY}`)

    expect(response.status).toBe(200)
    expect(response.body).not.toHaveProperty('fits')
    expect(response.body).not.toHaveProperty('textOrigins')
    expect(response.body.pages[0]).not.toHaveProperty('id')
  })
})

describe('the draft write limiter', () => {
  it('allows 120 writes a minute across the four write routes, then answers 429; reads and POST /book are not touched', async () => {
    const { agent } = await withDraft()
    const setText = (n: number) =>
      agent
        .post(`${DRAFT_URL}/edits`)
        .send({ revision: 1, edit: { op: 'setText', key: 'title', text: `t${n}` } })
    // The write of `withDraft` is the first; edits at a stale revision still spend the budget (409), as does a dry run.
    for (let n = 0; n < 60; n += 1) await setText(n)
    for (let n = 0; n < 59; n += 1) {
      await agent
        .put(`${DRAFT_URL}/options`)
        .send({ revision: 1, options: SETTINGS, dryRun: true })
        .expect(409)
    }

    const limited = await agent.delete(DRAFT_URL)
    const read = await agent.get(DRAFT_URL)
    const book = await agent.get('/api/events/mariage/book')

    expect(limited.status).toBe(429)
    expect(limited.body.error.code).toBe('rate.limited')
    expect(read.status).toBe(200)
    expect(book.status).toBe(200)
  })
})

describe('POST /api/events/:eventSlug/book/draft/edits', () => {
  const edit = (
    revision: number,
    op: object = { op: 'setText', key: 'title', text: 'Pour Léa' },
  ) => ({
    revision,
    edit: op,
  })

  it('applies the operation, answers the draft at the next revision with the inverse, and announces it', async () => {
    const { agent } = await withDraft()

    const response = await agent.post(`${DRAFT_URL}/edits`).send(edit(1))

    expect(response.status).toBe(200)
    expect(response.headers['cache-control']).toBe('no-store')
    expect(response.body.revision).toBe(2)
    expect(response.body.edits.texts.title).toBe('Pour Léa')
    expect(response.body.inverse).toEqual({ op: 'setText', key: 'title', text: null })
    expect(subject.bus.published).toContainEqual({
      type: 'book.draftChanged',
      eventId: asEventId(WEDDING),
      revision: 2,
    })
  })

  it('undoes by sending the inverse back, and redoes by sending the operation again', async () => {
    const { agent } = await withDraft()
    const done = await agent.post(`${DRAFT_URL}/edits`).send(edit(1))

    const undone = await agent.post(`${DRAFT_URL}/edits`).send(edit(2, done.body.inverse))
    const redone = await agent.post(`${DRAFT_URL}/edits`).send(edit(3))

    expect(undone.body.edits.texts).toEqual({})
    expect(redone.body.edits.texts.title).toBe('Pour Léa')
    expect(redone.body.revision).toBe(4)
  })

  it('takes a photograph put back into the tray out again with the inverse, and redoes it', async () => {
    const { agent } = await withDraft()
    const send = (revision: number, op: object) =>
      agent.post(`${DRAFT_URL}/edits`).send(edit(revision, op))
    const restore = { op: 'restorePhoto', photoId: 'p-wedding' }
    await send(1, { op: 'removePhoto', photoId: 'p-wedding' }).expect(200)
    const back = await send(2, restore)

    const undone = await send(3, back.body.inverse)
    const redone = await send(4, restore)

    expect(back.body.edits.removedPhotos).toEqual([])
    expect(undone.status).toBe(200)
    expect(undone.body.edits.removedPhotos).toEqual(['p-wedding'])
    expect(redone.status).toBe(200)
    expect(redone.body.edits.removedPhotos).toEqual([])
  })

  it('answers 409 book.draftConflict to a revision that moved, and writes nothing', async () => {
    const { agent } = await withDraft()
    await agent.post(`${DRAFT_URL}/edits`).send(edit(1)).expect(200)

    const stale = await agent
      .post(`${DRAFT_URL}/edits`)
      .send(edit(1, { op: 'setText', key: 'title', text: 'Autre' }))

    expect(stale.status).toBe(409)
    expect(stale.body.error.code).toBe('book.draftConflict')
    expect((await agent.get(DRAFT_URL)).body.edits.texts.title).toBe('Pour Léa')
  })

  it('answers 409 book.draftConflict to a restore that no longer fits, whatever the revision', async () => {
    const { agent } = await withDraft()

    const response = await agent.post(`${DRAFT_URL}/edits`).send(
      edit(1, {
        op: 'restore',
        after: null,
        replace: ['p-unknown'],
        pages: [],
        edits: {},
        removed: { added: [], dropped: [] },
      }),
    )

    expect(response.status).toBe(409)
    expect(response.body.error.code).toBe('book.draftConflict')
  })

  it('answers 400 book.editInvalid to an operation that breaks an invariant or names a photograph outside the event', async () => {
    const { agent } = await withDraft()

    const outside = await agent
      .post(`${DRAFT_URL}/edits`)
      .send(edit(1, { op: 'removePhoto', photoId: 'p-gala' }))
    const tooLong = await agent
      .post(`${DRAFT_URL}/edits`)
      .send(edit(1, { op: 'setText', key: 'title', text: 'x'.repeat(1_000) }))

    for (const response of [outside, tooLong]) {
      expect(response.status).toBe(400)
      expect(response.body.error.code).toBe('book.editInvalid')
    }
    // It does not say whether that id exists elsewhere.
    expect(JSON.stringify(outside.body)).not.toContain('gala')
  })

  it.each([
    ['an unknown operation', { revision: 1, edit: { op: 'explode' } }],
    [
      'an extra key on an operation',
      { revision: 1, edit: { op: 'resetPage', page: 'p1', more: 1 } },
    ],
    ['no revision', { edit: { op: 'resetPage', page: 'p1' } }],
    ['a revision of 0', { revision: 0, edit: { op: 'resetPage', page: 'p1' } }],
    [
      'an extra key on the body',
      { revision: 1, edit: { op: 'resetPage', page: 'p1' }, force: true },
    ],
    [
      'a focal point outside the photograph',
      { revision: 1, edit: { op: 'setFocal', photoId: 'p-wedding', focal: { x: 2, y: 0 } } },
    ],
  ])('answers 400 request.invalid for %s', async (_name, body) => {
    const { agent } = await withDraft()

    const response = await agent.post(`${DRAFT_URL}/edits`).send(body)

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('request.invalid')
  })

  it('answers 404 book.notFound while there is no draft', async () => {
    const agent = await signedIn(subject, 'owner')

    const response = await agent.post(`${DRAFT_URL}/edits`).send(edit(1))

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('book.notFound')
  })

  it('answers 503 book.unavailable when the function is switched off', async () => {
    const { agent } = await withDraft()
    subject.state.enabled = false

    const response = await agent.post(`${DRAFT_URL}/edits`).send(edit(1))

    expect(response.status).toBe(503)
    expect(response.body.error.code).toBe('book.unavailable')
  })
})

describe('PUT /api/events/:eventSlug/book/draft/options', () => {
  it('with dryRun says what would be lost and writes nothing', async () => {
    const { agent } = await withDraft()

    const response = await agent
      .put(`${DRAFT_URL}/options`)
      .send({ revision: 1, options: { ...SETTINGS, style: 'noir' }, dryRun: true })

    expect(response.status).toBe(200)
    expect(response.body.dryRun).toBe(true)
    expect(response.body.report).toEqual(
      expect.objectContaining({
        lostChapterTitles: expect.any(Array),
        rearrangedPages: expect.any(Number),
      }),
    )
    expect((await agent.get(DRAFT_URL)).body).toMatchObject({
      revision: 1,
      options: { style: 'classique' },
    })
  })

  it('recomposes at the next revision and announces it', async () => {
    const { agent } = await withDraft()

    const response = await agent
      .put(`${DRAFT_URL}/options`)
      .send({ revision: 1, options: { ...SETTINGS, style: 'noir' } })

    expect(response.status).toBe(200)
    expect(response.body).toMatchObject({ revision: 2, dryRun: false, options: { style: 'noir' } })
    expect(subject.bus.published).toContainEqual({
      type: 'book.draftChanged',
      eventId: asEventId(WEDDING),
      revision: 2,
    })
  })

  it('answers 409 book.draftConflict to a revision that moved, and 400 to a body it does not know', async () => {
    const { agent } = await withDraft()

    const stale = await agent.put(`${DRAFT_URL}/options`).send({ revision: 7, options: SETTINGS })
    const bad = await agent
      .put(`${DRAFT_URL}/options`)
      .send({ revision: 1, options: SETTINGS, extra: 1 })

    expect(stale.status).toBe(409)
    expect(stale.body.error.code).toBe('book.draftConflict')
    expect(bad.status).toBe(400)
  })
})

describe('DELETE /api/events/:eventSlug/book/draft', () => {
  it('answers 204, removes the draft only, announces revision 0 and is idempotent', async () => {
    await seedDoneBook(subject, WEDDING, 'mariage')
    const { agent } = await withDraft()

    const first = await agent.delete(DRAFT_URL)
    const second = await agent.delete(DRAFT_URL)

    expect(first.status).toBe(204)
    expect(second.status).toBe(204)
    expect((await agent.get(DRAFT_URL)).status).toBe(404)
    expect((await agent.get('/api/events/mariage/book')).body.status).toBe('done')
    expect(subject.bus.published.at(-1)).toEqual({
      type: 'book.draftChanged',
      eventId: asEventId(WEDDING),
      revision: 0,
    })
  })

  it('is left alone by DELETE /book', async () => {
    const { agent } = await withDraft()

    await agent.delete('/api/events/mariage/book').expect(204)

    expect((await agent.get(DRAFT_URL)).status).toBe(200)
  })
})

describe('GET /api/events/:eventSlug/book and the draft', () => {
  it('says draft null, then the revision and the time of the last write', async () => {
    const agent = await signedIn(subject, 'owner')
    const before = await agent.get('/api/events/mariage/book')
    await agent.post(DRAFT_URL).send(SETTINGS).expect(201)
    const after = await agent.get('/api/events/mariage/book')

    expect(before.body.draft).toBeNull()
    expect(after.body.draft).toEqual({ revision: 1, updatedAt: subject.clock.now().toISOString() })
  })
})
