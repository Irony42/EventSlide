import { beforeEach, describe, expect, it } from 'vitest'
import { FakeGuestInviteRepository } from '../../testing/fakeGuestInviteRepository'
import { requestBook, type AlbumBook, type BookOptions } from '../../../domain/book/albumBook'
import { bookPhotoOf, createDraft, type BookDraft } from '../../../domain/book/bookDraft'
import { applyBookEdit, repairDraft, type BookEdit } from '../../../domain/book/bookEditPlan'
import { asEventId } from '../../../domain/shared/ids'
import { AT, anEvent, aGuest, aGuestbookEntry, aPhoto, atPlus } from '../../testing/builders'
import { CapturingLogger } from '../../testing/capturingLogger'
import { FakeAlbumBookDraftRepository } from '../../testing/fakeAlbumBookDraftRepository'
import { FakeAlbumBookRepository } from '../../testing/fakeAlbumBookRepository'
import { FakeBookFileStore } from '../../testing/fakeBookFileStore'
import { FakeBookRenderer } from '../../testing/fakeBookRenderer'
import { FakeBookTextMeasurer } from '../../testing/fakeBookTextMeasurer'
import { FakeClientRepository } from '../../testing/fakeClientRepository'
import { FakeClipJobRepository } from '../../testing/fakeClipJobRepository'
import { FakeClock } from '../../testing/fakeClock'
import { FakeEventRepository } from '../../testing/fakeEventRepository'
import { FakeGuestRepository } from '../../testing/fakeGuestRepository'
import { FakeGuestbookRepository } from '../../testing/fakeGuestbookRepository'
import { FakeMissionRepository } from '../../testing/fakeMissionRepository'
import { FakePhotoRepository } from '../../testing/fakePhotoRepository'
import { FakeReactionRepository } from '../../testing/fakeReactionRepository'
import { InMemoryMediaStore } from '../../testing/inMemoryMediaStore'
import { RecordingEventBus } from '../../testing/recordingEventBus'
import { makeBuildNextAlbumBook } from './buildNextAlbumBook'
import { makeReadBookFacts } from './readBookFacts'
import { makeRequestAlbumBook } from './requestAlbumBook'
import { makeGetAlbumBook } from './getAlbumBook'

const EVENT = asEventId('event-1')
const OPTIONS: BookOptions = {
  title: 'Mariage',
  subtitle: '',
  language: 'fr',
  style: 'classique',
  selection: { kind: 'all' },
  showAuthors: false,
  showCaptions: true,
  includeGuestbook: false,
  printVersion: false,
  timeZone: 'Europe/Paris',
}
const BYTES = new TextEncoder().encode('jpeg')

let events: FakeEventRepository
let photos: FakePhotoRepository
let books: FakeAlbumBookRepository
let drafts: FakeAlbumBookDraftRepository
let media: InMemoryMediaStore
let renderer: FakeBookRenderer
let clock: FakeClock
let guestbook: FakeGuestbookRepository
let reactions: FakeReactionRepository
let guests: FakeGuestRepository
let measurer: FakeBookTextMeasurer

const seed = async (
  id: string,
  at: number,
  status: 'published' | 'hidden' = 'published',
  file = true,
  caption: string | null = null,
) => {
  const photo = aPhoto({ id, eventId: 'event-1', status, createdAt: atPlus(at), caption })
  photos.seed(photo)
  if (file) await media.put(photo.eventId, photo.hashFor('display'), 'display', BYTES)
}

const readFacts = () =>
  makeReadBookFacts({
    invites: new FakeGuestInviteRepository(),
    guests: new FakeGuestRepository(),
    photos,
    reactions,
    guestbook,
  })

/** A draft made the way PR 3c-api will: composed from what is published, then edited. */
const draftOf = async (edit: (draft: BookDraft) => BookDraft = (d) => d): Promise<BookDraft> => {
  const { facts } = await readFacts()(EVENT, clock.now(), 60)
  const rows = [...facts.photos].map(([id, fact]) => bookPhotoOf(id, fact))
  const draft = createDraft(
    {
      photos: rows,
      messages: [],
      counts: {
        photos: rows.length,
        photographers: 0,
        hearts: 0,
        messages: 0,
        voices: 0,
        videos: 0,
      },
    },
    OPTIONS,
    clock.now(),
  )
  const edited = edit(draft)
  await drafts.create(EVENT, edited, clock.now())
  return edited
}

