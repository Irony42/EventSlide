import { describe, expect, it } from 'vitest'
import { asEventId, asGuestbookEntryId, asPhotoId } from '../../../domain/shared/ids'
import {
  aClip,
  aGuest,
  aGuestInvite,
  aMission,
  aReaction,
  aGuestbookEntry,
  aPhoto,
  atPlus,
} from '../../testing/builders'
import { FakeGuestRepository } from '../../testing/fakeGuestRepository'
import { FakeGuestInviteRepository } from '../../testing/fakeGuestInviteRepository'
import { FakeMissionRepository } from '../../testing/fakeMissionRepository'
import { DEFAULT_RSVP_FORM } from '../../../domain/guestRsvps/rsvpForm'
import { DEFAULT_RSVP_SETTINGS } from '../../../domain/guestRsvps/rsvpSettings'
import { asMissionId } from '../../../domain/shared/ids'
import { FakeGuestbookRepository } from '../../testing/fakeGuestbookRepository'
import { FakePhotoRepository } from '../../testing/fakePhotoRepository'
import { FakeReactionRepository } from '../../testing/fakeReactionRepository'
import { makeReadBookFacts } from './readBookFacts'

const EVENT = asEventId('event-1')

describe('readBookFacts', () => {
  it('walks every page of the album, and knows a host’s photograph and a loved one', async () => {
    const photos = new FakePhotoRepository()
    const reactions = new FakeReactionRepository()
    for (let n = 0; n < 205; n += 1) {
      photos.seed(
        aPhoto({
          id: `q${String(n).padStart(3, '0')}`,
          eventId: 'event-1',
          status: 'published',
          createdAt: atPlus(n),
          ...(n === 0 ? { author: { kind: 'host' as const, id: 'host-1' } } : {}),
        }),
      )
    }
    reactions.seed(aReaction({ id: 'r1', photoId: 'q001', guestId: 'guest-a' }))

    const read = await makeReadBookFacts({
      invites: new FakeGuestInviteRepository(),
      guests: new FakeGuestRepository(),
      photos,
      reactions,
      guestbook: new FakeGuestbookRepository(),
    })(EVENT, atPlus(60_000), 60)

    expect(read.facts.photos.size).toBe(205)
    expect(read.facts.photos.get(asPhotoId('q000'))?.guestId).toBeNull()
    expect(read.facts.photos.get(asPhotoId('q001'))?.hearts).toBe(1)
  })

  it('reads the published photographs (clips left out), their captions, and the written messages up to the cap', async () => {
    const photos = new FakePhotoRepository()
    photos.seed(
      aPhoto({ id: 'p1', eventId: 'event-1', status: 'published', caption: 'Le gâteau' }),
      aPhoto({ id: 'p2', eventId: 'event-1', status: 'published', createdAt: atPlus(1_000) }),
      aPhoto({ id: 'p3', eventId: 'event-1', status: 'hidden' }),
      aClip({ id: 'c1', eventId: 'event-1', status: 'published' }),
    )
    const guestbook = new FakeGuestbookRepository()
    guestbook.seed(
      aGuestbookEntry({
        id: 'm1',
        eventId: 'event-1',
        guestId: 'guest-1',
        text: 'Mot',
        createdAt: atPlus(1),
        moderation: 'auto',
      }),
      aGuestbookEntry({
        id: 'm2',
        eventId: 'event-1',
        guestId: 'guest-1',
        text: 'Mot',
        createdAt: atPlus(1),
        moderation: 'auto',
      }),
    )

    const read = await makeReadBookFacts({
      invites: new FakeGuestInviteRepository(),
      guests: new FakeGuestRepository(),
      photos,
      reactions: new FakeReactionRepository(),
      guestbook,
    })(EVENT, atPlus(60_000), 1)

    expect([...read.facts.photos.keys()].sort()).toEqual([asPhotoId('p1'), asPhotoId('p2')])
    expect(read.captions.get(asPhotoId('p1'))).toBe('Le gâteau')
    expect(read.captions.has(asPhotoId('p2'))).toBe(false)
    expect(read.facts.photos.get(asPhotoId('p2'))?.hearts).toBe(0)
    expect([...read.facts.messages.keys()]).toHaveLength(1)
    expect(asGuestbookEntryId('m1')).toBeDefined()
  })

  it('reads no message when the book has none (cap 0)', async () => {
    const guestbook = new FakeGuestbookRepository()
    guestbook.seed(
      aGuestbookEntry({
        id: 'm1',
        eventId: 'event-1',
        guestId: 'guest-1',
        text: 'Mot',
        createdAt: atPlus(1),
        moderation: 'auto',
      }),
    )

    const read = await makeReadBookFacts({
      invites: new FakeGuestInviteRepository(),
      guests: new FakeGuestRepository(),
      photos: new FakePhotoRepository(),
      reactions: new FakeReactionRepository(),
      guestbook,
    })(EVENT, atPlus(60_000), 0)

    expect(read.facts.messages.size).toBe(0)
  })

  it('also reads the album as composeBook takes it: ids and numbers, the evening counted, videos and voices apart', async () => {
    const photos = new FakePhotoRepository()
    photos.seed(
      aPhoto({
        id: 'p1',
        eventId: 'event-1',
        status: 'published',
        createdAt: atPlus(1_000),
        caption: 'SECRET',
      }),
      aPhoto({ id: 'p2', eventId: 'event-1', status: 'published', createdAt: atPlus(2_000) }),
      aClip({ id: 'c1', eventId: 'event-1', status: 'published' }),
    )
    const reactions = new FakeReactionRepository()
    reactions.seed(aReaction({ id: 'r1', photoId: 'p1', guestId: 'guest-a' }))
    const guestbook = new FakeGuestbookRepository()
    guestbook.seed(
      aGuestbookEntry({
        id: 'm1',
        eventId: 'event-1',
        guestId: 'guest-1',
        text: 'Mot',
        createdAt: atPlus(1),
        moderation: 'auto',
      }),
    )

    const { input } = await makeReadBookFacts({
      invites: new FakeGuestInviteRepository(),
      guests: new FakeGuestRepository(),
      photos,
      reactions,
      guestbook,
    })(EVENT, atPlus(60_000), 60)

    expect(input.photos.map((p) => p.id)).toEqual([asPhotoId('p1'), asPhotoId('p2')])
    expect(input.photos[0]).toMatchObject({ reactions: 1, hasCaption: true, missionId: null })
    expect(input.messages.map((m) => m.id)).toEqual([asGuestbookEntryId('m1')])
    expect(input.counts).toEqual({
      photos: 2,
      photographers: 1,
      hearts: 1,
      messages: 1,
      voices: 0,
      videos: 1,
    })
    // Never a word of a guest.
    expect(JSON.stringify(input)).not.toContain('SECRET')
  })

  it('notes the captions and messages that carry an emoji the book cannot print (spec 53, P9)', async () => {
    const photos = new FakePhotoRepository()
    photos.seed(
      aPhoto({ id: 'p1', eventId: 'event-1', status: 'published', caption: 'Santé 🥂' }),
      aPhoto({ id: 'p2', eventId: 'event-1', status: 'published', caption: 'Santé' }),
    )
    const guestbook = new FakeGuestbookRepository()
    guestbook.seed(
      aGuestbookEntry({
        id: 'm1',
        eventId: 'event-1',
        guestId: 'guest-1',
        text: 'Bravo 🎉',
        createdAt: atPlus(1),
        moderation: 'auto',
      }),
    )

    const read = await makeReadBookFacts({
      invites: new FakeGuestInviteRepository(),
      guests: new FakeGuestRepository(),
      photos,
      reactions: new FakeReactionRepository(),
      guestbook,
    })(EVENT, atPlus(60_000), 60)

    expect(read.facts.photos.get(asPhotoId('p1'))?.captionLosesEmoji).toBe(true)
    expect(read.facts.photos.get(asPhotoId('p2'))?.captionLosesEmoji).toBeUndefined()
    expect(read.facts.messages.get(asGuestbookEntryId('m1'))?.losesEmoji).toBe(true)
  })
})

