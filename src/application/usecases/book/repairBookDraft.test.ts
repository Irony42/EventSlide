import { FakeGuestInviteRepository } from '../../testing/fakeGuestInviteRepository'
import { beforeEach, describe, expect, it } from 'vitest'
import { FakeGuestRepository } from '../../testing/fakeGuestRepository'
import { createDraft, type BookDraft } from '../../../domain/book/bookDraft'
import type { BookOptionsV2 } from '../../../domain/book/bookOptionsV2'
import { asEventId, asPhotoId } from '../../../domain/shared/ids'
import { aPhoto, atPlus } from '../../testing/builders'
import { CapturingLogger } from '../../testing/capturingLogger'
import { FakeAlbumBookDraftRepository } from '../../testing/fakeAlbumBookDraftRepository'
import { FakeClock } from '../../testing/fakeClock'
import { FakeGuestbookRepository } from '../../testing/fakeGuestbookRepository'
import { FakePhotoRepository } from '../../testing/fakePhotoRepository'
import { FakeReactionRepository } from '../../testing/fakeReactionRepository'
import { RecordingEventBus } from '../../testing/recordingEventBus'
import type { AlbumBookDraftRepository } from '../../ports/albumBookDraftRepository'
import { makeReadBookFacts } from './readBookFacts'
import { BOOK_REPAIR_ATTEMPTS, makeBookDraftRepairer } from './repairBookDraft'

