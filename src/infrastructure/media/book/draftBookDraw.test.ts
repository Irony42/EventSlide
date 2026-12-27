import { describe, expect, it } from 'vitest'
import { FakeGuestInviteRepository } from '../../../application/testing/fakeGuestInviteRepository'
import type { BookRenderInput } from '../../../application/ports/bookRenderer'
import { makeBuildNextAlbumBook } from '../../../application/usecases/book/buildNextAlbumBook'
import { makeReadBookFacts } from '../../../application/usecases/book/readBookFacts'
import { makeRequestAlbumBook } from '../../../application/usecases/book/requestAlbumBook'
import { AT, anEvent, aPhoto, atPlus } from '../../../application/testing/builders'
import { CapturingLogger } from '../../../application/testing/capturingLogger'
import { FakeAlbumBookDraftRepository } from '../../../application/testing/fakeAlbumBookDraftRepository'
import { FakeAlbumBookRepository } from '../../../application/testing/fakeAlbumBookRepository'
import { FakeBookFileStore } from '../../../application/testing/fakeBookFileStore'
import { FakeBookRenderer } from '../../../application/testing/fakeBookRenderer'
import { FakeBookTextMeasurer } from '../../../application/testing/fakeBookTextMeasurer'
import { FakeClientRepository } from '../../../application/testing/fakeClientRepository'
import { FakeClipJobRepository } from '../../../application/testing/fakeClipJobRepository'
import { FakeClock } from '../../../application/testing/fakeClock'
import { FakeEventRepository } from '../../../application/testing/fakeEventRepository'
import { FakeGuestRepository } from '../../../application/testing/fakeGuestRepository'
import { FakeGuestbookRepository } from '../../../application/testing/fakeGuestbookRepository'
import { FakeMissionRepository } from '../../../application/testing/fakeMissionRepository'
import { FakePhotoRepository } from '../../../application/testing/fakePhotoRepository'
import { FakeReactionRepository } from '../../../application/testing/fakeReactionRepository'
import { InMemoryMediaStore } from '../../../application/testing/inMemoryMediaStore'
import { RecordingEventBus } from '../../../application/testing/recordingEventBus'
import { bookPhotoOf, createDraft } from '../../../domain/book/bookDraft'
import { applyBookEdit, type BookEdit } from '../../../domain/book/bookEditPlan'
import type { BookOptions } from '../../../domain/book/albumBook'
import { asEventId, asPhotoId } from '../../../domain/shared/ids'
import { BOOK_STYLES } from '../../../domain/book/bookOptionsV2'
import { drawAll, jpeg } from './testing/renderFixtures'

/**
 * Ring 3 of spec 47 UAT defect 1: a book validated from a draft, built by the real use case and drawn by the real page
 * code, prints what the host wrote. The renderer is a recorder that keeps the whole input; the drawing is `drawAll`.
 */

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

class KeepingRenderer extends FakeBookRenderer {
  readonly inputs: BookRenderInput[] = []
  override async *render(input: BookRenderInput) {
    this.inputs.push(input)
    yield* super.render(input)
  }
}