const request = (revision = 1) =>
  makeRequestAlbumBook({
    events,
    clients: new FakeClientRepository(),
    photos,
    books,
    drafts,
    readFacts: readFacts(),
    measurer,
    bus: new RecordingEventBus(),
    clock,
    policy: { enabled: true, maxPerEventPerDay: 3, printEnabled: true, maxMessages: 60 },
  })({ eventId: EVENT, fromDraft: { revision }, acknowledged: true })

const build = () => {
  const clients = new FakeClientRepository()
  return makeBuildNextAlbumBook({
    events,
    clients,
    guests,
    photos,
    reactions,
    guestbook,
    missions: new FakeMissionRepository(photos),
    invites: new FakeGuestInviteRepository(),
    media,
    books,
    bookFiles: new FakeBookFileStore(),
    renderer,
    clips: new FakeClipJobRepository(),
    bus: new RecordingEventBus(),
    clock,
    logger: new CapturingLogger(),
    diskHasRoom: async () => true,
    policy: {
      maxPhotos: 300,
      maxBytes: 1e9,
      maxPrintBytes: 1e9,
      maxMessages: 60,
      ttlDays: 7,
      maxTotalBytes: 1e12,
      maxWaitMs: 0,
      capNoticeDays: 30,
    },
  })()
}

beforeEach(async () => {
  guests = new FakeGuestRepository()
  const clients = new FakeClientRepository()
  events = new FakeEventRepository({ clients })
  events.seed(anEvent({ id: 'event-1' }))
  photos = new FakePhotoRepository()
  books = new FakeAlbumBookRepository()
  drafts = new FakeAlbumBookDraftRepository()
  media = new InMemoryMediaStore()
  renderer = new FakeBookRenderer()
  guestbook = new FakeGuestbookRepository()
  reactions = new FakeReactionRepository()
  measurer = new FakeBookTextMeasurer()
  clock = new FakeClock(atPlus(60 * 60_000))
  await seed('p1', 1_000)
  await seed('p2', 2_000)
  await seed('p3', 3_000)
})

const planIds = (book: AlbumBook | null): string[] =>
  (book?.validatedPlan?.pages ?? []).flatMap((page) => page.slots.map((slot) => slot.photoId))

