import { beforeEach, describe, expect, it } from 'vitest'
import { asEventId, asPhotoId, asUserId } from '../../../domain/shared/ids'
import { EMPTY_WALL_REMOTE } from '../../../domain/slideshow/wallRemote'
import { AT, aClient, aGuest, anEvent, aPhoto, atPlus } from '../../testing/builders'
import { FakeAuditLog } from '../../testing/fakeAuditLog'
import { FakeGuestRepository } from '../../testing/fakeGuestRepository'
import { FakeGuestbookRepository } from '../../testing/fakeGuestbookRepository'
import { FakeGuestbookVoiceRepository } from '../../testing/fakeGuestbookVoiceRepository'
import { FakeReactionRepository } from '../../testing/fakeReactionRepository'
import { makeEraseGuestContribution } from '../guests/eraseGuestContribution'
import { makeSetPhotoTakedown } from '../site/setPhotoTakedown'
import { CountingClientRepository } from '../../testing/countingClientRepository'
import { FakeClipJobRepository } from '../../testing/fakeClipJobRepository'
import { FakeClock } from '../../testing/fakeClock'
import { FakeEventRepository } from '../../testing/fakeEventRepository'
import { FakeMembershipRepository } from '../../testing/fakeMembershipRepository'
import { FakePhotoRepository } from '../../testing/fakePhotoRepository'
import { FakeWallRemoteRepository } from '../../testing/fakeWallRemoteRepository'
import { InMemoryMediaStore } from '../../testing/inMemoryMediaStore'
import { RecordingEventBus } from '../../testing/recordingEventBus'
import { makeApplyEventSchedules } from '../events/applyEventSchedules'
import { makeChangeEventStatus } from '../events/changeEventStatus'
import { makeModeratePhoto } from '../moderation/moderatePhoto'
import { makeModeratePhotosBulk } from '../moderation/moderatePhotosBulk'
import { makeDeletePhoto } from '../photos/deletePhoto'
import { asGuestId } from '../../../domain/shared/ids'
import { makeClearFeatured, makeEraseWallRemote } from './releaseWallRemote'

/**
 * What ends the remote control's hold (spec 40): the featuring stops when its photograph leaves
 * `published` or goes, and the whole state is erased when the event leaves `live`.
 */

const EVENT = asEventId('event-1')
const OWNER = asUserId('owner')
const P1 = asPhotoId('p-1')
const P2 = asPhotoId('p-2')
const FEATURED = {
  ...EMPTY_WALL_REMOTE,
  featured: { photoId: P1, untilMs: AT.getTime() + 600_000 },
}
const HOST = { kind: 'host', userId: OWNER } as const

