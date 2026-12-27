import { beforeEach, describe, expect, it } from 'vitest'
import { FakeGuestRepository } from '../../testing/fakeGuestRepository'
import type { BookDraft } from '../../../domain/book/bookDraft'
import type { BookEdit } from '../../../domain/book/bookEditPlan'
import { asEventId, asPhotoId } from '../../../domain/shared/ids'
import { AT, aClient, aReaction, aPhoto, anEvent, atPlus } from '../../testing/builders'
import { CapturingLogger } from '../../testing/capturingLogger'
import { FakeAlbumBookDraftRepository } from '../../testing/fakeAlbumBookDraftRepository'
import { FakeBookTextMeasurer } from '../../testing/fakeBookTextMeasurer'
import { FakeClientRepository } from '../../testing/fakeClientRepository'
import { FakeClock } from '../../testing/fakeClock'
import { FakeEventRepository } from '../../testing/fakeEventRepository'
import { FakeGuestInviteRepository } from '../../testing/fakeGuestInviteRepository'
import { FakeGuestbookRepository } from '../../testing/fakeGuestbookRepository'
import { FakePhotoRepository } from '../../testing/fakePhotoRepository'
import { FakeReactionRepository } from '../../testing/fakeReactionRepository'
import { RecordingEventBus } from '../../testing/recordingEventBus'
import type { AlbumBookDraftRepository } from '../../ports/albumBookDraftRepository'
import { BOOK_TRAY_PAGE, type BookDraftDeps } from './bookDraftAccess'
import type { BookDraftSettings } from './bookDraftOptions'
import { makeCreateBookDraft } from './createBookDraft'
import { makeDeleteBookDraft } from './deleteBookDraft'
import { makeEditBookDraft } from './editBookDraft'
import { makeGetBookDraft } from './getBookDraft'
import { makeReadBookFacts } from './readBookFacts'
import { makeRecomposeBookDraft } from './recomposeBookDraft'

const EVENT = asEventId('event-1')
const SETTINGS: BookDraftSettings = {
  title: 'Mariage',
  subtitle: '',
  style: 'classique',
  selection: { kind: 'all' },
  showAuthors: false,
  showCaptions: true,
  includeGuestbook: false,
  printVersion: false,
  timeZone: 'Europe/Paris',
}

let events: FakeEventRepository
let clients: FakeClientRepository
let photos: FakePhotoRepository
let reactions: FakeReactionRepository
let drafts: FakeAlbumBookDraftRepository
let bus: RecordingEventBus
let logger: CapturingLogger
let clock: FakeClock
let policy: { enabled: boolean; maxPhotos: number; maxMessages: number; printEnabled: boolean }
let store: AlbumBookDraftRepository

const deps = (): BookDraftDeps => ({
  events,
  clients,
  drafts: store,
  invites: new FakeGuestInviteRepository(),
  readFacts: makeReadBookFacts({
    invites: new FakeGuestInviteRepository(),
    guests: new FakeGuestRepository(),
    photos,
    reactions,
    guestbook: new FakeGuestbookRepository(),
  }),
  measurer: new FakeBookTextMeasurer(),
  bus,
  clock,
  logger,
  policy,
})

const create = (settings: BookDraftSettings = SETTINGS, eventId = EVENT) =>
  makeCreateBookDraft(deps())({ eventId, ...settings })
const get = (trayOffset?: number) =>
  makeGetBookDraft(deps())({ eventId: EVENT, ...(trayOffset === undefined ? {} : { trayOffset }) })
const edit = (revision: number, op: BookEdit) =>
  makeEditBookDraft(deps())({ eventId: EVENT, revision, edit: op })
const recomposeWith = (revision: number, settings: BookDraftSettings, dryRun = false) =>
  makeRecomposeBookDraft(deps())({ eventId: EVENT, revision, dryRun, settings })

const seed = (id: string, at: number, extra: { createdAt?: Date } = {}) =>
  photos.seed(
    aPhoto({ id, eventId: 'event-1', status: 'published', createdAt: atPlus(at), ...extra }),
  )