describe('requestAlbumBook from a draft (spec 47)', () => {
  it('writes the queued row with the validated copy, the revision and the snapshot of now', async () => {
    await draftOf()

    const result = await request()

    expect(result.ok).toBe(true)
    const row = await books.find(EVENT)
    expect(row).toMatchObject({ status: 'queued', fromDraftRevision: 1, snapshotAt: clock.now() })
    expect(planIds(row).sort()).toEqual(['p1', 'p2', 'p3'])
    expect(row?.validatedEdits).not.toBeNull()
  })

  it('refuses a revision that moved, and a draft that is gone: book.draftConflict', async () => {
    await draftOf()

    const moved = await request(7)
    await drafts.delete(EVENT)
    const gone = await request(1)

    expect(!moved.ok && moved.error.code).toBe('book.draftConflict')
    expect(!gone.ok && gone.error.code).toBe('book.draftConflict')
    expect(await books.find(EVENT)).toBeNull()
  })

  it('refuses an automatic request while a draft exists: book.draftExists', async () => {
    await draftOf()

    const result = await makeRequestAlbumBook({
      events,
      clients: new FakeClientRepository(),
      photos,
      books,
      drafts,
      readFacts: readFacts(),
      measurer,
      bus: new RecordingEventBus(),
      clock,
      policy: { enabled: true, maxPerEventPerDay: 3, printEnabled: true, maxMessages: 60 },
    })({ eventId: EVENT, title: 'Mariage', layout: 'four', showAuthors: false, showCaptions: true })

    expect(!result.ok && result.error.code).toBe('book.draftExists')
  })

  it('repairs against what is published now: a photograph that left is not in the validated copy', async () => {
    await draftOf()
    await seed('p2', 2_000, 'hidden')

    await request()

    expect(planIds(await books.find(EVENT)).sort()).toEqual(['p1', 'p3'])
  })

  it('refuses a red point of the proof, measured: book.proofBlocking', async () => {
    await draftOf((draft) => ({
      ...draft,
      edits: { ...draft.edits, texts: { back: 'M'.repeat(600) } },
    }))

    const result = await request()

    expect(!result.ok && result.error.code).toBe('book.proofBlocking')
    expect(await books.find(EVENT)).toBeNull()
  })

  it('lets a text that fits under its base size through: only an overflow blocks', async () => {
    await draftOf((draft) => ({
      ...draft,
      edits: { ...draft.edits, texts: { title: 'M'.repeat(80) } },
    }))

    expect((await request()).ok).toBe(true)
  })

  it('judges the host cover title by the rules of the dialog', async () => {
    await draftOf((draft) => ({
      ...draft,
      edits: { ...draft.edits, texts: { title: 'x'.repeat(500) } },
    }))

    const result = await request()

    expect(!result.ok && result.error.code).toBe('book.titleTooLong')
  })

  it('does not count a request whose previous book failed or was voided by a removal', async () => {
    for (const [status, staleReason] of [
      ['failed', null],
      ['stale', 'photoRemoved'],
      ['stale', 'messageRemoved'],
      ['stale', 'captionChanged'],
    ] as const) {
      books = new FakeAlbumBookRepository()
      for (let n = 0; n < 3; n += 1) {
        await books.saveRequest(requestBook(EVENT, OPTIONS, atPlus(60_000 * (n + 1))))
      }
      const last = await books.find(EVENT)
      await books.save({
        ...(last as AlbumBook),
        status,
        staleReason,
        failureCode: status === 'failed' ? 'unexpected' : null,
      })
      await draftOf()

      const result = await request()

      expect(result.ok, `${status} ${staleReason}`).toBe(true)
      await drafts.delete(EVENT)
    }
  })

  it('keeps a request given back after the book was redone: a removal between two validations costs nothing, durably', async () => {
    await draftOf()
    for (let n = 0; n < 2; n += 1) {
      clock.advance(60_000)
      expect((await request()).ok).toBe(true)
      await build()
    }
    // A guest's photograph leaves: the book (v2) goes stale, its request is given back.
    await books.invalidate(EVENT, 'photoRemoved', clock.now())
    clock.advance(60_000)
    expect((await request()).ok).toBe(true)
    await build()

    // Counted: v1 and v3. The fourth validation passes, the fifth is the third counted request.
    clock.advance(60_000)
    expect((await request()).ok).toBe(true)
    await build()
    clock.advance(60_000)
    const fifth = await request()
    expect(!fifth.ok && fifth.error.code).toBe('book.dailyLimitReached')
  })

  it('counts a request whose previous book is done, or stale for another reason', async () => {
    for (const [status, staleReason] of [
      ['done', null],
      ['stale', 'fileMissing'],
    ] as const) {
      books = new FakeAlbumBookRepository()
      for (let n = 0; n < 3; n += 1) {
        await books.saveRequest(requestBook(EVENT, OPTIONS, atPlus(60_000 * (n + 1))))
      }
      const last = await books.find(EVENT)
      await books.save({ ...(last as AlbumBook), status, staleReason })
      await draftOf()

      const result = await request()

      expect(!result.ok && result.error.code, `${status}`).toBe('book.dailyLimitReached')
      await drafts.delete(EVENT)
    }
  })

  it('tells how many requests are left today, not counting the ones a removal voided', async () => {
    for (let n = 0; n < 3; n += 1) {
      await books.saveRequest(requestBook(EVENT, OPTIONS, atPlus(60_000 * (n + 1))))
    }
    const get = () =>
      makeGetAlbumBook({
        events,
        books,
        photos,
        guestbook,
        bookFiles: new FakeBookFileStore(),
        drafts,
        maxPhotos: 300,
        maxMessages: 60,
        printEnabled: true,
        maxPerEventPerDay: 3,
        clock,
      })({ eventId: EVENT })
    const before = await get()
    const last = (await books.find(EVENT)) as AlbumBook
    await books.save({ ...last, status: 'stale', staleReason: 'photoRemoved' })
    const after = await get()

    expect(before.ok && before.value.requestsLeftToday).toBe(0)
    expect(after.ok && after.value.requestsLeftToday).toBe(1)
  })
})

