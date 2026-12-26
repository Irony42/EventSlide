import { beforeEach, describe, expect, it } from 'vitest'
import { composeBook } from '../../../domain/book/bookPlan'
import { DEFAULT_RSVP_FORM } from '../../../domain/guestRsvps/rsvpForm'
import { DEFAULT_RSVP_SETTINGS } from '../../../domain/guestRsvps/rsvpSettings'
import { asEventId } from '../../../domain/shared/ids'
import {
  AT,
  aClient,
  aGuest,
  aGuestbookEntry,
  aMission,
  aReaction,
  aVoiceEntry,
  anEvent,
  aPhoto,
  atPlus,
  aGuestInvite,
  type PhotoInput,
} from '../../testing/builders'
import { FakeGuestInviteRepository } from '../../testing/fakeGuestInviteRepository'
import { FakeClientRepository } from '../../testing/fakeClientRepository'
import { FakeClock } from '../../testing/fakeClock'
import { FakeEventRepository } from '../../testing/fakeEventRepository'
import { keepPunctuationWithWord } from '../../../domain/book/bookPunctuation'
import { FakeBookTextMeasurer } from '../../testing/fakeBookTextMeasurer'
import { FakeGuestRepository } from '../../testing/fakeGuestRepository'
import { FakeGuestbookRepository } from '../../testing/fakeGuestbookRepository'
import { FakeMissionRepository } from '../../testing/fakeMissionRepository'
import { DEFAULT_EVENT_THEME } from '../../../domain/events/eventTheme'
import { FakePhotoRepository } from '../../testing/fakePhotoRepository'
import { FakeReactionRepository } from '../../testing/fakeReactionRepository'
import {
  makePreviewAlbumBook,
  type PreviewAlbumBook,
  type PreviewAlbumBookInput,
} from './previewAlbumBook'

const EVENT = asEventId('event-1')
const OTHER = asEventId('event-2')

const INPUT: PreviewAlbumBookInput = {
  eventId: EVENT,
  title: 'Mariage de Léa',
  subtitle: '14 juin 2026',
  language: 'fr',
  style: 'classique',
  selection: { kind: 'all' },
  showAuthors: true,
  showCaptions: true,
  includeGuestbook: false,
  timeZone: 'Europe/Paris',
}

interface World {
  events: FakeEventRepository
  clients: FakeClientRepository
  guests: FakeGuestRepository
  photos: FakePhotoRepository
  reactions: FakeReactionRepository
  guestbook: FakeGuestbookRepository
  missions: FakeMissionRepository
  invites: FakeGuestInviteRepository
  preview: PreviewAlbumBook
}

let world: World

const makeWorld = (maxPhotos = 300): World => {
  const photos = new FakePhotoRepository()
  const clients = new FakeClientRepository()
  const state = {
    clients,
    events: new FakeEventRepository({ clients }),
    guests: new FakeGuestRepository(),
    photos,
    reactions: new FakeReactionRepository(),
    guestbook: new FakeGuestbookRepository(),
    missions: new FakeMissionRepository(photos),
    invites: new FakeGuestInviteRepository(),
  }
  return {
    ...state,
    preview: makePreviewAlbumBook({
      ...state,
      clock: new FakeClock(atPlus(24 * 3_600_000)),
      measurer: new FakeBookTextMeasurer(),
      policy: { enabled: true, maxPhotos, maxMessages: 60 },
    }),
  }
}

const seed = (input: PhotoInput & { id: string }): void => {
  world.photos.seed(aPhoto({ eventId: 'event-1', status: 'published', ...input }))
}

const seedMany = (count: number): void => {
  for (let i = 0; i < count; i += 1) {
    seed({ id: `p-${String(i).padStart(3, '0')}`, createdAt: atPlus(i * 1000) })
  }
}

const preview = async (over: Partial<PreviewAlbumBookInput> = {}) => {
  const result = await world.preview({ ...INPUT, ...over })
  if (!result.ok) throw new Error(`refused: ${result.error.code}`)
  return result.value
}

beforeEach(() => {
  world = makeWorld()
  world.events.seed(anEvent({ id: 'event-1' }))
})

