import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_RSVP_FORM } from '../../../domain/guestRsvps/rsvpForm'
import { DEFAULT_RSVP_SETTINGS } from '../../../domain/guestRsvps/rsvpSettings'
import { asEventId } from '../../../domain/shared/ids'
import { AT, aGuestInvite, anEvent, aPhoto, atPlus } from '../../testing/builders'
import { CapturingLogger } from '../../testing/capturingLogger'
import { FakeAlbumBookDraftRepository } from '../../testing/fakeAlbumBookDraftRepository'
import { FakeBookTextMeasurer } from '../../testing/fakeBookTextMeasurer'
import { FakeClientRepository } from '../../testing/fakeClientRepository'
import { FakeClock } from '../../testing/fakeClock'
import { FakeEventRepository } from '../../testing/fakeEventRepository'
import { FakeGuestInviteRepository } from '../../testing/fakeGuestInviteRepository'
import { FakeGuestRepository } from '../../testing/fakeGuestRepository'
import { FakeGuestbookRepository } from '../../testing/fakeGuestbookRepository'
import { FakeMissionRepository } from '../../testing/fakeMissionRepository'
import { FakePhotoRepository } from '../../testing/fakePhotoRepository'
import { FakeReactionRepository } from '../../testing/fakeReactionRepository'
import { RecordingEventBus } from '../../testing/recordingEventBus'
import type { BookDraftSettings } from './bookDraftOptions'
import { makeCreateBookDraft } from './createBookDraft'
import { makeEditBookDraft } from './editBookDraft'
import { makeGetBookDraft } from './getBookDraft'
import { makePreviewAlbumBook } from './previewAlbumBook'
import { makePreviewBookDraft } from './previewBookDraft'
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
/** A change that composes the plan again (the style alone would keep it). */
const RECOMPOSED: BookDraftSettings = { ...SETTINGS, includeGuestbook: true }
const MOMENT = { id: 'aaaaaaaa', label: 'Le dîner', day: 1, time: '01:45' }

const makeWorld = () => {
  const clients = new FakeClientRepository()
  const events = new FakeEventRepository({ clients })
  events.seed(anEvent({ id: 'event-1' }))
  const photos = new FakePhotoRepository()
  // Two chapters: 14 photographs at 23:00 in Paris, 14 more three hours later (the moment is at 01:45).
  for (let i = 0; i < 28; i += 1) {
    photos.seed(
      aPhoto({
        id: `p-${String(i).padStart(2, '0')}`,
        eventId: 'event-1',
        status: 'published',
        createdAt: atPlus((i < 14 ? i : 180 + i) * 60_000),
      }),
    )
  }
  const reactions = new FakeReactionRepository()
  const guestbook = new FakeGuestbookRepository()
  const guests = new FakeGuestRepository()
  const missions = new FakeMissionRepository(photos)
  const invites = new FakeGuestInviteRepository()
  const drafts = new FakeAlbumBookDraftRepository()
  const clock = new FakeClock(atPlus(24 * 3_600_000))
  const measurer = new FakeBookTextMeasurer()
  const policy = { enabled: true, maxPhotos: 300, maxMessages: 60, printEnabled: true }
  const deps = {
    events,
    clients,
    drafts,
    invites,
    guests,
    missions,
    readFacts: makeReadBookFacts({
      invites,
      guests: new FakeGuestRepository(),
      photos,
      reactions,
      guestbook,
    }),
    measurer,
    bus: new RecordingEventBus(),
    clock,
    logger: new CapturingLogger(),
    policy,
  }
  const automatic = makePreviewAlbumBook({ ...deps, photos, reactions, guestbook })
  return { deps, events, invites, automatic }
}

let world: ReturnType<typeof makeWorld>

const invite = async (): Promise<void> => {
  world.invites.seed(aGuestInvite({ startsAt: AT.toISOString(), timeZone: 'Europe/Paris' }))
  await world.invites.saveRsvpSettings(EVENT, {
    ...DEFAULT_RSVP_SETTINGS,
    form: { ...DEFAULT_RSVP_FORM, moments: [MOMENT] },
  })
}