/** The draft as stored. */
const stored = async (): Promise<BookDraft> => (await drafts.find(EVENT)) as BookDraft

beforeEach(() => {
  clients = new FakeClientRepository()
  events = new FakeEventRepository({ clients })
  events.seed(anEvent({ id: 'event-1' }))
  photos = new FakePhotoRepository()
  reactions = new FakeReactionRepository()
  drafts = new FakeAlbumBookDraftRepository()
  store = drafts
  bus = new RecordingEventBus()
  logger = new CapturingLogger()
  clock = new FakeClock(atPlus(60 * 60_000))
  policy = { enabled: true, maxPhotos: 300, maxMessages: 60, printEnabled: true }
  seed('ph1', 1_000)
  seed('ph2', 2_000)
  seed('ph3', 3_000)
})

describe('the gates of every draft use case', () => {
  it('refuses an unknown event, a function switched off, and a client whose plan has no books', async () => {
    const unknown = await makeGetBookDraft(deps())({ eventId: asEventId('nope') })
    expect(!unknown.ok && unknown.error.code).toBe('event.notFound')

    policy.enabled = false
    const off = await create()
    expect(!off.ok && off.error.code).toBe('book.unavailable')
    policy.enabled = true

    clients.seed(aClient({ id: 'client-1', ceilings: { booksAllowed: false } }))
    events.seed(
      anEvent({ id: 'event-2', slug: 'sans-livre', joinCode: 'EEEEEE', clientId: 'client-1' }),
    )
    const refused = await create(SETTINGS, asEventId('event-2'))
    expect(!refused.ok && refused.error.code).toBe('book.notAllowed')
  })

  it('asks every use case the same gates: a function switched off refuses all five', async () => {
    await create()
    policy.enabled = false
    const results = await Promise.all([
      get(),
      create(),
      edit(1, { op: 'setText', key: 'title', text: 'x' }),
      recomposeWith(1, SETTINGS),
      makeDeleteBookDraft(deps())({ eventId: EVENT }),
    ])
    for (const result of results) expect(!result.ok && result.error.code).toBe('book.unavailable')
  })

  it('refuses a suspended client, to read and to write', async () => {
    events.seed(
      anEvent({ id: 'event-s', slug: 'suspendu', joinCode: 'HHHHHH', clientSuspendedAt: AT }),
    )

    const written = await create(SETTINGS, asEventId('event-s'))
    const read = await makeGetBookDraft(deps())({ eventId: asEventId('event-s') })

    expect(!written.ok && written.error.code).toBe('client.suspended')
    expect(!read.ok && read.error.code).toBe('client.suspended')
  })

  it('answers book.notFound to a read or an edit while there is no draft', async () => {
    const read = await get()
    const edited = await edit(1, { op: 'setText', key: 'title', text: 'x' })
    const moved = await recomposeWith(1, SETTINGS)
    for (const result of [read, edited, moved]) {
      expect(!result.ok && result.error.code).toBe('book.notFound')
    }
  })
})

