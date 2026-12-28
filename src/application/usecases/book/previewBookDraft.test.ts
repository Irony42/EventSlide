import { describe, expect, it } from 'vitest'
import { asEventId, asPhotoId } from '../../../domain/shared/ids'
import { aGuest, aGuestbookEntry, anEvent, aPhoto, atPlus } from '../../testing/builders'
import { CapturingLogger } from '../../testing/capturingLogger'
import { FakeAlbumBookDraftRepository } from '../../testing/fakeAlbumBookDraftRepository'
import { FakeBookTextMeasurer } from '../../testing/fakeBookTextMeasurer'
import { FakeClientRepository } from '../../testing/fakeClientRepository'
import { FakeClock } from '../../testing/fakeClock'
import { FakeEventRepository } from '../../testing/fakeEventRepository'
import { FakeGuestRepository } from '../../testing/fakeGuestRepository'
import { FakeGuestbookRepository } from '../../testing/fakeGuestbookRepository'
import { FakeMissionRepository } from '../../testing/fakeMissionRepository'
import { FakePhotoRepository } from '../../testing/fakePhotoRepository'
import { FakeReactionRepository } from '../../testing/fakeReactionRepository'
import { RecordingEventBus } from '../../testing/recordingEventBus'
import { makeCreateBookDraft } from './createBookDraft'
import { makeEditBookDraft } from './editBookDraft'
import { makePreviewBookDraft } from './previewBookDraft'
import { makeReadBookFacts } from './readBookFacts'
import { FakeGuestInviteRepository } from '../../testing/fakeGuestInviteRepository'

const EVENT = asEventId('event-1')

const world = () => {
  const clients = new FakeClientRepository()
  const events = new FakeEventRepository({ clients })
  events.seed(anEvent({ id: 'event-1' }))
  const photos = new FakePhotoRepository()
  const guests = new FakeGuestRepository()
  const guestbook = new FakeGuestbookRepository()
  guests.seed(aGuest({ id: 'guest-1', eventId: 'event-1', displayName: 'Zoë' }))
  for (const n of [1, 2, 3]) {
    photos.seed(
      aPhoto({
        id: `p${n}`,
        eventId: 'event-1',
        status: 'published',
        createdAt: atPlus(n * 1000),
        author: { kind: 'guest', id: 'guest-1' },
      }),
    )
  }
  guestbook.seed(
    aGuestbookEntry({
      id: 'm1',
      eventId: 'event-1',
      guestId: 'guest-1',
      text: 'Bravo',
      createdAt: atPlus(5),
      moderation: 'auto',
    }),
  )
  const deps = {
    guestbook,
    events,
    clients,
    photos,
    drafts: new FakeAlbumBookDraftRepository(),
    readFacts: makeReadBookFacts({
      invites: new FakeGuestInviteRepository(),
      guests: new FakeGuestRepository(),
      photos,
      reactions: new FakeReactionRepository(),
      guestbook,
    }),
    measurer: new FakeBookTextMeasurer(),
    bus: new RecordingEventBus(),
    clock: new FakeClock(atPlus(60 * 60_000)),
    logger: new CapturingLogger(),
    policy: { enabled: true, maxPhotos: 300, maxMessages: 60, printEnabled: true },
    guests,
    missions: new FakeMissionRepository(photos),
    invites: new FakeGuestInviteRepository(),
  }
  return deps
}

describe('previewBookDraft', () => {
  it('refuses an event with no draft', async () => {
    const result = await makePreviewBookDraft(world())({ eventId: EVENT })

    expect(!result.ok && result.error.code).toBe('book.notFound')
  })

  it('draws the guest book and the names of the people it credits', async () => {
    const deps = world()
    await makeCreateBookDraft(deps)({
      eventId: EVENT,
      title: 'Livre',
      subtitle: '',
      style: 'classique',
      selection: { kind: 'all' },
      showAuthors: true,
      showCaptions: true,
      includeGuestbook: true,
      printVersion: false,
      timeZone: 'Europe/Paris',
    })

    const result = await makePreviewBookDraft(deps)({ eventId: EVENT })

    expect(result.ok).toBe(true)
    const preview = result.ok ? result.value : null
    expect(preview?.pages.find((p) => p.template === 'messages')).toMatchObject({
      messages: [{ text: 'Bravo', author: 'Zoë' }],
    })
    expect(preview?.thanks.names).toEqual(['Zoë'])
  })
})