describe('readBookFacts: the letters the book cannot print', () => {
  it('marks the guests, captions and messages that lose some, and only those', async () => {
    const photos = new FakePhotoRepository()
    const guests = new FakeGuestRepository()
    const guestbook = new FakeGuestbookRepository()
    guests.seed(
      aGuest({ id: 'guest-wang', eventId: 'event-1', displayName: '王秀英' }),
      aGuest({ id: 'guest-zoe', eventId: 'event-1', displayName: 'Zoë' }),
      // Writes in the guest book and sends no photograph.
      aGuest({ id: 'guest-li', eventId: 'event-1', displayName: '李娜' }),
    )
    photos.seed(
      aPhoto({
        id: 'p1',
        eventId: 'event-1',
        status: 'published',
        caption: 'Santé 乾杯',
        author: { kind: 'guest', id: 'guest-zoe' },
      }),
      aPhoto({
        id: 'p2',
        eventId: 'event-1',
        status: 'published',
        caption: 'Santé',
        createdAt: atPlus(1),
        author: { kind: 'guest', id: 'guest-wang' },
      }),
    )
    guestbook.seed(
      aGuestbookEntry({
        id: 'm1',
        eventId: 'event-1',
        guestId: 'guest-zoe',
        text: 'مبروك',
        createdAt: atPlus(2),
        moderation: 'auto',
      }),
      aGuestbookEntry({
        id: 'm2',
        eventId: 'event-1',
        guestId: 'guest-li',
        text: 'Bravo',
        createdAt: atPlus(3),
        moderation: 'auto',
      }),
    )

    const { facts } = await makeReadBookFacts({
      invites: new FakeGuestInviteRepository(),
      photos,
      guests,
      reactions: new FakeReactionRepository(),
      guestbook,
    })(EVENT, atPlus(60_000), 60)

    expect([...facts.guestsLosingLetters!].sort()).toEqual(['guest-li', 'guest-wang'])
    expect(facts.photos.get(asPhotoId('p1'))?.captionLosesLetters).toBe(true)
    expect(facts.photos.get(asPhotoId('p2'))?.captionLosesLetters).toBeUndefined()
    expect(facts.messages.get(asGuestbookEntryId('m1'))?.losesLetters).toBe(true)
  })
})