const buildDraftBook = async (style: BookOptions['style']): Promise<BookRenderInput> => {
  const clients = new FakeClientRepository()
  const events = new FakeEventRepository({ clients })
  events.seed(anEvent({ id: 'event-1' }))
  const photos = new FakePhotoRepository()
  const media = new InMemoryMediaStore()
  const books = new FakeAlbumBookRepository()
  const drafts = new FakeAlbumBookDraftRepository()
  const guestbook = new FakeGuestbookRepository()
  const reactions = new FakeReactionRepository()
  const renderer = new KeepingRenderer()
  const clock = new FakeClock(atPlus(60 * 60_000))
  const captions = ['Guest one', 'Guest two', 'Guest three']
  for (const [n, caption] of captions.entries()) {
    const photo = aPhoto({
      id: `p${n + 1}`,
      status: 'published',
      eventId: 'event-1',
      createdAt: atPlus((n + 1) * 1_000),
      caption,
    })
    photos.seed(photo)
    await media.put(photo.eventId, photo.hashFor('display'), 'display', new TextEncoder().encode('jpeg'))
  }
  const readFacts = makeReadBookFacts({ invites: new FakeGuestInviteRepository(), guests: new FakeGuestRepository(), photos, reactions, guestbook })
  const { facts } = await readFacts(EVENT, clock.now(), 60)
  const rows = [...facts.photos].map(([id, fact]) => bookPhotoOf(id, fact))
  const options = { ...OPTIONS, style }
  let draft = createDraft(
    {
      photos: rows,
      messages: [],
      counts: { photos: rows.length, photographers: 0, hearts: 0, messages: 0, voices: 0, videos: 0 },
    },
    options,
    clock.now(),
  )
  const apply = (edit: BookEdit): void => {
    const result = applyBookEdit(draft, edit, facts)
    if (!result.ok) throw new Error(`refused ${edit.op}`)
    draft = result.value.draft
  }
  apply({ op: 'setDedication', value: { text: 'Pour Léa, avec tout notre amour', signature: 'Pierre' } })
  apply({ op: 'addTextPage', chapter: null })
  apply({
    op: 'setTextPage',
    id: draft.edits.textPages[0]!.id,
    title: 'Le menu',
    text: 'Entrée, plat et dessert',
  })
  apply({ op: 'setText', key: 'endNote', text: 'À la prochaine fête' })
  apply({ op: 'setCaption', photoId: asPhotoId('p2'), caption: { mode: 'hidden' } })
  apply({ op: 'setCaption', photoId: asPhotoId('p3'), caption: { mode: 'own', text: 'La mienne' } })
  await drafts.create(EVENT, draft, clock.now())

  const requested = await makeRequestAlbumBook({
    events,
    clients,
    photos,
    books,
    drafts,
    readFacts,
    measurer: new FakeBookTextMeasurer(),
    bus: new RecordingEventBus(),
    clock,
    policy: { enabled: true, maxPerEventPerDay: 3, printEnabled: true, maxMessages: 60 },
  })({ eventId: EVENT, fromDraft: { revision: 1 }, acknowledged: true })
  expect(requested.ok).toBe(true)
  await makeBuildNextAlbumBook({
    events,
    clients,
    guests: new FakeGuestRepository(),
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
  void AT
  const input = renderer.inputs[0]!
  // The use case reads the bytes of the album; the drawing here needs real JPEGs.
  const real = await jpeg(400, 300)
  return { ...input, photo: async () => real }
}

const CAPTIONED: readonly string[] = ['classique', 'magazine', 'souvenir', 'noir']

describe.each(BOOK_STYLES)('%s: a book validated from a draft, drawn', { timeout: 60_000 }, (style) => {
  it("draws the host's dedication, text page, end note and own caption, and not the caption the host hid", async () => {
    const input = await buildDraftBook(style)
    const lower = (list: string[]): string[] => list.map((text) => text.toLowerCase())
    const drawn = (await drawAll(input, { strict: false })).flatMap((page) => page.trace.map((t) => t.text))

    expect(drawn).toContain('Pour Léa, avec tout notre amour')
    expect(drawn).toContain('Pierre')
    expect(drawn).toContain('Le menu')
    expect(drawn).toContain('Entrée, plat et dessert')
    expect(drawn).toContain('À la prochaine fête')
    // Riso, Collection, Planche and Gazette print no caption under a photograph of an ordinary page.
    if (CAPTIONED.includes(style)) {
      expect(lower(drawn).some((text) => text.includes('la mienne'))).toBe(true)
      expect(lower(drawn).some((text) => text.includes('guest one'))).toBe(true)
    }
    // The guest's words under the host's own caption, and the caption the host hid, are not printed.
    expect(lower(drawn).some((text) => text.includes('guest three'))).toBe(false)
    expect(lower(drawn).some((text) => text.includes('guest two'))).toBe(false)
  })
})