describe('previewBookDraft: a book with no photograph left', () => {
  const drafted = async () => {
    const deps = world()
    const created = await makeCreateBookDraft(deps)({
      eventId: EVENT,
      title: 'Livre',
      subtitle: '',
      style: 'classique',
      selection: { kind: 'all' },
      showAuthors: true,
      showCaptions: true,
      includeGuestbook: true,
      printVersion: false,
      timeZone: 'Europe/Paris',
    })
    expect(created.ok).toBe(true)
    return deps
  }

  it('says the book is empty once the host has taken every photograph out, not before', async () => {
    const deps = await drafted()
    const edit = makeEditBookDraft(deps)
    const preview = async () => {
      const result = await makePreviewBookDraft(deps)({ eventId: EVENT })
      return result.ok ? 'drawn' : [result.error.kind, result.error.code]
    }
    const seen: unknown[] = []
    for (const id of ['p1', 'p2', 'p3']) {
      const { revision } = (await deps.drafts.find(EVENT))!
      const edited = await edit({
        eventId: EVENT,
        revision,
        edit: { op: 'removePhoto', photoId: asPhotoId(id) },
      })
      expect(edited.ok).toBe(true)
      seen.push(await preview())
    }

    expect(seen).toEqual(['drawn', 'drawn', ['conflict', 'book.empty']])
  })
})

describe('previewBookDraft, the event', () => {
  it('refuses an event that does not exist, as it refuses one with no draft to read', async () => {
    const result = await makePreviewBookDraft(world())({ eventId: asEventId('nobody') })

    expect(result.ok).toBe(false)
  })
})

describe('previewBookDraft: the automatic points (spec 53, P2)', () => {
  it('reads each photograph’s point with the draft', async () => {
    const deps = world()
    const created = await makeCreateBookDraft(deps)({
      eventId: EVENT,
      title: 'Livre',
      subtitle: '',
      style: 'magazine',
      selection: { kind: 'all' },
      showAuthors: true,
      showCaptions: true,
      includeGuestbook: false,
      printVersion: false,
      timeZone: 'Europe/Paris',
    })
    expect(created.ok).toBe(true)
    for (const n of [1, 2, 3]) {
      await deps.photos.setAutoFocal(EVENT, asPhotoId(`p${n}`), { x: 0.1, y: 0.1 })
    }

    const result = await makePreviewBookDraft(deps)({ eventId: EVENT })

    expect(result.ok && result.value.cover.autoFocal).toEqual({ x: 0.3, y: 0.3 })
  })
})

describe('previewBookDraft: the numbers of the moment (a draft made earlier)', () => {
  const draftThenTheEveningMoves = async () => {
    const deps = world()
    const words = (id: string, moderation: 'auto' | 'manual') =>
      aGuestbookEntry({
        id,
        eventId: 'event-1',
        guestId: 'guest-1',
        text: 'Vive vous',
        createdAt: atPlus(6),
        moderation,
      })
    deps.guestbook.seed(words('m2', 'auto'))
    await makeCreateBookDraft(deps)({
      eventId: EVENT,
      title: 'Livre',
      subtitle: '',
      style: 'gazette',
      selection: { kind: 'all' },
      showAuthors: true,
      showCaptions: true,
      includeGuestbook: true,
      printVersion: false,
      timeZone: 'Europe/Paris',
    })
    // Waiting for moderation again: no longer written for the book.
    deps.guestbook.seed(words('m2', 'manual'))
    deps.photos.seed(aPhoto({ id: 'p3', eventId: 'event-1', status: 'hidden' }))
    deps.photos.seed(aPhoto({ id: 'p2', eventId: 'event-1', status: 'hidden' }))
    const result = await makePreviewBookDraft(deps)({ eventId: EVENT })
    if (!result.ok) throw new Error(result.error.code)
    return result.value
  }

  it('counts the photographs published now in the figures and in the gazette', async () => {
    const preview = await draftThenTheEveningMoves()

    expect(preview.stats.photos).toBe(1)
    expect(preview.gazette?.photos).toMatch(/^1 /)
  })

  it('announces no further message in the export once the second one is withdrawn', async () => {
    const preview = await draftThenTheEveningMoves()

    expect(preview.closingNotes).toEqual([])
  })
})
