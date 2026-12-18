import { beforeEach, describe, expect, it } from 'vitest'
import { asEventId } from '../../../domain/shared/ids'
import { Event } from '../../../domain/events/event'
import {
  buildGalleryWorld,
  MODERATOR,
  OWNER,
  STRANGER,
  WEDDING,
  type GalleryWorld,
} from '../../testing/galleryWorld'
import type { GuestAlbumMails } from '../guestMail/albumGuestMails'
import { makeGetGuestAlbumMails } from './getGuestAlbumMails'
import { AT } from '../../testing/builders'

describe('getGuestAlbumMails', () => {
  let world: GalleryWorld
  const asked: (Date | null)[] = []
  const albumMails: Pick<GuestAlbumMails, 'forecast'> = {
    forecast: async (_event: Event, linkMadeAt) => {
      asked.push(linkMadeAt)
      return { audience: 4, sent: 2, unsent: 1 }
    },
  }
  const get = (eventId = WEDDING, actorId = OWNER) =>
    makeGetGuestAlbumMails({ ...world, albumMails })({ eventId, actorId })

  beforeEach(() => {
    world = buildGalleryWorld()
    asked.length = 0
  })

  it('gives the owner the audience and the round of the current link, asking for the day it was made', async () => {
    const { link } = world.seedLink()

    const result = await get()

    expect(result.ok && result.value).toEqual({ audience: 4, sent: 2, unsent: 1 })
    expect(asked).toEqual([link.createdAt])
  })

  it('asks without a link day when the event has no link', async () => {
    await get()

    expect(asked).toEqual([null])
  })

  it('refuses a moderator and a stranger, as the link itself does', async () => {
    const moderator = await get(WEDDING, MODERATOR)
    const stranger = await get(WEDDING, STRANGER)

    expect(moderator.ok).toBe(false)
    expect(stranger.ok).toBe(false)
    expect(asked).toEqual([])
  })

  it('answers an unknown event with event.notFound', async () => {
    const result = await get(asEventId('evt-nope'))

    expect(!result.ok && result.error.code).toBe('event.notFound')
  })

  it('tells the owner of a suspended client why, and asks nothing', async () => {
    const event = await world.events.findById(WEDDING)
    if (event === null) throw new Error('the gallery world seeds the wedding')
    world.events.seed(Event.restore({ ...event.toProps(), clientSuspendedAt: AT }))

    const result = await get()

    expect(!result.ok && result.error.code).toBe('client.suspended')
    expect(asked).toEqual([])
  })
})