describe('buildNextAlbumBook on a book validated from a draft (spec 47)', () => {
  it('renders the validated plan, without composing again: a photograph published since is not in it', async () => {
    await draftOf()
    await request()
    await seed('p4', 500) // published before the snapshot, after the draft

    const outcome = await build()

    expect(outcome).toMatchObject({ kind: 'built', photoCount: 3 })
    expect(renderer.books[0]?.photos.filter((id, i, all) => all.indexOf(id) === i).sort()).toEqual([
      'p1',
      'p2',
      'p3',
    ])
    expect((await books.find(EVENT))?.plan?.selectedCount).toBe(3)
  })

  it('repairs the plan against what it reads: a photograph without its file is out and counted skipped', async () => {
    await draftOf()
    await request()
    const gone = aPhoto({
      id: 'p2',
      eventId: 'event-1',
      status: 'published',
      createdAt: atPlus(2_000),
    })
    await media.delete(gone.eventId, gone.hashFor('display'))

    await build()

    const row = await books.find(EVENT)
    expect(row?.status).toBe('done')
    expect(row?.skippedCount).toBe(1)
    expect(row?.plan?.selectedCount).toBe(2)
  })

  it('ends stale, with its reason, a draft book whose validated copy was voided: never failed, never recomposed', async () => {
    await draftOf()
    await request()
    const queued = (await books.find(EVENT)) as AlbumBook
    await books.save({
      ...queued,
      validatedPlan: null,
      validatedEdits: null,
      staleReason: 'messageRemoved',
      invalidatedAt: AT,
    })

    const outcome = await build()

    expect(outcome).toEqual({ kind: 'stale', eventId: EVENT })
    expect(await books.find(EVENT)).toMatchObject({
      status: 'stale',
      staleReason: 'messageRemoved',
    })
    expect(renderer.books).toHaveLength(0)
  })

  it('reports a lost copy as superseded when the row moved meanwhile', async () => {
    await draftOf()
    await request()
    const queued = (await books.find(EVENT)) as AlbumBook
    await books.save({ ...queued, validatedPlan: null, validatedEdits: null })
    books.finish = async () => 'superseded'

    expect(await build()).toEqual({ kind: 'superseded', eventId: EVENT })
  })

  it("builds a validated plan whose page ids are not the draft's own (a page with no id, another spelling) and a row with no revision", async () => {
    await draftOf()
    await request()
    const queued = (await books.find(EVENT)) as AlbumBook
    const plan = queued.validatedPlan as NonNullable<AlbumBook['validatedPlan']>
    const [first, second, ...rest] = plan.pages
    const { id: _dropped, ...withoutId } = first!
    await books.save({
      ...queued,
      fromDraftRevision: null,
      validatedPlan: { ...plan, pages: [withoutId, { ...second!, id: 'weird' }, ...rest] },
    })

    const outcome = await build()

    expect(outcome.kind).toBe('built')
  })

  it('treats a draft book with a plan but no edits as having lost its copy', async () => {
    await draftOf()
    await request()
    const queued = (await books.find(EVENT)) as AlbumBook
    await books.save({ ...queued, validatedEdits: null })

    expect(await build()).toEqual({ kind: 'stale', eventId: EVENT })
    expect(renderer.books).toHaveLength(0)
  })

  it('prints the cover texts of the host, and the title of the options when the host left it empty', async () => {
    await draftOf((draft) => ({
      ...draft,
      edits: { ...draft.edits, texts: { title: 'Notre grand jour', subtitle: 'Un été' } },
    }))
    await request()
    await build()
    expect(renderer.books[0]?.input.cover).toMatchObject({
      title: 'Notre grand jour',
      subtitle: 'Un été',
    })

    renderer.books.length = 0
    books = new FakeAlbumBookRepository()
    await drafts.delete(EVENT)
    await draftOf((draft) => ({ ...draft, edits: { ...draft.edits, texts: { title: '  ' } } }))
    await request()
    await build()
    expect(renderer.books[0]?.input.cover.title).toBe('Mariage')
  })

  it('hands the renderer what the host wrote: dedication, text page, end note, back, thanks title, captions and focal points', async () => {
    await seed('p1', 1_000, 'published', true, 'Guest one')
    await seed('p2', 2_000, 'published', true, 'Guest two')
    await seed('p3', 3_000, 'published', true, 'Guest three')
    const { facts } = await readFacts()(EVENT, clock.now(), 60)
    const apply = (draft: BookDraft, edit: BookEdit): BookDraft => {
      const result = applyBookEdit(draft, edit, facts)
      if (!result.ok) throw new Error(`refused ${edit.op} ${JSON.stringify(result.error)}`)
      return result.value.draft
    }
    await draftOf((start) => {
      let draft = apply(start, {
        op: 'setDedication',
        value: { text: 'Pour Léa', signature: 'Pierre' },
      })
      draft = apply(draft, { op: 'addTextPage', chapter: null })
      const entry = draft.edits.textPages[0]!
      draft = apply(draft, {
        op: 'setTextPage',
        id: entry.id,
        title: 'Le menu',
        text: 'Entrée, plat, dessert',
      })
      draft = apply(draft, { op: 'setText', key: 'endNote', text: 'À bientôt' })
      draft = apply(draft, { op: 'setText', key: 'back', text: 'Merci à tous' })
      draft = apply(draft, { op: 'setText', key: 'thanksTitle', text: 'Merci à vous' })
      draft = apply(draft, {
        op: 'setCaption',
        photoId: 'p2' as never,
        caption: { mode: 'hidden' },
      })
      draft = apply(draft, {
        op: 'setCaption',
        photoId: 'p3' as never,
        caption: { mode: 'own', text: 'La mienne' },
      })
      return apply(draft, { op: 'setFocal', photoId: 'p1' as never, focal: { x: 0.2, y: 0.8 } })
    })
    await request()
    await build()

    const book = renderer.books[0]!
    expect(book.input.host).toMatchObject({
      dedication: { text: 'Pour Léa', signature: 'Pierre' },
      endNote: 'À bientôt',
      back: 'Merci à tous',
      thanksTitle: 'Merci à vous',
      focal: { p1: { x: 0.2, y: 0.8 } },
    })
    expect(Object.values(book.input.host!.textPages)).toEqual([
      { title: 'Le menu', text: 'Entrée, plat, dessert' },
    ])
    const captions = book.texts.flatMap((page) => page.captions)
    expect(captions).toContain('Guest one')
    expect(captions).toContain('La mienne')
    expect(captions).not.toContain('Guest two')
    expect(captions).not.toContain('Guest three')
  })

  it('refuses a host subtitle that is not one, and answers for a draft with the guest book on, the captions off and no printer version on the box', async () => {
    await draftOf((draft) => ({
      ...draft,
      edits: { ...draft.edits, texts: { subtitle: 'x'.repeat(500) } },
    }))
    const refused = await request()
    expect(refused.ok).toBe(false)

    await drafts.delete(EVENT)
    await draftOf((draft) => ({
      ...draft,
      options: {
        ...draft.options,
        includeGuestbook: true,
        showCaptions: false,
        printVersion: true,
      },
    }))
    const policyOff = await makeRequestAlbumBook({
      events,
      clients: new FakeClientRepository(),
      photos,
      books,
      drafts,
      readFacts: readFacts(),
      measurer,
      bus: new RecordingEventBus(),
      clock,
      policy: { enabled: true, maxPerEventPerDay: 3, printEnabled: false, maxMessages: 60 },
    })({ eventId: EVENT, fromDraft: { revision: 1 }, acknowledged: true })
    expect(policyOff.ok).toBe(true)
    expect((await books.find(EVENT))?.options.printVersion).toBe(false)
  })
})