const EVENT = asEventId('event-1')
const OPTIONS: BookOptionsV2 = {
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

let photos: FakePhotoRepository
let drafts: FakeAlbumBookDraftRepository
let bus: RecordingEventBus
let logger: CapturingLogger
let clock: FakeClock

const placed = (draft: BookDraft | null): string[] =>
  (draft?.plan.pages ?? []).flatMap((page) => page.slots.map((slot) => slot.photoId as string))

const repairer = (store: AlbumBookDraftRepository = drafts) =>
  makeBookDraftRepairer({
    drafts: store,
    readFacts: makeReadBookFacts({
      invites: new FakeGuestInviteRepository(),
      guests: new FakeGuestRepository(),
      photos,
      reactions: new FakeReactionRepository(),
      guestbook: new FakeGuestbookRepository(),
    }),
    bus,
    clock,
    logger,
    maxMessages: 60,
  })

/** A draft of the three photographs, saved at revision 1. */
const seedDraft = async (): Promise<BookDraft> => {
  const { input } = await makeReadBookFacts({
    invites: new FakeGuestInviteRepository(),
    guests: new FakeGuestRepository(),
    photos,
    reactions: new FakeReactionRepository(),
    guestbook: new FakeGuestbookRepository(),
  })(EVENT, clock.now(), 60)
  const draft = createDraft(input, OPTIONS, clock.now())
  await drafts.create(EVENT, draft, clock.now())
  return draft
}

beforeEach(async () => {
  photos = new FakePhotoRepository()
  drafts = new FakeAlbumBookDraftRepository()
  bus = new RecordingEventBus()
  logger = new CapturingLogger()
  clock = new FakeClock(atPlus(60 * 60_000))
  for (const [n, id] of ['ph1', 'ph2', 'ph3'].entries()) {
    photos.seed(
      aPhoto({ id, eventId: 'event-1', status: 'published', createdAt: atPlus(1_000 * (n + 1)) }),
    )
  }
})

describe('the real draft repairer', () => {
  it('does nothing for an event with no draft', async () => {
    await repairer().repair(EVENT)

    expect(bus.published).toEqual([])
  })

  it('does not read the album at all for an event with no draft', async () => {
    let reads = 0
    const counting = makeBookDraftRepairer({
      drafts,
      readFacts: async () => {
        reads += 1
        throw new Error('must not be read')
      },
      bus,
      clock,
      logger,
      maxMessages: 60,
    })

    await counting.repair(EVENT, { photoIds: [asPhotoId('ph1')] })

    expect(reads).toBe(0)
    expect(logger.lines).toEqual([])
  })

  it('stops quietly when the draft is deleted while the repair starts', async () => {
    const gone: AlbumBookDraftRepository = {
      find: async () => null,
      summary: async () => ({ revision: 1, updatedAt: clock.now() }),
      create: async () => false,
      save: async () => false,
      delete: async () => undefined,
    }

    await repairer(gone).repair(EVENT, { photoIds: [asPhotoId('ph1')] })

    expect(bus.published).toEqual([])
    expect(logger.lines).toEqual([])
  })

  it('writes nothing and says nothing when the draft is already clean', async () => {
    await seedDraft()

    await repairer().repair(EVENT)

    expect((await drafts.find(EVENT))?.revision).toBe(1)
    expect(bus.published).toEqual([])
  })

  it('takes a photograph that left the evening out of the draft, saves it with the next revision and announces it', async () => {
    await seedDraft()
    photos.seed(aPhoto({ id: 'ph2', eventId: 'event-1', status: 'hidden' }))

    await repairer().repair(EVENT)

    const draft = await drafts.find(EVENT)
    expect(draft?.revision).toBe(2)
    expect(placed(draft)).not.toContain('ph2')
    expect(placed(draft).sort()).toEqual(['ph1', 'ph3'])
    expect(bus.published).toContainEqual({ type: 'book.draftChanged', eventId: EVENT, revision: 2 })
  })

  it('takes the ids it is told of although the photograph is still published (the removal path calls before it writes)', async () => {
    await seedDraft()

    await repairer().repair(EVENT, { photoIds: [asPhotoId('ph3')] })

    expect(placed(await drafts.find(EVENT))).not.toContain('ph3')
  })

  it('starts again when the revision moved under it, and keeps what the host wrote meanwhile', async () => {
    const original = await seedDraft()
    photos.seed(aPhoto({ id: 'ph2', eventId: 'event-1', status: 'hidden' }))
    let moved = false
    const racing: AlbumBookDraftRepository = {
      find: (id) => drafts.find(id),
      summary: (id) => drafts.summary(id),
      create: (id, draft, now) => drafts.create(id, draft, now),
      delete: (id) => drafts.delete(id),
      save: async (id, draft, expected, now) => {
        if (!moved) {
          moved = true
          // The host saved first, with a text of their own.
          await drafts.save(
            id,
            { ...original, revision: 2, edits: { ...original.edits, texts: { title: 'Mine' } } },
            1,
            now,
          )
        }
        return drafts.save(id, draft, expected, now)
      },
    }

    await repairer(racing).repair(EVENT)

    const draft = await drafts.find(EVENT)
    expect(draft?.revision).toBe(3)
    expect(draft?.edits.texts.title).toBe('Mine')
    expect(placed(draft)).not.toContain('ph2')
  })

  it(`gives up after ${BOOK_REPAIR_ATTEMPTS} attempts, never throws, and logs without any text`, async () => {
    await seedDraft()
    photos.seed(aPhoto({ id: 'ph2', eventId: 'event-1', status: 'hidden' }))
    let saves = 0
    const never: AlbumBookDraftRepository = {
      find: (id) => drafts.find(id),
      summary: (id) => drafts.summary(id),
      create: (id, draft, now) => drafts.create(id, draft, now),
      delete: (id) => drafts.delete(id),
      save: async () => {
        saves += 1
        return false
      },
    }

    await expect(repairer(never).repair(EVENT)).resolves.toBeUndefined()

    expect(saves).toBe(5)
    expect(logger.lines.filter((l) => l.level === 'warn')).toHaveLength(1)
    expect(bus.published).toEqual([])
  })

  it('swallows a failing read or write, logging the class of the error only', async () => {
    await seedDraft()
    const broken: AlbumBookDraftRepository = {
      summary: async () => ({ revision: 1, updatedAt: clock.now() }),
      find: async () => {
        throw new TypeError('boom with a guest word: Léa a dit bravo')
      },
    } as never

    await expect(repairer(broken).repair(EVENT)).resolves.toBeUndefined()

    const line = logger.lines.find((l) => l.level === 'warn')
    expect(line?.context).toMatchObject({ cause: 'TypeError' })
    expect(JSON.stringify(logger.lines)).not.toContain('Léa')

    const odd: AlbumBookDraftRepository = {
      summary: async () => ({ revision: 1, updatedAt: clock.now() }),
      find: async () => {
        throw 'not an error object'
      },
    } as never
    await repairer(odd).repair(EVENT)
    expect(logger.lines.at(-1)?.context).toMatchObject({ cause: 'unknown' })
  })
})
