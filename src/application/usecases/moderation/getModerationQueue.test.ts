import { beforeEach, describe, expect, it, vi } from 'vitest'
import { makeGetModerationQueue, type GetModerationQueue } from './getModerationQueue'
import { Event } from '../../../domain/events/event'
import type { PhotoActor } from '../../../domain/photos/photo'
import { asEventId, asGuestId, asUserId } from '../../../domain/shared/ids'
import { anEvent, aClip, aGuest, aPhoto, atPlus, AT } from '../../testing/builders'
import { FakeEventRepository } from '../../testing/fakeEventRepository'
import { FakeGuestRepository } from '../../testing/fakeGuestRepository'
import { FakeMembershipRepository } from '../../testing/fakeMembershipRepository'
import { FakePhotoRepository } from '../../testing/fakePhotoRepository'

const EVENT = asEventId('event-1')
const MODERATOR = asUserId('user-2')

const moderator: PhotoActor = { kind: 'host', userId: MODERATOR }
const guest: PhotoActor = { kind: 'guest', guestId: asGuestId('guest-1') }

const MINUTE = 60_000

describe('getModerationQueue', () => {
  let events: FakeEventRepository
  let photos: FakePhotoRepository
  let guests: FakeGuestRepository
  let memberships: FakeMembershipRepository
  let getModerationQueue: GetModerationQueue

  beforeEach(() => {
    events = new FakeEventRepository()
    photos = new FakePhotoRepository()
    guests = new FakeGuestRepository()
    memberships = new FakeMembershipRepository()
    getModerationQueue = makeGetModerationQueue({ events, photos, guests, memberships })

    events.seed(anEvent({ id: 'event-1' }))
    memberships.seed({ eventId: EVENT, userId: MODERATOR, role: 'moderator', grantedAt: AT })
  })

  /** The whole queue for the pending tab, with the domain's own default order. */
  const pendingQueue = () =>
    getModerationQueue({
      eventId: EVENT,
      filter: 'pending',
      order: null,
      limit: null,
      actor: moderator,
    })

  /** Three arrivals a minute apart, so an ordering assertion cannot pass by accident. */
  const seedThreePending = (): void => {
    photos.seed(
      aPhoto({ id: 'photo-1', eventId: 'event-1', status: 'pending', createdAt: AT }),
      aPhoto({ id: 'photo-2', eventId: 'event-1', status: 'pending', createdAt: atPlus(MINUTE) }),
      aPhoto({
        id: 'photo-3',
        eventId: 'event-1',
        status: 'pending',
        createdAt: atPlus(2 * MINUTE),
      }),
    )
  }

  it('shows the pending tab oldest first, so the longest wait is decided next', async () => {
    seedThreePending()

    const result = await getModerationQueue({
      eventId: EVENT,
      filter: 'pending',
      order: null,
      limit: null,
      actor: moderator,
    })

    expect(result.ok && result.value.items.map((item) => item.id)).toEqual([
      'photo-1',
      'photo-2',
      'photo-3',
    ])
  })

  it('reads the published photos by the instant they went up when asked for recentlyDecided', async () => {
    photos.seed(
      aPhoto({
        id: 'uploaded-early',
        eventId: 'event-1',
        status: 'published',
        createdAt: AT,
        review: { kind: 'host', userId: 'user-1', at: new Date(AT.getTime() + 600_000) },
      }),
    )
    photos.seed(
      aPhoto({
        id: 'uploaded-late',
        eventId: 'event-1',
        status: 'published',
        createdAt: new Date(AT.getTime() + 60_000),
        review: { kind: 'automatic', at: new Date(AT.getTime() + 61_000) },
      }),
    )

    const result = await getModerationQueue({
      eventId: EVENT,
      filter: 'published',
      order: 'recentlyDecided',
      limit: 1,
      actor: moderator,
    })

    expect(result.ok && result.value.items.map((item) => item.id)).toEqual(['uploaded-early'])
  })

  it('honours an explicit newest-first order over the tab default', async () => {
    seedThreePending()

    const result = await getModerationQueue({
      eventId: EVENT,
      filter: 'pending',
      order: 'newestFirst',
      limit: null,
      actor: moderator,
    })

    expect(result.ok && result.value.items.map((item) => item.id)).toEqual([
      'photo-3',
      'photo-2',
      'photo-1',
    ])
  })

  it('shows the album tab newest first, because the host is looking at what just happened', async () => {
    photos.seed(
      aPhoto({ id: 'photo-1', eventId: 'event-1', status: 'published', createdAt: AT }),
      aPhoto({
        id: 'photo-2',
        eventId: 'event-1',
        status: 'rejected',
        createdAt: atPlus(MINUTE),
      }),
    )

    const result = await getModerationQueue({
      eventId: EVENT,
      filter: 'all',
      order: null,
      limit: null,
      actor: moderator,
    })

    expect(result.ok && result.value.items.map((item) => item.id)).toEqual(['photo-2', 'photo-1'])
  })

  it('returns only the requested status', async () => {
    photos.seed(
      aPhoto({ id: 'photo-1', eventId: 'event-1', status: 'pending' }),
      aPhoto({ id: 'photo-2', eventId: 'event-1', status: 'published', createdAt: atPlus(MINUTE) }),
    )

    const result = await getModerationQueue({
      eventId: EVENT,
      filter: 'published',
      order: null,
      limit: null,
      actor: moderator,
    })

    expect(result.ok && result.value.items.map((item) => item.id)).toEqual(['photo-2'])
  })

  it('caps the page at the requested limit, keeping the oldest pending photos', async () => {
    seedThreePending()

    const result = await getModerationQueue({
      eventId: EVENT,
      filter: 'pending',
      order: null,
      limit: 2,
      actor: moderator,
    })

    expect(result.ok && result.value.items.map((item) => item.id)).toEqual(['photo-1', 'photo-2'])
  })

  it('asks the repository for the page, oldest first, rather than reading the whole event (BUG-27)', async () => {
    seedThreePending()
    const list = vi.spyOn(photos, 'list')

    const result = await getModerationQueue({
      eventId: EVENT,
      filter: 'pending',
      order: null,
      limit: 2,
      actor: moderator,
    })

    // The direction is the rule: asked newest first for two rows, the repository would hand
    // the oldest-first queue the two newest photos and the longest wait would fall off the page.
    expect(list).toHaveBeenCalledWith(EVENT, {
      statuses: ['pending'],
      order: 'asc',
      limit: 2,
      tests: 'include',
    })
    expect(result.ok && result.value.items.map((item) => item.id)).toEqual(['photo-1', 'photo-2'])
  })

  it('asks newest first on a tab that reads newest first, and sends no limit when none was asked', async () => {
    seedThreePending()
    const list = vi.spyOn(photos, 'list')

    await getModerationQueue({
      eventId: EVENT,
      filter: 'all',
      order: null,
      limit: null,
      actor: moderator,
    })

    expect(list).toHaveBeenCalledWith(EVENT, { order: 'desc', tests: 'include' })
  })

  it('refuses a limit the domain refuses before the repository can throw on it', async () => {
    seedThreePending()

    const result = await getModerationQueue({
      eventId: EVENT,
      filter: 'pending',
      order: null,
      limit: 1.5,
      actor: moderator,
    })

    expect(!result.ok && result.error.code).toBe('moderation.limitInvalid')
  })

  it('counts the badge over the whole event, not over the page the host is looking at', async () => {
    seedThreePending()

    const result = await getModerationQueue({
      eventId: EVENT,
      filter: 'pending',
      order: null,
      limit: 1,
      actor: moderator,
    })

    expect(result.ok && result.value.pendingCount).toBe(3)
  })

  // ------------------------------------------------------- what the card renders --

  it('carries the caption text, because a badge is not something a host can read', async () => {
    photos.seed(
      aPhoto({ id: 'photo-1', eventId: 'event-1', status: 'pending', caption: 'Les confettis' }),
    )

    const result = await pendingQueue()

    expect(result.ok && result.value.items.map((item) => item.caption)).toEqual(['Les confettis'])
  })

  it('leaves the caption null when the guest attached none', async () => {
    photos.seed(aPhoto({ id: 'photo-1', eventId: 'event-1', status: 'pending', caption: null }))

    const result = await pendingQueue()

    expect(result.ok && result.value.items.map((item) => item.caption)).toEqual([null])
  })

  it('says a photograph is a photograph, and carries no duration for it', async () => {
    photos.seed(aPhoto({ id: 'photo-1', eventId: 'event-1', status: 'pending' }))

    const result = await pendingQueue()

    expect(result.ok && result.value.items.map((item) => [item.kind, item.durationMs])).toEqual([
      ['photo', null],
    ])
  })

  it('says a clip is a clip, and how long it runs', async () => {
    // A moderator deciding about a clip has to be able to watch it: a poster frame is
    // not a decision about fifteen seconds of video. The console needs both fields to
    // know which control to render.
    photos.seed(
      aClip({ id: 'photo-1', eventId: 'event-1', status: 'pending', clip: { durationMs: 11_500 } }),
    )

    const result = await pendingQueue()

    expect(result.ok && result.value.items.map((item) => [item.kind, item.durationMs])).toEqual([
      ['clip', 11_500],
    ])
  })

  it('carries the photo dimensions, so the grid is laid out before the thumbnails arrive', async () => {
    photos.seed(
      aPhoto({ id: 'photo-1', eventId: 'event-1', status: 'pending', width: 2560, height: 1707 }),
    )

    const result = await pendingQueue()

    expect(result.ok && result.value.items.map((item) => [item.width, item.height])).toEqual([
      [2560, 1707],
    ])
  })

  it('names the guest who sent the photo', async () => {
    guests.seed(aGuest({ id: 'guest-lea', eventId: 'event-1', displayName: 'Léa' }))
    photos.seed(
      aPhoto({
        id: 'photo-1',
        eventId: 'event-1',
        status: 'pending',
        author: { kind: 'guest', id: 'guest-lea' },
      }),
    )

    const result = await pendingQueue()

    expect(result.ok && result.value.items.map((item) => item.authorName)).toEqual(['Léa'])
  })

  it('says which channel a sender came through, and nothing for a guest of the web or a host upload', async () => {
    guests.seed(
      aGuest({
        id: 'guest-lea',
        eventId: 'event-1',
        displayName: 'Léa M.',
        channelIdentity: { channel: 'telegram', senderKey: 'key-lea' },
      }),
      aGuest({ id: 'guest-sacha', eventId: 'event-1', displayName: 'Sacha' }),
    )
    for (const [id, author] of [
      ['photo-1', { kind: 'guest', id: 'guest-lea' }],
      ['photo-2', { kind: 'guest', id: 'guest-sacha' }],
      ['photo-3', { kind: 'host', id: 'user-host' }],
    ] as const) {
      photos.seed(aPhoto({ id, eventId: 'event-1', status: 'pending', author }))
    }

    const result = await pendingQueue()

    expect(
      result.ok && Object.fromEntries(result.value.items.map((item) => [item.id, item.via])),
    ).toEqual({ 'photo-1': 'telegram', 'photo-2': null, 'photo-3': null })
  })

  it('leaves the name null for a guest who stayed anonymous, instead of inventing one', async () => {
    // "Invité anonyme" is French UI copy. It belongs to the client, which is free to
    // word it differently on the console and on the wall.
    guests.seed(aGuest({ id: 'guest-lea', eventId: 'event-1', displayName: null }))
    photos.seed(
      aPhoto({
        id: 'photo-1',
        eventId: 'event-1',
        status: 'pending',
        author: { kind: 'guest', id: 'guest-lea' },
      }),
    )

    const result = await pendingQueue()

    expect(result.ok && result.value.items.map((item) => item.authorName)).toEqual([null])
  })

  it('leaves the name null for a photo the host uploaded themselves', async () => {
    photos.seed(
      aPhoto({
        id: 'photo-1',
        eventId: 'event-1',
        status: 'pending',
        author: { kind: 'host', id: 'user-2' },
      }),
    )

    const result = await pendingQueue()

    expect(result.ok && result.value.items.map((item) => item.authorName)).toEqual([null])
  })

  it('never names a guest of another event, even when the photo names their id', async () => {
    // The name read is scoped by event like every other read. A guest row that belongs
    // to another party must not surface on this host's console.
    guests.seed(aGuest({ id: 'guest-sam', eventId: 'event-2', displayName: 'Sam' }))
    photos.seed(
      aPhoto({
        id: 'photo-1',
        eventId: 'event-1',
        status: 'pending',
        author: { kind: 'guest', id: 'guest-sam' },
      }),
    )

    const result = await pendingQueue()

    expect(result.ok && result.value.items.map((item) => item.authorName)).toEqual([null])
  })

  it('reads every sender in one batched call, never one per photo', async () => {
    // The console refetches on every arriving photo, all evening. A `findById` per row
    // would be an N+1 on the laptop with the least time to spare — so the property is
    // asserted, not left to a comment. The spy wraps the real fake and changes nothing.
    guests.seed(
      aGuest({ id: 'guest-lea', eventId: 'event-1', displayName: 'Léa' }),
      aGuest({ id: 'guest-nils', eventId: 'event-1', displayName: 'Nils' }),
    )
    photos.seed(
      aPhoto({
        id: 'photo-1',
        eventId: 'event-1',
        status: 'pending',
        author: { kind: 'guest', id: 'guest-lea' },
      }),
      aPhoto({
        id: 'photo-2',
        eventId: 'event-1',
        status: 'pending',
        createdAt: atPlus(MINUTE),
        author: { kind: 'guest', id: 'guest-lea' },
      }),
      aPhoto({
        id: 'photo-3',
        eventId: 'event-1',
        status: 'pending',
        createdAt: atPlus(2 * MINUTE),
        author: { kind: 'guest', id: 'guest-nils' },
      }),
    )
    const lookup = vi.spyOn(guests, 'findNamesByIds')

    const result = await pendingQueue()

    expect(result.ok && result.value.items.map((item) => item.authorName)).toEqual([
      'Léa',
      'Léa',
      'Nils',
    ])
    expect(lookup).toHaveBeenCalledTimes(1)
    const call = lookup.mock.calls[0]
    expect(call?.[0]).toBe(EVENT)
    // Distinct senders, not one entry per photo: a queue is many photos by few guests.
    expect([...(call?.[1] ?? [])].sort()).toEqual(['guest-lea', 'guest-nils'])
  })

  it('refuses a page size the console could not render', async () => {
    seedThreePending()

    const result = await getModerationQueue({
      eventId: EVENT,
      filter: 'pending',
      order: null,
      limit: 0,
      actor: moderator,
    })

    expect(!result.ok && result.error.code).toBe('moderation.limitInvalid')
  })

  it('never shows a photo from another event', async () => {
    photos.seed(
      aPhoto({ id: 'photo-1', eventId: 'event-1', status: 'pending' }),
      aPhoto({ id: 'photo-2', eventId: 'event-2', status: 'pending' }),
    )

    const result = await getModerationQueue({
      eventId: EVENT,
      filter: 'pending',
      order: null,
      limit: null,
      actor: moderator,
    })

    expect(result.ok && result.value.items.map((item) => item.id)).toEqual(['photo-1'])
  })

  it('never counts another event in the badge', async () => {
    photos.seed(aPhoto({ id: 'photo-2', eventId: 'event-2', status: 'pending' }))

    const result = await getModerationQueue({
      eventId: EVENT,
      filter: 'pending',
      order: null,
      limit: null,
      actor: moderator,
    })

    expect(result.ok && result.value.pendingCount).toBe(0)
  })

  it('refuses a guest actor', async () => {
    const result = await getModerationQueue({
      eventId: EVENT,
      filter: 'pending',
      order: null,
      limit: null,
      actor: guest,
    })

    expect(!result.ok && result.error.kind).toBe('forbidden')
  })

  it('refuses a signed-in user with no part in the event, as if it did not exist', async () => {
    const result = await getModerationQueue({
      eventId: EVENT,
      filter: 'pending',
      order: null,
      limit: null,
      actor: { kind: 'host', userId: asUserId('user-99') },
    })

    expect(!result.ok && result.error.code).toBe('event.notFound')
  })

  it('refuses a queue for an event that does not exist', async () => {
    const result = await getModerationQueue({
      eventId: asEventId('event-404'),
      filter: 'pending',
      order: null,
      limit: null,
      actor: moderator,
    })

    expect(!result.ok && result.error.code).toBe('event.notFound')
  })

  it('shows a moderator nothing of an event the operator took down, or of a suspended client (launch review S5)', async () => {
    photos.seed(aPhoto({ id: 'p1', eventId: 'event-1' }))
    await events.setTakenDown(EVENT, AT)
    const down = await pendingQueue()
    await events.setTakenDown(EVENT, null)
    const frozenEvents = new FakeEventRepository().seed(
      Event.restore({ ...anEvent({ id: 'event-1' }).toProps(), clientSuspendedAt: AT }),
    )
    const frozen = await makeGetModerationQueue({
      events: frozenEvents,
      photos,
      guests,
      memberships,
    })({ eventId: EVENT, filter: 'pending', order: null, limit: null, actor: moderator })

    expect(!down.ok && down.error.code).toBe('event.notFound')
    expect(!frozen.ok && frozen.error.code).toBe('client.suspended')
  })
})