describe('readBookFacts: the host’s words the book is told it cannot print', () => {
  const HAN = '\u5a5a\u793c'
  const read = async () => {
    const photos = new FakePhotoRepository()
    const missions = new FakeMissionRepository(photos)
    missions.seed(
      aMission({ id: 'm-han', eventId: 'event-1', prompt: `Photo ${HAN}` }),
      aMission({ id: 'm-ok', eventId: 'event-1', prompt: 'Un sourire' }),
    )
    photos.seed(
      aPhoto({ id: 'p1', eventId: 'event-1', status: 'published', missionId: 'm-han' }),
      aPhoto({ id: 'p2', eventId: 'event-1', status: 'published', missionId: 'm-ok' }),
    )
    const invites = new FakeGuestInviteRepository()
    invites.seed(aGuestInvite({ eventId: 'event-1' }))
    await invites.saveRsvpSettings(EVENT, {
      ...DEFAULT_RSVP_SETTINGS,
      form: {
        ...DEFAULT_RSVP_FORM,
        moments: [
          { id: 'aaaaaaaa', label: HAN, place: 'La grange' },
          { id: 'bbbbbbbb', label: 'Le bal', place: `Chez ${HAN}` },
          { id: 'cccccccc', label: 'Le brunch' },
        ],
      },
    })
    return makeReadBookFacts({
      guests: new FakeGuestRepository(),
      photos,
      reactions: new FakeReactionRepository(),
      guestbook: new FakeGuestbookRepository(),
      missions,
      invites,
    })(EVENT, atPlus(60_000), 0)
  }

  it('flags the mission whose prompt loses letters, and it alone', async () => {
    const { facts } = await read()
    expect(facts.missions.get(asMissionId('m-han'))?.promptLosesLetters).toBe(true)
    expect(facts.missions.get(asMissionId('m-ok'))?.promptLosesLetters).toBeUndefined()
  })

  it('flags the programme’s moments whose name or place loses letters', async () => {
    const { facts } = await read()
    expect([...(facts.momentsLosingLetters ?? [])]).toEqual([
      ['aaaaaaaa', { label: true, place: false }],
      ['bbbbbbbb', { label: false, place: true }],
    ])
  })
})