describe('the numbers a validated book prints are those of the pass', () => {
  it('says how many messages are left in the export from the messages written now', async () => {
    for (const n of [1, 2]) {
      guestbook.seed(
        aGuestbookEntry({
          id: `m${n}`,
          eventId: 'event-1',
          text: 'Bravo',
          createdAt: atPlus(n),
          moderation: 'auto',
        }),
      )
    }
    // Composed before anybody wrote: the draft counts no message and places none.
    await draftOf((draft) => ({
      ...draft,
      options: { ...draft.options, includeGuestbook: true },
    }))
    await request()

    await build()

    const { plan } = renderer.books[0]!.input
    expect(plan.counts.messages).toBe(2)
    expect(plan.extraMessages).toBe(2 - plan.includedMessages)
    expect(plan.extraMessages).toBeGreaterThan(0)
  })
})

describe('the automatic points of the photographs (spec 53, P2)', () => {
  it('reach the renderer as stored, for the photographs that have one', async () => {
    await photos.setAutoFocal(EVENT, 'p2' as never, { x: 0.2, y: 0.9 })
    await draftOf()
    await request()

    await build()

    expect(renderer.books[0]!.input.autoFocal).toEqual({ p2: { x: 0.2, y: 0.9 } })
  })
})

describe('punctuation in the captions the renderer gets (spec 53, P18)', () => {
  it('keeps a mark typed after a space on the line of its word', async () => {
    await seed('p9', 9_000, 'published', true, 'Vive les mariés !')
    await books.saveRequest(requestBook(EVENT, OPTIONS, atPlus(3_600_000)))

    await build()

    const captions = renderer.books[0]!.texts.flatMap((t) => t.captions)
    expect(captions).toContain(`Vive les mariés${String.fromCharCode(0xa0)}!`)
    // The stored caption is the guest's own.
    expect((await photos.findById(EVENT, 'p9' as never))!.caption!.toString()).not.toContain(
      String.fromCharCode(0xa0),
    )
  })
})