describe('previewAlbumBook', () => {
  /** Spec 54: one date per evening, read in the venue's zone, whoever makes the book and wherever they are. */
  describe('an evening in its own zone, with a day and no hour', () => {
    // 20 June in Auckland: its noon is midnight UTC, still 19 June for a host in Los Angeles.
    const NOON_IN_AUCKLAND = new Date('2026-06-20T00:00:00Z')
    const HOST = 'America/Los_Angeles'

    const seedEvening = () => {
      world.events.seed(
        anEvent({ id: 'event-1', startsAt: NOON_IN_AUCKLAND, timeZone: 'Pacific/Auckland' }),
      )
      // Two chapters of twenty-five photographs: at 20:00 and at 23:00 in Auckland.
      for (let i = 0; i < 50; i += 1) {
        const from = Date.parse(i < 25 ? '2026-06-20T08:00:00Z' : '2026-06-20T11:00:00Z')
        seed({
          id: `p-${String(i).padStart(3, '0')}`,
          createdAt: new Date(from + (i % 25) * 1000),
        })
      }
    }

    it('dates the cover with the day of the evening there', async () => {
      seedEvening()

      const book = await preview({ subtitle: '', timeZone: HOST })

      expect(book.cover.subtitle).toBe('20 juin 2026')
    })

    it('reads the chapters and the day timeline on the clock of the venue', async () => {
      seedEvening()

      const book = await preview({ timeZone: HOST })

      expect(book.chapters.map((chapter) => chapter.hour)).toEqual(['20', '23'])
      const timeline = book.pages.flatMap((page) => page.day?.texts.map((t) => t.text) ?? [])
      expect(timeline.join(' | ')).toMatch(/23 h/)
      expect(timeline.join(' | ')).not.toMatch(/\b0?[14] h/)
    })
  })

  describe('what it refuses', () => {
    it('writes the figures and the thanks of one photograph in the singular', async () => {
      world.guests.seed(aGuest({ id: 'guest-1', eventId: 'event-1', displayName: 'Jo' }))
      seed({ id: 'p1', author: { kind: 'guest', id: 'guest-1' } })

      const book = await preview()

      expect(book.texts).toMatchObject({
        statPhotos: 'photo partagée',
        statPhotographers: 'photographe',
      })
      expect(book.thanks.heading).toBe('Merci à notre photographe')
    })

    it('answers event.notFound for an event that does not exist', async () => {
      const result = await world.preview({ ...INPUT, eventId: OTHER })
      expect(result).toMatchObject({ ok: false, error: { code: 'event.notFound' } })
    })

    it('answers like every read of a suspended client', async () => {
      world.events.seed(anEvent({ id: 'event-1', clientSuspendedAt: AT }))
      const result = await world.preview(INPUT)
      expect(result.ok).toBe(false)
    })

    it('refuses what the request would refuse: a box with books off, a client whose plan has none', async () => {
      seed({ id: 'p1' })
      const off = makePreviewAlbumBook({
        events: world.events,
        clients: world.clients,
        photos: world.photos,
        reactions: world.reactions,
        guests: world.guests,
        guestbook: world.guestbook,
        missions: world.missions,
        invites: world.invites,
        clock: new FakeClock(atPlus(24 * 3_600_000)),
        measurer: new FakeBookTextMeasurer(),
        policy: { enabled: false, maxPhotos: 300, maxMessages: 60 },
      })
      expect(await off(INPUT)).toMatchObject({ ok: false, error: { code: 'book.unavailable' } })

      world = makeWorld()
      world.clients.seed(aClient({ id: 'client-1', ceilings: { booksAllowed: false } }))
      world.events.seed(anEvent({ id: 'event-1', clientId: 'client-1' }))
      seed({ id: 'p1' })
      expect(await world.preview(INPUT)).toMatchObject({
        ok: false,
        error: { code: 'book.notAllowed' },
      })
    })

    it('answers a client whose plan has books like any other', async () => {
      world = makeWorld()
      world.clients.seed(aClient({ id: 'client-1' }))
      world.events.seed(anEvent({ id: 'event-1', clientId: 'client-1' }))
      seed({ id: 'p1' })
      expect((await world.preview(INPUT)).ok).toBe(true)
    })

    it('refuses an album with nothing published, as the build does', async () => {
      world.photos.seed(aPhoto({ id: 'draft', eventId: 'event-1', status: 'pending' }))
      const result = await world.preview(INPUT)
      expect(result).toMatchObject({ ok: false, error: { code: 'book.empty' } })
    })

    it('refuses every photograph when the album is over the ceiling, but not a selection', async () => {
      world = makeWorld(5)
      world.events.seed(anEvent({ id: 'event-1' }))
      seedMany(8)
      expect(await world.preview(INPUT)).toMatchObject({
        ok: false,
        error: { code: 'book.tooLarge' },
      })
      const best = await preview({ selection: { kind: 'best', target: 60 } })
      expect(best.photoCount).toBe(8)
    })

    it('never reads the photographs of another event', async () => {
      world.events.seed(anEvent({ id: 'event-2', slug: 'autre', joinCode: 'ABCD23' }))
      world.photos.seed(aPhoto({ id: 'theirs', eventId: 'event-2', status: 'published' }))
      seed({ id: 'mine' })
      const book = await preview()
      expect(book.pages.flatMap((p) => p.photos.map((x) => x.id))).toEqual(['mine'])
    })
  })

  describe('the plan is the one the PDF is made from', () => {
    it('names no page and no text origin for the automatic book, and measures nothing', async () => {
      seedMany(3)
      const book = await preview()
      expect(book.pages.every((page) => page.id === null)).toBe(true)
      expect(book.textOrigins).toEqual({})
      expect(book.fits.texts).toEqual({})
    })

    it('lays out the same pages as composeBook on the same photographs', async () => {
      seedMany(30)
      const book = await preview()
      const rows = (
        await world.photos.list(EVENT, { statuses: ['published'], order: 'asc', limit: 200 })
      ).items
      const plan = composeBook(
        {
          photos: rows.map((p) => ({
            id: p.id,
            createdAt: p.createdAt,
            width: p.dimensions.width,
            height: p.dimensions.height,
            guestId: p.author.kind === 'guest' ? p.author.guestId : null,
            reactions: 0,
            highlighted: false,
            missionId: null,
            challengeId: null,
            hasCaption: false,
          })),
          messages: [],
          counts: { photos: 30, photographers: 0, hearts: 0, messages: 0, voices: 0, videos: 0 },
        },
        {
          title: INPUT.title,
          subtitle: '',
          language: 'fr',
          style: 'classique',
          selection: { kind: 'all' },
          showAuthors: true,
          showCaptions: true,
          includeGuestbook: false,
          printVersion: false,
          timeZone: 'Europe/Paris',
        },
      )
      expect(book.pages.map((p) => p.template)).toEqual(plan.pages.map((p) => p.template))
      expect(book.pages.map((p) => p.photos.map((x) => x.id))).toEqual(
        plan.pages.map((p) => p.slots.map((s) => s.photoId)),
      )
      expect(book.photoCount).toBe(plan.selectedCount)
    })

    it('counts the inside pages only, the cover apart, as the folios and the ready book do', async () => {
      seedMany(3)
      const book = await preview()
      const planned = book.pages.reduce((sum, p) => sum + p.span, 0)
      expect(book.pageCount).toBe(planned)
      expect(book.pageCount % 2).toBe(0)
    })

    it('reads more than one page of the album', async () => {
      world = makeWorld(1000)
      world.events.seed(anEvent({ id: 'event-1' }))
      seedMany(205)
      expect((await preview()).albumPhotos).toBe(205)
    })

    it('keeps a selection to its target and says how many the album holds', async () => {
      seedMany(80)
      const book = await preview({ selection: { kind: 'best', target: 60 } })
      expect(book.photoCount).toBeLessThanOrEqual(60)
      expect(book.albumPhotos).toBe(80)
    })

    it('leaves clips out and says so on the closing page', async () => {
      seed({ id: 'p1' })
      seed({ id: 'clip-1', clip: {} })
      const book = await preview()
      expect(book.albumPhotos).toBe(1)
      expect(book.closingNotes).toEqual(['1 vidéo de cette soirée ne figure pas dans ce livre'])
    })
  })

  describe('the words', () => {
    it('writes the cover with safe text and the date of the first photograph under an empty subtitle', async () => {
      seed({ id: 'p1', createdAt: new Date('2026-06-14T10:00:00Z') })
      const book = await preview({ title: 'Fête 🎉 de Léa', subtitle: '', timeZone: 'UTC' })
      expect(book.cover.title).toBe('Fête de Léa')
      expect(book.cover.subtitle).toBe('14 juin 2026')
      expect(book.cover.photo.id).toBe('p1')
    })

    it('writes the date of the party, not of the first photograph, when the event has one', async () => {
      world.events.seed(anEvent({ id: 'event-1', startsAt: new Date('2026-06-20T19:00:00Z') }))
      seed({ id: 'p1', createdAt: new Date('2026-06-14T10:00:00Z') })
      const book = await preview({ subtitle: '', timeZone: 'UTC' })
      expect(book.cover.subtitle).toBe('20 juin 2026')
    })

    it('keeps the subtitle the host wrote, and the language of the event when none is given', async () => {
      world.events.seed(anEvent({ id: 'event-1', settings: { wallLanguage: 'en' } }))
      seed({ id: 'p1' })
      const book = await preview({ subtitle: 'Un été', language: undefined, timeZone: undefined })
      expect(book.cover.subtitle).toBe('Un été')
      expect(book.language).toBe('en')
      expect(book.texts.guestbook).not.toBe('Le livre d’or')
    })

    it('uses the words of the language it was asked for', async () => {
      seed({ id: 'p1' })
      const book = await preview({ language: 'fr', subtitle: undefined })
      expect(book.cover.subtitle).not.toBe('')
      expect(book.texts).toMatchObject({ contents: 'Sommaire', favourites: 'Les coups de cœur' })
    })

    it('puts captions and first names under the photographs only when asked', async () => {
      world.guests.seed(aGuest({ id: 'guest-1', eventId: 'event-1', displayName: 'Zoë' }))
      seed({ id: 'p1', author: { kind: 'guest', id: 'guest-1' }, caption: 'Le gâteau' })
      seed({ id: 'p2', author: { kind: 'host', id: 'user-1' }, caption: '🎉' })
      const on = await preview()
      const photos = on.pages.flatMap((p) => p.photos)
      expect(photos.find((p) => p.id === 'p1')).toMatchObject({
        caption: 'Le gâteau',
        author: 'Zoë',
        authorLabel: 'photo Zoë',
      })
      expect(photos.find((p) => p.id === 'p2')).toMatchObject({
        caption: null,
        author: null,
        authorLabel: null,
      })

      const off = await preview({ showAuthors: false, showCaptions: false })
      expect(off.pages.flatMap((p) => p.photos)).toEqual(
        expect.arrayContaining([expect.objectContaining({ caption: null, author: null })]),
      )
      expect(
        off.pages
          .flatMap((p) => p.photos)
          .every((p) => p.author === null && p.authorLabel === null),
      ).toBe(true)
      expect(off.thanks.names).toEqual([])
    })

    it('thanks the photographers by name, and anonymously when names are off', async () => {
      world.guests.seed(aGuest({ id: 'guest-1', eventId: 'event-1', displayName: 'Zoë' }))
      seed({ id: 'p1', author: { kind: 'guest', id: 'guest-1' } })
      expect((await preview()).thanks).toMatchObject({
        heading: 'Merci à notre photographe',
        names: ['Zoë'],
      })
      expect((await preview({ showAuthors: false })).thanks.heading).toBe(
        'Merci au photographe de la soirée',
      )
    })

    it('writes the host mission under a photograph that answers one, and none for an emoji-only prompt', async () => {
      world.missions.seed(
        aMission({ id: 'm1', eventId: 'event-1', prompt: 'La photo avec les mariés' }),
        aMission({ id: 'm2', eventId: 'event-1', prompt: '🎉' }),
      )
      seed({ id: 'p1', missionId: 'm1' })
      seed({ id: 'p2', missionId: 'm2' })
      const photos = (await preview()).pages.flatMap((p) => p.photos)
      expect(photos.find((p) => p.id === 'p1')?.mission).toBe('La photo avec les mariés')
      expect(photos.find((p) => p.id === 'p2')?.mission).toBeNull()
    })

    it('carries the hearts of a photograph', async () => {
      seed({ id: 'p1' })
      world.reactions.seed(aReaction({ id: 'r1', photoId: 'p1', guestId: 'g-a' }))
      const book = await preview()
      expect(book.pages.flatMap((p) => p.photos).find((p) => p.id === 'p1')?.hearts).toBe(1)
      expect(book.stats.hearts).toBe(1)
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

    it('adds the message pages when asked, and none otherwise', async () => {
      world.guests.seed(aGuest({ id: 'guest-1', eventId: 'event-1', displayName: 'Zoë' }))
      seedMany(3)
      world.guestbook.seed(written('m1', 5))
      const without = await preview({ includeGuestbook: false })
      const withIt = await preview({ includeGuestbook: true })

      expect(without.pages.some((p) => p.template === 'messages')).toBe(false)
      const message = withIt.pages.find((p) => p.template === 'messages')
      expect(message).toMatchObject({
        firstMessages: true,
        messages: [{ text: 'Mot m1', author: 'Zoë' }],
      })
      expect(withIt.pageCount).toBeGreaterThanOrEqual(without.pageCount)
      expect(withIt.stats.messages).toBe(1)
      expect(withIt.contents.map((c) => c.label)).toContain('Le livre d’or')
    })

    it('keeps a guillemet with its word, in a message page and in La Gazette\u2019s columns', async () => {
      world.guests.seed(aGuest({ id: 'guest-1', eventId: 'event-1', displayName: 'Zoë' }))
      for (let i = 0; i < 28; i += 1) {
        seed({
          id: `p-${String(i).padStart(2, '0')}`,
          createdAt: atPlus((i < 14 ? 0 : 5) * 3_600_000 + i * 60_000),
          author: { kind: 'guest', id: 'guest-1' },
        })
      }
      world.guestbook.seed(written('m1', 5, 'On dit « bravo » !'))
      const kept = String.fromCharCode(0xa0)
      const printed = `On dit «${kept}bravo${kept}»${kept}!`
      const classique = await preview({ includeGuestbook: true })
      const gazette = await preview({ includeGuestbook: true, style: 'gazette' })

      expect(classique.pages.flatMap((p) => p.messages.map((m) => m.text))).toEqual([printed])
      const words = gazette.pages.flatMap((p) => p.lead?.words ?? [])
      expect(words.map((word) => word.text)).toContain(printed)
    })

    it('tells where each message sits when the guest book is an object, and nothing otherwise (spec 49)', async () => {
      world.guests.seed(aGuest({ id: 'guest-1', eventId: 'event-1', displayName: 'Zoë' }))
      seedMany(3)
      world.guestbook.seed(written('m1', 5), written('m2', 6))
      const plain = await preview({ includeGuestbook: true })
      const cards = await preview({ includeGuestbook: true, guestbook: 'cards' })

      expect(plain.look.guestbook).toBe('plain')
      expect(plain.pages.find((p) => p.template === 'messages')!.guestbookPlaces).toBeUndefined()
      expect(cards.look.guestbook).toBe('cards')
      const page = cards.pages.find((p) => p.template === 'messages')!
      expect(page.guestbookPlaces).toHaveLength(2)
      expect(page.guestbookPlaces![0]!.text.w).toBeGreaterThan(0)
    })

    it('marks only the first messages page as the first', async () => {
      seedMany(3)
      for (let i = 0; i < 5; i += 1) world.guestbook.seed(written(`m${i}`, 5 + i, 'x'.repeat(100)))
      const pages = (await preview({ includeGuestbook: true })).pages.filter(
        (p) => p.template === 'messages',
      )
      expect(pages.map((p) => p.firstMessages)).toEqual([true, false])
    })

    it('says a voice message cannot be in the book', async () => {
      seedMany(3)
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
      const book = await preview({ includeGuestbook: true })
      expect(book.closingNotes.join(' ')).toContain('vocal')
    })

    it('says how many messages stayed in the album export when they do not all fit', async () => {
      world = makeWorld()
      world.events.seed(anEvent({ id: 'event-1' }))
      const small = makePreviewAlbumBook({
        events: world.events,
        photos: world.photos,
        reactions: world.reactions,
        guests: world.guests,
        guestbook: world.guestbook,
        missions: world.missions,
        clients: world.clients,
        invites: world.invites,
        clock: new FakeClock(atPlus(24 * 3_600_000)),
        measurer: new FakeBookTextMeasurer(),
        policy: { enabled: true, maxPhotos: 300, maxMessages: 1 },
      })
      seedMany(3)
      world.guestbook.seed(written('m1', 5), written('m2', 6))
      const result = await small({ ...INPUT, includeGuestbook: true })
      expect(result.ok && result.value.closingNotes.join(' ')).toContain('autre')
    })
  })

  describe('the chapters', () => {
    it('opens a chapter per evening moment and lists them in the contents with their page', async () => {
      for (let i = 0; i < 14; i += 1) seed({ id: `a-${i}`, createdAt: atPlus(i * 60_000) })
      for (let i = 0; i < 14; i += 1) {
        seed({ id: `b-${i}`, createdAt: atPlus(5 * 3_600_000 + i * 60_000) })
      }
      const book = await preview()
      expect(book.chapters.length).toBe(2)
      expect(book.chapters[0]).toMatchObject({ index: 0, numeral: 'I' })
      expect(book.contents[0]!.label.startsWith('I · ')).toBe(true)
      expect(book.pages[1]!.template).toBe('contents')
      expect(book.pages.some((p) => p.chapter === 1)).toBe(true)
      expect(book.chapters.map((chapter) => chapter.printed)).toEqual([
        { title: true, subtitle: true },
        { title: true, subtitle: true },
      ])
    })

    it('says that a book of one moment prints neither of its chapter texts', async () => {
      for (let i = 0; i < 14; i += 1) seed({ id: `a-${i}`, createdAt: atPlus(i * 60_000) })

      const book = await preview()

      expect(book.chapters.map((chapter) => chapter.printed)).toEqual([
        { title: false, subtitle: false },
      ])
    })
  })
})

describe('La Gazette', () => {
  it('carries the gazette texts and each chapter brief only in a style set in columns', async () => {
    for (let i = 0; i < 14; i += 1) seed({ id: `a-${i}`, createdAt: atPlus(i * 60_000) })
    for (let i = 0; i < 14; i += 1) {
      seed({ id: `b-${i}`, createdAt: atPlus(5 * 3_600_000 + i * 60_000) })
    }
    const gazette = await preview({ style: 'gazette' })
    expect(gazette.gazette).not.toBeNull()
    expect(gazette.gazette!.editions).toEqual(expect.any(String))
    expect(gazette.chapters.length).toBe(2)
    for (const chapter of gazette.chapters) expect(chapter.brief.length).toBeGreaterThan(0)

    const classique = await preview({ style: 'classique' })
    expect(classique.gazette).toBeNull()
    for (const chapter of classique.chapters) expect(chapter.brief).toEqual([])
  })
})

describe('where things sit on the page', () => {
  it("says where each photograph's caption goes (captionLayout), and gives a photograph without one no box", async () => {
    seed({ id: 'p1', caption: 'Le gâteau' })
    const withCaption = (await preview({ style: 'noir' })).pages.find((p) => p.photos.length > 0)!
    expect(withCaption.slots[0]!.caption).toMatchObject({ credit: 'pen' })
    expect(withCaption.slots[0]!.caption.box!.h).toBeGreaterThan(0)
    expect(withCaption.slots[0]!.caption.room).toBeGreaterThan(withCaption.slots[0]!.caption.box!.h)

    const bare = (await preview({ style: 'noir', showCaptions: false })).pages.find(
      (p) => p.photos.length > 0,
    )!
    expect(bare.slots[0]!.caption).toEqual({ room: 0, box: null, credit: 'pen' })
  })

  it('measures a caption of Album noir with its punctuation held to its word, as it is drawn', async () => {
    seed({ id: 'p1', caption: 'Santé !' })
    const measurer = new FakeBookTextMeasurer()
    const measured = makePreviewAlbumBook({
      ...world,
      clock: new FakeClock(atPlus(24 * 3_600_000)),
      measurer,
      policy: { enabled: true, maxPhotos: 500, maxMessages: 60 },
    })
    await measured({ ...INPUT, style: 'noir' })
    const texts = measurer.requests.filter((r) => r.role === 'caption').map((r) => r.text)
    expect(texts).toContain(keepPunctuationWithWord('Santé !'))
    expect(texts).not.toContain('Santé !')
  })

  it('gives each photograph the slot its style gives it, and says whether it is contained', async () => {
    seed({ id: 'p1' })
    const classique = await preview({ style: 'classique' })
    const single = classique.pages.find((p) => p.photos.length > 0)!
    expect(single.slots).toHaveLength(single.photos.length)
    expect(single.slots[0]).toMatchObject({ contain: true })
    expect(classique.look).toEqual({
      fullBleed: false,
      polaroid: false,
      mount: 'none',
      cover: 'plain',
      captionStyle: 'plain',
      chapterOpener: 'centered',
      completionPage: false,
      heroPages: true,
      minBodySize: 9,
      guestbook: 'plain',
    })

    const souvenir = await preview({ style: 'souvenir' })
    expect(souvenir.look).toMatchObject({
      fullBleed: false,
      polaroid: true,
      mount: 'polaroid',
      minBodySize: 11,
    })
    const noir = await preview({ style: 'noir' })
    expect(noir.look).toEqual({
      fullBleed: false,
      polaroid: false,
      mount: 'corners',
      cover: 'cloth',
      captionStyle: 'gel',
      chapterOpener: 'glassine',
      completionPage: false,
      heroPages: true,
      minBodySize: 10.5,
      guestbook: 'plain',
    })
    expect(noir.colours.paper).toBe('#16151a')
    expect(noir.colours.accentOnGlass).toMatch(/^#[0-9a-f]{6}$/)
    const magazine = await preview({ style: 'magazine' })
    expect(magazine.look.fullBleed).toBe(true)
    expect(magazine.colours.paper).toBe('#ffffff')
  })

  it('never crops a photograph on a frame or a sticker, and gives each one its hour and its numbers', async () => {
    seedMany(40)
    const planche = await preview({ style: 'planche' })
    expect(planche.look).toMatchObject({ mount: 'frame', cover: 'roll' })
    expect(planche.colours.accentOnFilm).toMatch(/^#[0-9a-f]{6}$/)
    const sheet = planche.pages.find((p) => p.template === 'contactSheet')!
    expect(sheet.slots.every((slot) => slot.contain)).toBe(true)
    expect(sheet.sheet).toMatchObject({ plate: expect.stringContaining('1') })
    expect(sheet.photos[0]).toMatchObject({
      time: expect.stringMatching(/^\d{1,2}(:| h )\d{2}/),
      selectionNumber: 1,
    })

    for (let i = 0; i < 60; i += 1) seed({ id: `q-${i}`, createdAt: atPlus(100_000 + i * 1000) })
    const collection = await preview({
      style: 'collection',
      selection: { kind: 'best', target: 60 },
      emptyCases: true,
    })
    expect(collection.look).toMatchObject({ mount: 'sticker', completionPage: true })
    const shownEmpties = collection.pages.reduce((n, p) => n + p.empties.length, 0)
    expect(collection.completion).toMatchObject({ holes: true })
    expect(collection.completion.total).toBe(collection.completion.kept + shownEmpties)
    expect(collection.completion.kept).toBeLessThan(100)
    const stickers = collection.pages.filter((p) => p.template === 'sticker6')
    expect(stickers.length).toBeGreaterThan(0)
    expect(stickers.flatMap((p) => p.empties).length).toBeGreaterThan(0)
    expect(stickers[0]!.stickerRange).toMatch(/\d{3}/)
    expect(stickers[0]!.photos[0]!.photoNumber).toBeGreaterThan(0)
  })

  it('carries the boxes of the texts of a story page, and the mission as the book prints it', async () => {
    world.missions.seed(aMission({ id: 'm1', eventId: 'event-1', prompt: 'Les mariés' }))
    seed({ id: 'p1', missionId: 'm1' })
    const book = await preview()
    expect(book.pages[0]!.boxes).toEqual([{ x: 20, y: 36, w: 60, h: 22 }])
    const photo = book.pages.flatMap((p) => p.photos)[0]!
    expect(photo.missionLabel).toBe('Mission : Les mariés')
  })

  it('carries what Riso prints and the inks it prints in, and nothing in the other styles', async () => {
    seedMany(6)
    const riso = await preview({ style: 'riso' })
    expect(riso.look).toMatchObject({ mount: 'duotone', cover: 'duotone', chapterOpener: 'flat' })
    expect(riso.riso).toMatchObject({
      thanks: 'Merci',
      light: false,
      overlap: expect.stringMatching(/^#[0-9a-f]{6}$/),
      shadow: expect.stringMatching(/^#[0-9a-f]{6}$/),
    })
    expect((await preview({ style: 'classique' })).riso).toBeNull()
    expect((await preview({ style: 'riso', language: 'en' })).riso!.thanks).toBe('Thank you')
  })

  it('tells a light colour from a dark one, so the disc is not overprinted on the blue', async () => {
    seedMany(6)
    world.events.seed(
      anEvent({
        id: 'event-2',
        slug: 'jaune',
        joinCode: 'H7K2QN',
        settings: { theme: { ...DEFAULT_EVENT_THEME, accentHue: 200 } },
      }),
    )
    for (let i = 0; i < 3; i += 1)
      world.photos.seed(
        aPhoto({
          id: `y-${i}`,
          eventId: 'event-2',
          status: 'published',
          createdAt: atPlus(i * 1000),
        }),
      )
    const light = await world.preview({ ...INPUT, eventId: OTHER, style: 'riso' })
    expect(light.ok && light.value.riso!.light).toBe(true)
    expect((await preview({ style: 'riso' })).riso!.light).toBe(false)
  })
})

describe('previewAlbumBook: the invitation’s programme (spec 47, PR 6)', () => {
  it('titles a chapter from the moment it starts at, says so, and puts the place in the subtitle', async () => {
    for (let i = 0; i < 28; i += 1) {
      seed({
        id: `p-${String(i).padStart(2, '0')}`,
        createdAt: atPlus((i < 14 ? i : 180 + i) * 60_000),
      })
    }
    world.invites.seed(aGuestInvite({ startsAt: AT.toISOString(), timeZone: 'Europe/Paris' }))
    await world.invites.saveRsvpSettings(asEventId('event-1'), {
      ...DEFAULT_RSVP_SETTINGS,
      form: {
        ...DEFAULT_RSVP_FORM,
        moments: [{ id: 'aaaaaaaa', label: 'Le dîner', day: 1, time: '01:45', place: 'La grange' }],
      },
    })
    const book = await preview()
    expect(book.textOrigins).toEqual({ 'chapter:1:title': 'programme' })
    expect(book.chapters[1]!.title).toBe('Le dîner')
    expect(book.chapters[1]!.subtitle).toContain(' · La grange · ')
    expect(book.chapters[0]!.title).not.toBe('Le dîner')
    expect(book.contents.map((entry) => entry.label).join('|')).toContain('II · Le dîner')
  })

  it('keeps every title automatic when the event has no programme', async () => {
    seedMany(30)
    const book = await preview()
    expect(book.textOrigins).toEqual({})
  })
})

describe('previewAlbumBook: the automatic points (spec 53, P2)', () => {
  it('shows each photograph’s point on the slot that crops it', async () => {
    seed({ id: 'p1', createdAt: atPlus(0), autoFocal: { x: 0.1, y: 0.1 } })

    const book = await preview({ style: 'magazine' })

    expect(book.cover.autoFocal).toEqual({ x: 0.3, y: 0.3 })
  })
})

describe('the whole pages of the preview (spec 53, P12)', () => {
  it('has the double page the built book will have: the subject of each photograph is read', async () => {
    for (let i = 0; i < 16; i += 1) {
      seed({
        id: `w${String(i).padStart(2, '0')}`,
        createdAt: atPlus((i < 8 ? 2 : 5) * 3_600_000 + i * 1_000),
        width: 4000,
        height: 3000,
        autoFocal: { x: 0.2, y: 0.5 },
      })
    }

    const result = await world.preview(INPUT)

    expect(
      result.ok && result.value.pages.filter((p) => p.template === 'bleedSpread'),
    ).toHaveLength(1)
  })
})

describe('the large chapter openings (spec 53, P18)', () => {
  const twoChapters = (caption: (i: number) => string | null): void => {
    world.guests.seed(aGuest({ id: 'guest-1', eventId: 'event-1', displayName: 'Zoë' }))
    for (let i = 0; i < 28; i += 1) {
      seed({
        id: `p-${String(i).padStart(2, '0')}`,
        createdAt: atPlus((i < 14 ? 0 : 5) * 3_600_000 + i * 60_000),
        width: 4000,
        height: 3000,
        author: { kind: 'guest', id: 'guest-1' },
        caption: caption(i),
      })
    }
  }

  it('credit the facing photograph at their foot, and take the name off it', async () => {
    twoChapters(() => null)
    const book = await preview()
    const openings = book.pages.flatMap((p, at) => (p.opening === undefined ? [] : [{ p, at }]))
    expect(openings).toHaveLength(2)
    for (const { p, at } of openings) {
      expect(p.opening!.credit).toMatch(/^Photo de Zoë, \d+ h \d\d$/)
      expect(p.opening!.meta.at(-1)).toMatch(/photos$/)
      expect(book.pages[at + 1]!.hero?.credited).toBe(true)
    }
  })

  it('leave the name with the caption that it signs', async () => {
    twoChapters(() => 'Une danse')
    const book = await preview()
    const openings = book.pages.flatMap((p) => (p.opening === undefined ? [] : [p.opening]))
    expect(openings.map((o) => o.credit)).toEqual([null, null])
    expect(book.pages.some((p) => p.hero?.credited === true)).toBe(false)
  })

  it('are not those of a style with no whole page', async () => {
    twoChapters(() => null)
    const book = await preview({ style: 'magazine' })
    expect(book.pages.some((p) => p.opening !== undefined)).toBe(false)
  })
})