describe('createBookDraft', () => {
  it('composes the draft from what is published, at revision 1, and says so on the bus', async () => {
    const result = await create()

    expect(result.ok).toBe(true)
    const draft = await stored()
    expect(draft.revision).toBe(1)
    expect(draft.plan.pages.every((page) => page.id !== undefined)).toBe(true)
    expect(
      draft.plan.pages.flatMap((page) => page.slots.map((slot) => slot.photoId)).sort(),
    ).toEqual(['ph1', 'ph2', 'ph3'])
    expect(bus.published).toContainEqual({ type: 'book.draftChanged', eventId: EVENT, revision: 1 })
  })

  it('takes the language of the event wall when none is chosen, and no printer version the box does not offer', async () => {
    policy.printEnabled = false
    await create({ ...SETTINGS, printVersion: true })

    expect((await stored()).options).toMatchObject({ printVersion: false })
    expect((await stored()).options.language).toBeDefined()
    expect((await stored()).options.language).toBe(
      (await events.findById(EVENT))?.settings.wallLanguage,
    )
  })

  it('refuses a second draft, a title that is not one, an empty album and a book too large', async () => {
    const bad = await create({ ...SETTINGS, title: '   ' })
    expect(bad.ok).toBe(false)
    const badSub = await create({ ...SETTINGS, subtitle: 'x'.repeat(500) })
    expect(badSub.ok).toBe(false)

    policy.maxPhotos = 2
    const large = await create()
    expect(!large.ok && large.error.code).toBe('book.tooLarge')
    policy.maxPhotos = 300

    expect((await create()).ok).toBe(true)
    const again = await create()
    expect(!again.ok && again.error.code).toBe('book.draftExists')

    await drafts.delete(EVENT)
    events.seed(anEvent({ id: 'event-3', slug: 'vide', joinCode: 'FFFFFF' }))
    const empty = await create(SETTINGS, asEventId('event-3'))
    expect(!empty.ok && empty.error.code).toBe('book.empty')
  })

  it('says draftExists when another request created the draft in between', async () => {
    store = { ...drafts, find: async () => null, create: async () => false } as never

    const raced = await create()

    expect(!raced.ok && raced.error.code).toBe('book.draftExists')
    expect(bus.published).toEqual([])
  })

  it('leaves an "best of" selection alone however many photographs there are', async () => {
    policy.maxPhotos = 1

    const result = await create({ ...SETTINGS, selection: { kind: 'best', target: 60 } })

    expect(result.ok).toBe(true)
  })

  it('keeps no guest word: a caption stays on the photograph, the draft holds ids and numbers', async () => {
    photos.seed(
      aPhoto({
        id: 'ph4',
        eventId: 'event-1',
        status: 'published',
        createdAt: atPlus(4_000),
        caption: 'SECRET-LEGENDE',
      }),
    )

    await create()

    expect(JSON.stringify(await stored())).not.toContain('SECRET-LEGENDE')
  })
})