describe('the whole pages reach every path with the same photographs (spec 53, P12)', () => {
  const HOUR = 3_600_000
  /** Two chapters of eight big landscape photographs, the subject of each well off the fold. */
  const wedding = async (caption: string | null = null): Promise<void> => {
    for (let i = 0; i < 16; i += 1) {
      const photo = aPhoto({
        id: `w${String(i).padStart(2, '0')}`,
        eventId: 'event-1',
        status: 'published',
        createdAt: atPlus((i < 8 ? 2 : 5) * HOUR + i * 1_000),
        width: 4000,
        height: 3000,
        autoFocal: { x: 0.2, y: 0.5 },
        caption,
      })
      photos.seed(photo)
      await media.put(photo.eventId, photo.hashFor('display'), 'display', BYTES)
    }
    clock = new FakeClock(atPlus(8 * HOUR))
  }
  const templates = (): string[] => renderer.books[0]!.input.plan.pages.map((p) => p.template)

  it('composes the automatic book with its double page, and hands the renderer each shape', async () => {
    await wedding()
    await books.saveRequest(requestBook(EVENT, OPTIONS, atPlus(8 * HOUR)))

    await build()

    expect(templates().filter((t) => t === 'bleedSpread')).toHaveLength(1)
    // Each chapter's lead keeps its own whole page: the double page is another loved photograph (spec 53, P18).
    expect(templates().filter((t) => t === 'bleedPage')).toHaveLength(2)
    const shapes = renderer.books[0]!.texts.flatMap((t) =>
      t.heroPhoto === undefined ? [] : [t.heroPhoto],
    )
    expect(shapes).toHaveLength(3)
    for (const shape of shapes) expect(shape.width).toBeGreaterThanOrEqual(4000)
  })

  // A caption of the photograph's own keeps the name on it: the facing opening must not write it a second time.
  it.each([
    ['no caption', null, 2],
    ['a caption', 'Le baiser', 0],
  ])(
    'credits the facing photograph on the opening when it has %s',
    async (_name, caption, count) => {
      await wedding(caption)
      guests.seed(aGuest())
      await books.saveRequest(
        requestBook(EVENT, { ...OPTIONS, showAuthors: true }, atPlus(8 * HOUR)),
      )

      await build()

      const credits = renderer.books[0]!.texts.flatMap((t) =>
        t.openingCredit == null ? [] : [t.openingCredit],
      )
      expect(credits).toHaveLength(count)
    },
  )

  it('keeps it in the draft the host asks to build', async () => {
    await wedding()
    const { facts, input } = await readFacts()(EVENT, clock.now(), 60)
    const draft = createDraft(input, OPTIONS, clock.now())
    expect(draft.plan.pages.map((p) => p.template)).toContain('bleedSpread')
    // The facts an edit or a preview repairs against know the subject too.
    expect(repairDraft(draft, facts).plan.pages.map((p) => p.template)).toContain('bleedSpread')
    await drafts.create(EVENT, draft, clock.now())
    await request()

    await build()

    expect(templates()).toContain('bleedSpread')
  })
})