const create = async (): Promise<void> => {
  const result = await makeCreateBookDraft(world.deps)({ eventId: EVENT, ...SETTINGS })
  if (!result.ok) throw new Error(`refused: ${result.error.code}`)
}
const recomposeWith = async (revision: number, settings: BookDraftSettings): Promise<void> => {
  const result = await makeRecomposeBookDraft(world.deps)({
    eventId: EVENT,
    revision,
    dryRun: false,
    settings,
  })
  if (!result.ok) throw new Error(`refused: ${result.error.code}`)
}
const draftTitles = async (): Promise<string[]> => {
  const result = await makePreviewBookDraft(world.deps)({ eventId: EVENT })
  if (!result.ok) throw new Error(`refused: ${result.error.code}`)
  return result.value.chapters.map((chapter) => chapter.title)
}
const automaticTitles = async (settings: BookDraftSettings): Promise<string[]> => {
  const result = await world.automatic({ eventId: EVENT, language: 'fr', ...settings })
  if (!result.ok) throw new Error(`refused: ${result.error.code}`)
  return result.value.chapters.map((chapter) => chapter.title)
}

beforeEach(() => {
  world = makeWorld()
})

describe('the draft names its chapters from the programme, like the automatic book', () => {
  it('gives a new draft the titles of the automatic book', async () => {
    await invite()

    await create()

    const automatic = await automaticTitles(SETTINGS)
    expect(automatic[1]).toBe('Le dîner')
    expect(await draftTitles()).toEqual(automatic)
  })

  it('gives a recomposed draft the titles of the automatic book', async () => {
    await create()
    await invite()

    await recomposeWith(1, RECOMPOSED)

    const automatic = await automaticTitles(RECOMPOSED)
    expect(automatic[1]).toBe('Le dîner')
    expect(await draftTitles()).toEqual(automatic)
  })

  it('leaves the titles of a draft made earlier as they are', async () => {
    await create()
    const before = await draftTitles()

    await invite()

    expect(await draftTitles()).toEqual(before)
  })

  it('keeps the title the host wrote over the programme when the draft is composed again', async () => {
    await invite()
    await create()
    const edited = await makeEditBookDraft(world.deps)({
      eventId: EVENT,
      revision: 1,
      edit: { op: 'setChapterText', chapter: 1, field: 'title', text: 'Le repas' },
    })
    expect(edited.ok).toBe(true)

    await recomposeWith(2, RECOMPOSED)

    expect((await draftTitles())[1]).toBe('Le repas')
  })
})

describe('a draft of an evening in another zone (spec 54)', () => {
  const inAuckland = () =>
    world.events.seed(anEvent({ id: 'event-1', startsAt: AT, timeZone: 'Pacific/Auckland' }))
  const storedZone = async () => (await world.deps.drafts.find(EVENT))?.options.timeZone

  it('keeps the zone of the venue when it is made, and when its plan is composed again', async () => {
    inAuckland()

    await create()
    expect(await storedZone()).toBe('Pacific/Auckland')

    await recomposeWith(1, RECOMPOSED)
    expect(await storedZone()).toBe('Pacific/Auckland')
  })

  it('draws a draft made before the evening had its date on the clock of the venue', async () => {
    await create()
    const before = await makePreviewBookDraft(world.deps)({ eventId: EVENT })
    inAuckland()

    const after = await makePreviewBookDraft(world.deps)({ eventId: EVENT })

    const hours = (result: typeof after) =>
      result.ok ? result.value.chapters.map((chapter) => chapter.hour) : []
    expect(hours(after)).not.toEqual(hours(before))
    expect(hours(after)[0]).toBe(
      new Intl.DateTimeFormat('en-GB', { hour: '2-digit', timeZone: 'Pacific/Auckland' }).format(
        AT,
      ),
    )
  })
})

describe('the draft’s proof reads the programme as it stands', () => {
  it('names a moment whose words the book cannot print, on the chapter it titles', async () => {
    world.invites.seed(aGuestInvite({ startsAt: AT.toISOString(), timeZone: 'Europe/Paris' }))
    await world.invites.saveRsvpSettings(EVENT, {
      ...DEFAULT_RSVP_SETTINGS,
      form: { ...DEFAULT_RSVP_FORM, moments: [{ ...MOMENT, label: 'Dîner \u665a\u5bb4' }] },
    })
    await create()

    const result = await makeGetBookDraft(world.deps)({ eventId: EVENT })
    if (!result.ok) throw new Error(`refused: ${result.error.code}`)
    expect(result.value.proof.check).toContainEqual(
      expect.objectContaining({ kind: 'hostLettersDropped', textKey: 'programme:1:label' }),
    )
  })
})