describe('what ends the wall remote control’s hold', () => {
  let events: FakeEventRepository
  let photos: FakePhotoRepository
  let memberships: FakeMembershipRepository
  let wallRemote: FakeWallRemoteRepository
  let bus: RecordingEventBus
  let clock: FakeClock

  beforeEach(async () => {
    events = new FakeEventRepository()
    photos = new FakePhotoRepository()
    memberships = new FakeMembershipRepository()
    wallRemote = new FakeWallRemoteRepository()
    bus = new RecordingEventBus()
    clock = new FakeClock(AT)
    events.seed(anEvent({ id: 'event-1', ownerId: OWNER, status: 'live' }))
    await memberships.grant({ eventId: EVENT, userId: OWNER, role: 'owner', grantedAt: AT })
    photos.seed(
      aPhoto({ id: 'p-1', eventId: 'event-1', status: 'published' }),
      aPhoto({ id: 'p-2', eventId: 'event-1', status: 'published' }),
    )
    wallRemote.seed(EVENT, FEATURED)
  })

  const clearFeatured = () => makeClearFeatured({ wallRemote, bus, clock })
  const featuredNow = async () => (await wallRemote.find(EVENT)).featured
  const signals = () => bus.published.filter((e) => e.type === 'wall.remoteChanged')

  describe('clearFeatured', () => {
    it('ends the featuring of a named photograph and announces it', async () => {
      await clearFeatured()(EVENT, [P2, P1])

      expect(await featuredNow()).toBeNull()
      expect(signals()).toEqual([{ type: 'wall.remoteChanged', eventId: EVENT }])
    })

    it('does nothing, and announces nothing, for any other photograph', async () => {
      await clearFeatured()(EVENT, [P2])

      expect(await featuredNow()).not.toBeNull()
      expect(signals()).toEqual([])
    })
  })

  describe('a photograph that leaves published', () => {
    const moderate = () =>
      makeModeratePhoto({
        events,
        photos,
        memberships,
        bus,
        clock,
        clearFeatured: clearFeatured(),
      })

    it.each(['hide', 'reject'] as const)(
      'stops the featuring when it is %s, with the signal',
      async (decision) => {
        const result = await moderate()({ eventId: EVENT, photoId: P1, decision, actor: HOST })

        expect(result.ok).toBe(true)
        expect(await featuredNow()).toBeNull()
        expect(signals()).toHaveLength(1)
      },
    )

    it('does not bring the featuring back when the photograph is published again', async () => {
      await moderate()({ eventId: EVENT, photoId: P1, decision: 'hide', actor: HOST })

      await moderate()({ eventId: EVENT, photoId: P1, decision: 'publish', actor: HOST })

      expect(await featuredNow()).toBeNull()
    })

    it('leaves the featuring of another photograph alone, and a re-publish of the featured one too', async () => {
      await moderate()({ eventId: EVENT, photoId: P2, decision: 'hide', actor: HOST })
      await moderate()({ eventId: EVENT, photoId: P1, decision: 'publish', actor: HOST })

      expect(await featuredNow()).toMatchObject({ photoId: P1 })
    })

    it('stops it in a bulk decision, once for the batch', async () => {
      const bulk = makeModeratePhotosBulk({
        events,
        photos,
        memberships,
        bus,
        clock,
        clearFeatured: clearFeatured(),
      })

      await bulk({ eventId: EVENT, photoIds: [P2, P1], decision: 'reject', actor: HOST })

      expect(await featuredNow()).toBeNull()
      expect(signals()).toHaveLength(1)
    })

    it('does not touch the featuring when a bulk decision publishes', async () => {
      const bulk = makeModeratePhotosBulk({
        events,
        photos,
        memberships,
        bus,
        clock,
        clearFeatured: clearFeatured(),
      })

      await bulk({ eventId: EVENT, photoIds: [P1], decision: 'publish', actor: HOST })

      expect(await featuredNow()).not.toBeNull()
    })

    it('stops it when the photograph is deleted', async () => {
      const deletePhoto = makeDeletePhoto({
        events,
        photos,
        clips: new FakeClipJobRepository(),
        media: new InMemoryMediaStore(),
        bus,
        clock,
        clearFeatured: clearFeatured(),
      })

      const result = await deletePhoto({ eventId: EVENT, photoId: P1, actor: HOST })

      expect(result.ok).toBe(true)
      expect(await featuredNow()).toBeNull()
      expect(signals()).toHaveLength(1)
    })
  })

  describe('other doors out of published', () => {
    it('stops the featuring when the guest who took the photograph is erased', async () => {
      const guests = new FakeGuestRepository(photos)
      guests.seed(aGuest({ id: 'guest-lea', eventId: 'event-1' }))
      photos.seed(
        aPhoto({
          id: 'p-1',
          eventId: 'event-1',
          status: 'published',
          author: { kind: 'guest', id: 'guest-lea' },
        }),
      )
      const guestbook = new FakeGuestbookRepository()
      const erase = makeEraseGuestContribution({
        events,
        guests,
        photos,
        reactions: new FakeReactionRepository(),
        clips: new FakeClipJobRepository(),
        guestbook,
        voices: new FakeGuestbookVoiceRepository(guestbook),
        media: new InMemoryMediaStore(clock),
        bus,
        clock,
        clearFeatured: clearFeatured(),
      })

      const result = await erase({ eventId: EVENT, guestId: asGuestId('guest-lea') })

      expect(result.ok).toBe(true)
      expect(await featuredNow()).toBeNull()
    })

    it('stops it when the operator takes the photograph down, and not when it is put back', async () => {
      const operator = asUserId('operator')
      const takeDown = makeSetPhotoTakedown({
        photos,
        audit: new FakeAuditLog().withAccounts(operator),
        bus,
        clock,
        clearFeatured: clearFeatured(),
      })
      const act = (down: boolean) =>
        takeDown({
          photoId: P1,
          down,
          reason: 'Signalement reçu, retrait conservatoire',
          actor: { kind: 'operator', userId: operator },
        })

      await act(false)
      expect(await featuredNow()).not.toBeNull()
      await act(true)
      expect(await featuredNow()).toBeNull()
    })
  })

  describe('an event that leaves live', () => {
    const full = {
      pausedAtMs: AT.getTime(),
      featured: FEATURED.featured,
      qrHiddenUntilMs: AT.getTime() + 1000,
      moment: null,
    }
    const erase = () => makeEraseWallRemote({ wallRemote, bus })

    it('erases the whole state, and announces only when there was something to lift', async () => {
      wallRemote.seed(EVENT, full)

      await erase()(EVENT)
      await erase()(EVENT)

      expect(wallRemote.has(EVENT)).toBe(false)
      expect(signals()).toHaveLength(1)
    })

    it('announces a state with only a hidden QR card, and with only a pause', async () => {
      wallRemote.seed(EVENT, { ...EMPTY_WALL_REMOTE, qrHiddenUntilMs: 5 })
      await erase()(EVENT)
      wallRemote.seed(EVENT, { ...EMPTY_WALL_REMOTE, pausedAtMs: 5 })
      await erase()(EVENT)

      expect(signals()).toHaveLength(2)
    })

    it.each(['closed', 'archived'] as const)(
      'is erased when the owner moves the event to %s',
      async (status) => {
        wallRemote.seed(EVENT, full)
        const change = makeChangeEventStatus({
          events,
          clients: new CountingClientRepository(),
          memberships,
          bus,
          clock: new FakeClock(atPlus(3_600_000)),
          eraseWallRemote: erase(),
        })

        const result = await change({ eventId: EVENT, actorId: OWNER, status })

        expect(result.ok).toBe(true)
        expect(wallRemote.has(EVENT)).toBe(false)
      },
    )

    it('is erased when the client’s live window runs out', async () => {
      wallRemote.seed(EVENT, full)
      const clients = new CountingClientRepository()
      const clientEvents = new FakeEventRepository({ clients })
      clients.seed(aClient({ id: 'client-1', ceilings: { maxLiveDays: 3 } }))
      clientEvents.seed(
        anEvent({
          id: 'event-1',
          ownerId: OWNER,
          status: 'live',
          clientId: 'client-1',
          openedAt: atPlus(0),
        }),
      )
      const sweep = makeApplyEventSchedules({
        events: clientEvents,
        clients,
        bus,
        clock: new FakeClock(atPlus(3 * 86_400_000)),
        eraseWallRemote: erase(),
      })

      const report = await sweep()

      expect(report.autoClosed).toEqual([EVENT])
      expect(wallRemote.has(EVENT)).toBe(false)
    })

    it('is kept when the status does not leave live', async () => {
      wallRemote.seed(EVENT, full)
      const change = makeChangeEventStatus({
        events,
        clients: new CountingClientRepository(),
        memberships,
        bus,
        clock,
        eraseWallRemote: erase(),
      })

      await change({ eventId: EVENT, actorId: OWNER, status: 'live' })

      expect(wallRemote.has(EVENT)).toBe(true)
    })

    it('is erased when the schedule closes the event', async () => {
      wallRemote.seed(EVENT, full)
      events.seed(
        anEvent({ id: 'event-1', ownerId: OWNER, status: 'live', scheduledCloseAt: atPlus(1000) }),
      )
      const sweep = makeApplyEventSchedules({
        events,
        clients: new CountingClientRepository(),
        bus,
        clock: new FakeClock(atPlus(2000)),
        eraseWallRemote: erase(),
      })

      const report = await sweep()

      expect(report.closed).toEqual([EVENT])
      expect(wallRemote.has(EVENT)).toBe(false)
    })
  })
})