describe('getBookDraft', () => {
  it('reads the draft, its proof and the tray of the photographs the plan does not place, loved first', async () => {
    await create({ ...SETTINGS, selection: { kind: 'best', target: 60 } })
    const draft = await stored()
    // A draft that placed only ph1 (the others wait in the tray); ph3 is the most loved, then ph2 by arrival.
    const only: BookDraft = {
      ...draft,
      plan: {
        ...draft.plan,
        pages: draft.plan.pages.map((page) => ({
          ...page,
          slots: page.slots.filter((slot) => slot.photoId === 'ph1'),
        })),
      },
    }
    await drafts.save(EVENT, { ...only, revision: 2 }, 1, clock.now())
    reactions.seed(aReaction({ id: 'r1', photoId: 'ph3', guestId: 'guest-a' }))

    const result = await get()

    expect(result.ok && result.value.draft.revision).toBe(2)
    expect(result.ok && result.value.proof).toBeDefined()
    expect(result.ok && result.value.tray).toEqual({
      photoIds: ['ph3', 'ph2'],
      hearts: [1, 0],
      total: 2,
    })
  })

  it('measures no guest caption when the book prints none', async () => {
    await create({ ...SETTINGS, showCaptions: false })

    const result = await get()

    expect(result.ok).toBe(true)
  })

  it('lists the tray by hearts, then arrival, then id, sixty at a time from an offset', async () => {
    for (let n = 0; n < BOOK_TRAY_PAGE + 5; n += 1)
      seed(`t${String(n).padStart(3, '0')}`, 10_000 + n)
    // two photographs at the same instant: the id decides
    seed('same-b', 20_000)
    seed('same-a', 20_000)
    await create({ ...SETTINGS, selection: { kind: 'best', target: 60 } })
    const draft = await stored()
    await drafts.save(
      EVENT,
      {
        ...draft,
        revision: 2,
        plan: { ...draft.plan, pages: draft.plan.pages.map((p) => ({ ...p, slots: [] })) },
      },
      1,
      clock.now(),
    )

    const first = await get()
    const second = await get(BOOK_TRAY_PAGE)

    expect(first.ok && first.value.tray.photoIds).toHaveLength(BOOK_TRAY_PAGE)
    expect(first.ok && first.value.tray.total).toBe(3 + BOOK_TRAY_PAGE + 5 + 2)
    expect(second.ok && second.value.tray.photoIds.length).toBe(3 + 5 + 2)
    const ids = [
      ...(first.ok ? first.value.tray.photoIds : []),
      ...(second.ok ? second.value.tray.photoIds : []),
    ]
    expect(ids.indexOf(asPhotoId('same-a'))).toBeLessThan(ids.indexOf(asPhotoId('same-b')))
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('fails closed: a photograph that is no longer published is not in what is read, even before any repair', async () => {
    await create()
    photos.seed(aPhoto({ id: 'ph2', eventId: 'event-1', status: 'hidden' }))

    const result = await get()

    const shown = JSON.stringify(result.ok ? result.value : null)
    expect(shown).not.toContain('"ph2"')
    // Reading writes nothing: the stored draft still names it until a repair or an edit saves.
    expect((await stored()).revision).toBe(1)
  })
})

describe('editBookDraft', () => {
  it('applies the operation, takes the next revision, says so and answers the inverse', async () => {
    await create()

    const result = await edit(1, { op: 'setText', key: 'title', text: 'Pour Léa' })

    expect(result.ok && result.value.draft.revision).toBe(2)
    expect(result.ok && result.value.inverse).toEqual({ op: 'setText', key: 'title', text: null })
    expect((await stored()).edits.texts.title).toBe('Pour Léa')
    expect(bus.published).toContainEqual({ type: 'book.draftChanged', eventId: EVENT, revision: 2 })
  })

  it('refuses a revision that moved: book.draftConflict, and writes nothing', async () => {
    await create()
    await edit(1, { op: 'setText', key: 'title', text: 'A' })

    const stale = await edit(1, { op: 'setText', key: 'title', text: 'B' })

    expect(!stale.ok && stale.error.code).toBe('book.draftConflict')
    expect(!stale.ok && stale.error.kind).toBe('conflict')
    expect((await stored()).edits.texts.title).toBe('A')
  })

  it('refuses a save that lost the race to another organiser: book.draftConflict, nothing announced', async () => {
    await create()
    bus.published.length = 0
    store = { ...drafts, find: (id: never) => drafts.find(id), save: async () => false } as never

    const raced = await edit(1, { op: 'setText', key: 'title', text: 'A' })

    expect(!raced.ok && raced.error.code).toBe('book.draftConflict')
    expect(bus.published).toEqual([])
  })

  it('refuses an operation that breaks an invariant, or names an id outside the event: book.editInvalid', async () => {
    await create()

    events.seed(anEvent({ id: 'event-9', slug: 'autre', joinCode: 'GGGGGG' }))
    photos.seed(aPhoto({ id: 'other-photo', eventId: 'event-9', status: 'published' }))
    const outside = await edit(1, { op: 'removePhoto', photoId: asPhotoId('other-photo') })
    const tooLong = await edit(1, { op: 'setText', key: 'title', text: 'x'.repeat(5_000) })

    for (const result of [outside, tooLong]) {
      expect(!result.ok && result.error.code).toBe('book.editInvalid')
      expect(!result.ok && result.error.kind).toBe('invalid')
    }
    expect((await stored()).revision).toBe(1)
  })

  it('logs the operation, the revision, the time and the red points, and never a text', async () => {
    await create()

    await edit(1, { op: 'setText', key: 'title', text: 'MOT-DE-L-HOTE' })

    const line = logger.lines.find((l) => l.message === 'book draft edited')
    expect(line?.context).toMatchObject({ eventId: EVENT, op: 'setText', revision: 2 })
    expect(typeof line?.context?.['durationMs']).toBe('number')
    expect(JSON.stringify(logger.lines)).not.toContain('MOT-DE-L-HOTE')
  })

  it('undoes with the inverse, and an undo never puts a removed photograph back', async () => {
    await create()
    const removed = await edit(1, { op: 'removePhoto', photoId: asPhotoId('ph2') })
    expect(removed.ok).toBe(true)
    const inverse = removed.ok ? removed.value.inverse : null

    const undone = await edit(2, inverse as BookEdit)
    expect(undone.ok).toBe(true)
    expect((await stored()).edits.removedPhotos).toEqual([])

    // The photograph leaves the evening, then an old undo that would restore a page holding it is sent.
    const second = await edit(3, { op: 'removePhoto', photoId: asPhotoId('ph3') })
    photos.seed(aPhoto({ id: 'ph3', eventId: 'event-1', status: 'hidden' }))
    const revisionNow = (await stored()).revision
    const stale = await edit(revisionNow, (second.ok ? second.value.inverse : null) as BookEdit)
    const plan = JSON.stringify(
      (await stored()).plan.pages.flatMap((page) => page.slots.map((slot) => slot.photoId)),
    )
    expect(stale.ok ? JSON.stringify(stale.value.draft.plan) : plan).not.toContain('"ph3"')
    const read = await get()
    expect(JSON.stringify(read.ok ? read.value.draft.plan : null)).not.toContain('"ph3"')
  })
})

describe('recomposeBookDraft', () => {
  it('with dryRun says what would be lost and writes nothing', async () => {
    await create()

    const result = await recomposeWith(1, { ...SETTINGS, style: 'noir' }, true)

    expect(result.ok && result.value.report).toBeDefined()
    expect((await stored()).revision).toBe(1)
    expect((await stored()).options.style).toBe('classique')
    expect(bus.published.filter((e) => e.type === 'book.draftChanged')).toHaveLength(1)
  })

  it('writes the new settings at the next revision, announces it and logs without text', async () => {
    await create()

    const result = await recomposeWith(1, { ...SETTINGS, style: 'noir', title: 'Nouveau' })

    expect(result.ok && result.value.draft.revision).toBe(2)
    expect((await stored()).options).toMatchObject({ style: 'noir', title: 'Nouveau' })
    expect(bus.published).toContainEqual({ type: 'book.draftChanged', eventId: EVENT, revision: 2 })
    const line = logger.lines.find((l) => l.message === 'book draft recomposed')
    expect(line?.context).toMatchObject({ revision: 2 })
    expect(JSON.stringify(logger.lines)).not.toContain('Nouveau')
  })

  it('reads the guest book when either the old or the new settings include it', async () => {
    await create({ ...SETTINGS, includeGuestbook: true })

    const off = await recomposeWith(1, { ...SETTINGS, includeGuestbook: false })
    expect(off.ok).toBe(true)
    const on = await recomposeWith(2, { ...SETTINGS, includeGuestbook: true })
    expect(on.ok).toBe(true)
  })

  it('refuses a revision that moved, a title that is not one, and a save that lost the race', async () => {
    await create()

    const stale = await recomposeWith(9, SETTINGS)
    expect(!stale.ok && stale.error.code).toBe('book.draftConflict')

    const bad = await recomposeWith(1, { ...SETTINGS, title: '   ' })
    expect(bad.ok).toBe(false)

    store = { ...drafts, find: (id: never) => drafts.find(id), save: async () => false } as never
    const raced = await recomposeWith(1, { ...SETTINGS, style: 'noir' })
    expect(!raced.ok && raced.error.code).toBe('book.draftConflict')
  })
})

describe('deleteBookDraft', () => {
  it('removes the draft only, idempotently, and says revision 0', async () => {
    await create()

    const first = await makeDeleteBookDraft(deps())({ eventId: EVENT })
    const second = await makeDeleteBookDraft(deps())({ eventId: EVENT })

    expect(first.ok && second.ok).toBe(true)
    expect(await drafts.find(EVENT)).toBeNull()
    expect(bus.published.filter((e) => e.type === 'book.draftChanged')).toHaveLength(2)
    expect(bus.published.filter((e) => e.type === 'book.draftChanged').pop()).toEqual({
      type: 'book.draftChanged',
      eventId: EVENT,
      revision: 0,
    })
  })

  it('is refused on a closed gate, like every write', async () => {
    policy.enabled = false

    const result = await makeDeleteBookDraft(deps())({ eventId: EVENT })

    expect(!result.ok && result.error.code).toBe('book.unavailable')
  })
})

void AT
