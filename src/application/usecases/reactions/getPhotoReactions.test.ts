import { beforeEach, describe, expect, it } from 'vitest'
import { makeGetPhotoReactions, type GetPhotoReactions } from './getPhotoReactions'
import { asEventId, asGuestId, asPhotoId } from '../../../domain/shared/ids'
import { AT, anEvent, aPhoto, aReaction, atPlus } from '../../testing/builders'
import { FakeClock } from '../../testing/fakeClock'
import { FakeEventRepository } from '../../testing/fakeEventRepository'
import type { EventSettingsPatch } from '../../../domain/events/eventSettings'
import type { EventStatus } from '../../../domain/events/eventStatus'
import type { PhotoStatus } from '../../../domain/photos/photoStatus'
import { FakePhotoRepository } from '../../testing/fakePhotoRepository'
import { FakeReactionRepository } from '../../testing/fakeReactionRepository'

const EVENT = asEventId('event-1')
const PHOTO = asPhotoId('photo-1')
const GUEST = asGuestId('guest-1')

describe('getPhotoReactions', () => {
  let photos: FakePhotoRepository
  let reactions: FakeReactionRepository
  let events: FakeEventRepository
  let getPhotoReactions: GetPhotoReactions

  beforeEach(() => {
    photos = new FakePhotoRepository()
    reactions = new FakeReactionRepository()
    events = new FakeEventRepository().seed(anEvent({ id: 'event-1' }))
    getPhotoReactions = makeGetPhotoReactions({
      events,
      photos,
      reactions,
      clock: new FakeClock(AT),
    })

    photos.seed(aPhoto({ id: 'photo-1', eventId: 'event-1', status: 'published' }))
  })

  const forGuest = (): ReturnType<GetPhotoReactions> =>
    getPhotoReactions({ eventId: EVENT, photoId: PHOTO, guestId: GUEST })

  it('reports every kind at zero, so no client ever renders a missing key', async () => {
    const result = await getPhotoReactions({ eventId: EVENT, photoId: PHOTO, guestId: null })

    expect(result.ok && result.value.counts).toEqual({
      love: 0,
      laugh: 0,
      wow: 0,
      cheers: 0,
      clap: 0,
    })
  })

  it('counts one row per guest per kind', async () => {
    reactions.seed(
      aReaction({ id: 'reaction-1', photoId: 'photo-1', guestId: 'guest-1', kind: 'love' }),
      aReaction({ id: 'reaction-2', photoId: 'photo-1', guestId: 'guest-2', kind: 'love' }),
      aReaction({ id: 'reaction-3', photoId: 'photo-1', guestId: 'guest-2', kind: 'clap' }),
    )

    const result = await getPhotoReactions({ eventId: EVENT, photoId: PHOTO, guestId: null })

    expect(result.ok && result.value.counts.love).toBe(2)
    expect(result.ok && result.value.counts.clap).toBe(1)
  })

  it('totals reactions unweighted, so the prettiest button does not win the night', async () => {
    reactions.seed(
      aReaction({ id: 'reaction-1', photoId: 'photo-1', guestId: 'guest-1', kind: 'love' }),
      aReaction({ id: 'reaction-2', photoId: 'photo-1', guestId: 'guest-1', kind: 'clap' }),
    )

    const result = await getPhotoReactions({ eventId: EVENT, photoId: PHOTO, guestId: null })

    expect(result.ok && result.value.total).toBe(2)
  })

  it('lists the kinds this guest already sent, so their buttons show as pressed', async () => {
    reactions.seed(
      aReaction({ id: 'reaction-1', photoId: 'photo-1', guestId: 'guest-1', kind: 'love' }),
      aReaction({ id: 'reaction-2', photoId: 'photo-1', guestId: 'guest-1', kind: 'wow' }),
    )

    const result = await forGuest()

    expect(result.ok && result.value.mine).toEqual(['love', 'wow'])
  })

  it('never attributes another guest reaction to the caller', async () => {
    reactions.seed(
      aReaction({ id: 'reaction-1', photoId: 'photo-1', guestId: 'guest-2', kind: 'love' }),
    )

    const result = await forGuest()

    expect(result.ok && result.value.mine).toEqual([])
  })

  it('scopes the caller kinds to this photo, not to everything they tapped tonight', async () => {
    reactions.seed(
      aReaction({ id: 'reaction-1', photoId: 'photo-2', guestId: 'guest-1', kind: 'love' }),
    )

    const result = await forGuest()

    expect(result.ok && result.value.mine).toEqual([])
  })

  it('reports no caller kinds at a projector, which has no guest identity', async () => {
    reactions.seed(
      aReaction({ id: 'reaction-1', photoId: 'photo-1', guestId: 'guest-1', kind: 'love' }),
    )

    const result = await getPhotoReactions({ eventId: EVENT, photoId: PHOTO, guestId: null })

    expect(result.ok && result.value.mine).toEqual([])
  })

  it('cannot read the reactions of a photo that belongs to another event', async () => {
    photos = new FakePhotoRepository().seed(
      aPhoto({ id: 'photo-1', eventId: 'event-2', status: 'published' }),
    )
    getPhotoReactions = makeGetPhotoReactions({
      events,
      photos,
      reactions,
      clock: new FakeClock(AT),
    })

    const result = await forGuest()

    expect(!result.ok && result.error.code).toBe('photo.notFound')
  })

  it('never counts a reaction another event holds for the same photo id', async () => {
    reactions.seed(
      aReaction({
        id: 'reaction-1',
        eventId: 'event-2',
        photoId: 'photo-1',
        guestId: 'guest-1',
        kind: 'love',
      }),
    )

    const result = await forGuest()

    expect(result.ok && result.value.counts.love).toBe(0)
  })

  // ------------------------------------------------ who may read (spec 23, rule 7) --

  /** The photograph under test, and the event, as the case needs them. */
  const arrange = (input: {
    readonly photo?: PhotoStatus
    readonly author?: string
    readonly event?: EventStatus
    readonly settings?: EventSettingsPatch
  }): void => {
    events.seed(
      anEvent({
        id: 'event-1',
        status: input.event ?? 'live',
        ...(input.settings === undefined ? {} : { settings: input.settings }),
      }),
    )
    photos.seed(
      aPhoto({
        id: 'photo-1',
        eventId: 'event-1',
        status: input.photo ?? 'published',
        author: { kind: 'guest', id: input.author ?? 'guest-2' },
      }),
    )
  }

  const HELD: EventSettingsPatch = { reveal: { enabled: true, at: atPlus(3_600_000) } }

  it.each(['pending', 'hidden', 'rejected'] as const)(
    'answers as for an unknown photograph for another guest %s photograph',
    async (status) => {
      arrange({ photo: status })

      const result = await forGuest()

      expect(!result.ok && result.error).toMatchObject({
        kind: 'notFound',
        code: 'photo.notFound',
      })
    },
  )

  it('answers as for an unknown photograph before the reveal of a held evening', async () => {
    arrange({ settings: HELD })

    const result = await forGuest()

    expect(!result.ok && result.error.code).toBe('photo.notFound')
  })

  it('answers once the reveal hour has come', async () => {
    arrange({ settings: { reveal: { enabled: true, at: AT } } })

    expect((await forGuest()).ok).toBe(true)
  })

  it('answers as for an unknown photograph once the event no longer serves its wall', async () => {
    arrange({ event: 'archived' })

    const result = await forGuest()

    expect(!result.ok && result.error.code).toBe('photo.notFound')
  })

  it('hides a held evening photograph from a caller with no guest identity', async () => {
    arrange({ settings: HELD })

    const result = await getPhotoReactions({ eventId: EVENT, photoId: PHOTO, guestId: null })

    expect(!result.ok && result.error.code).toBe('photo.notFound')
  })

  it.each(['pending', 'hidden', 'rejected', 'published'] as const)(
    'lets a guest read their own %s photograph, reveal held or not',
    async (status) => {
      arrange({ photo: status, author: 'guest-1', settings: HELD })

      expect((await forGuest()).ok).toBe(true)
    },
  )
})
