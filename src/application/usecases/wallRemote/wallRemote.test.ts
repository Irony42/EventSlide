import { beforeEach, describe, expect, it } from 'vitest'
import { asEventId, asPhotoId, asUserId } from '../../../domain/shared/ids'
import { AT, anEvent, aPhoto } from '../../testing/builders'
import { FakeClock } from '../../testing/fakeClock'
import { FakeEventRepository } from '../../testing/fakeEventRepository'
import { FakeMembershipRepository } from '../../testing/fakeMembershipRepository'
import { FakePhotoRepository } from '../../testing/fakePhotoRepository'
import { FakeWallScreens } from '../../testing/fakeWallScreens'
import { FakeWallRemoteRepository } from '../../testing/fakeWallRemoteRepository'
import { RecordingEventBus } from '../../testing/recordingEventBus'
import { makeWallRemoteCommands } from './changeWallRemote'
import { makeGetWallRemote } from './getWallRemote'

/**
 * The wall remote control's use cases (spec 40), over fakes: who may, when, which photograph, and what
 * is announced. The rules of the state itself are `wallRemote.test.ts` in the domain.
 */

const LIVE = asEventId('evt-live')
const DRAFT = asEventId('evt-draft')
const CLOSED = asEventId('evt-closed')
const OWNER = asUserId('owner')
const MODERATOR = asUserId('moderator')
const STRANGER = asUserId('stranger')
const SECOND = 1000
const P1 = asPhotoId('p-1')

describe('the wall remote control use cases', () => {
  let events: FakeEventRepository
  let photos: FakePhotoRepository
  let memberships: FakeMembershipRepository
  let wallRemote: FakeWallRemoteRepository
  let screens: FakeWallScreens
  let bus: RecordingEventBus
  let clock: FakeClock
  let remote: ReturnType<typeof makeWallRemoteCommands>
  let read: ReturnType<typeof makeGetWallRemote>

  beforeEach(async () => {
    events = new FakeEventRepository()
    photos = new FakePhotoRepository()
    memberships = new FakeMembershipRepository()
    wallRemote = new FakeWallRemoteRepository()
    screens = new FakeWallScreens()
    bus = new RecordingEventBus()
    clock = new FakeClock(AT)
    events.seed(
      anEvent({ id: LIVE, ownerId: OWNER, slug: 'live', joinCode: 'H7K2QM', status: 'live' }),
      anEvent({ id: DRAFT, ownerId: OWNER, slug: 'draft', joinCode: 'B4N9PT', status: 'draft' }),
      anEvent({ id: CLOSED, ownerId: OWNER, slug: 'closed', joinCode: 'C5M8QR', status: 'closed' }),
    )
    for (const eventId of [LIVE, DRAFT, CLOSED]) {
      await memberships.grant({ eventId, userId: OWNER, role: 'owner', grantedAt: AT })
    }
    await memberships.grant({ eventId: LIVE, userId: MODERATOR, role: 'moderator', grantedAt: AT })
    photos.seed(
      aPhoto({ id: 'p-1', eventId: 'evt-live', status: 'published' }),
      aPhoto({ id: 'p-pending', eventId: 'evt-live', status: 'pending' }),
      aPhoto({ id: 'p-test', eventId: 'evt-live', status: 'published', isTest: true }),
      aPhoto({ id: 'p-other', eventId: 'evt-draft', status: 'published' }),
    )
    const deps = { events, photos, memberships, wallRemote, screens, bus, clock }
    remote = makeWallRemoteCommands(deps)
    read = makeGetWallRemote(deps)
  })

  const as = (actorId = MODERATOR, eventId = LIVE) => ({ eventId, actorId })

  describe('who may and when', () => {
    it('lets a moderator and the owner give every order, and read the state', async () => {
      for (const actorId of [MODERATOR, OWNER]) {
        expect((await remote.pauseWall(as(actorId))).ok).toBe(true)
        expect((await remote.resumeWall(as(actorId))).ok).toBe(true)
        expect((await remote.hideQr(as(actorId))).ok).toBe(true)
        expect((await remote.showQr(as(actorId))).ok).toBe(true)
        expect((await remote.unfeaturePhoto(as(actorId))).ok).toBe(true)
        expect((await remote.featurePhoto({ ...as(actorId), photoId: P1, seconds: 30 })).ok).toBe(
          true,
        )
        expect((await read(as(actorId))).ok).toBe(true)
      }
    })

    it('tells a stranger the event does not exist, for every order, and changes nothing', async () => {
      const results = [
        await remote.pauseWall(as(STRANGER)),
        await remote.resumeWall(as(STRANGER)),
        await remote.hideQr(as(STRANGER)),
        await remote.showQr(as(STRANGER)),
        await remote.unfeaturePhoto(as(STRANGER)),
        await remote.featurePhoto({ ...as(STRANGER), photoId: P1, seconds: 30 }),
        await read(as(STRANGER)),
      ]
      expect(results.map((r) => !r.ok && r.error.code)).toEqual(Array(7).fill('event.notFound'))
      expect(wallRemote.has(LIVE)).toBe(false)
      expect(bus.published).toEqual([])
    })

    it('answers an unknown event event.notFound', async () => {
      const result = await remote.pauseWall(as(OWNER, asEventId('ghost')))
      expect(!result.ok && result.error.code).toBe('event.notFound')
    })

    it('refuses a draft and a closed event with 409 wallRemote.eventNotOpen, the status in the details', async () => {
      for (const eventId of [DRAFT, CLOSED]) {
        const paused = await remote.pauseWall(as(OWNER, eventId))
        expect(!paused.ok && paused.error.code).toBe('wallRemote.eventNotOpen')
        expect(!paused.ok && paused.error.kind).toBe('conflict')
        const got = await read(as(OWNER, eventId))
        expect(!got.ok && got.error.code).toBe('wallRemote.eventNotOpen')
        expect(wallRemote.has(eventId)).toBe(false)
      }
    })
  })

  describe('the screens (spec 40, 2.8)', () => {
    const OTHER = asEventId('evt-other')

    it('says how many walls of this event are open, in the read and in every order', async () => {
      screens.set(LIVE, 2)
      screens.set(OTHER, 7)

      const answers = [
        await read(as()),
        await remote.pauseWall(as()),
        await remote.resumeWall(as()),
        await remote.hideQr(as()),
        await remote.showQr(as()),
        await remote.unfeaturePhoto(as()),
        await remote.featurePhoto({ ...as(), photoId: P1, seconds: 30 }),
      ]

      expect(answers.map((a) => a.ok && a.value.screens)).toEqual(Array(7).fill(2))
    })

    it('says zero when no wall is open', async () => {
      const result = await read(as())
      expect(result.ok && result.value.screens).toBe(0)
    })
  })

  describe('the pause', () => {
    it('pauses every wall, says since when, and announces', async () => {
      const result = await remote.pauseWall(as())

      expect(result.ok && result.value.view).toMatchObject({
        paused: true,
        pausedSinceMs: AT.getTime(),
      })
      expect(result.ok && result.value.serverNowMs).toBe(AT.getTime())
      expect(bus.published).toEqual([{ type: 'wall.remoteChanged', eventId: LIVE }])
    })

    it('is idempotent: a second pause keeps the first start and announces nothing', async () => {
      await remote.pauseWall(as())
      clock.advance(60 * SECOND)

      const again = await remote.pauseWall(as(OWNER))

      expect(again.ok && again.value.view.pausedSinceMs).toBe(AT.getTime())
      expect(bus.published).toHaveLength(1)
    })

    it('holds for an hour, then resumes only on resume, announcing the change', async () => {
      await remote.pauseWall(as())
      clock.advance(3600 * SECOND)
      const later = await read(as())
      expect(later.ok && later.value.view.paused).toBe(true)

      const resumed = await remote.resumeWall(as())

      expect(resumed.ok && resumed.value.view.paused).toBe(false)
      expect(bus.published).toHaveLength(2)
      const noop = await remote.resumeWall(as())
      expect(noop.ok && noop.value.view.paused).toBe(false)
      expect(bus.published).toHaveLength(2)
    })
  })

  describe('the featured photograph', () => {
    it('puts a published photograph on the wall for the seconds asked, and announces', async () => {
      const result = await remote.featurePhoto({ ...as(), photoId: P1, seconds: 30 })

      expect(result.ok && result.value.view.featured).toEqual({
        photoId: P1,
        untilMs: AT.getTime() + 30 * SECOND,
      })
      expect(bus.published).toEqual([{ type: 'wall.remoteChanged', eventId: LIVE }])
    })

    it('is over at its deadline, as read back', async () => {
      await remote.featurePhoto({ ...as(), photoId: P1, seconds: 15 })
      clock.advance(15 * SECOND)

      const result = await read(as())

      expect(result.ok && result.value.view.featured).toBeNull()
    })

    it('refuses a duration outside 15, 30, 60 and 600 with 400 wallRemote.durationInvalid', async () => {
      const result = await remote.featurePhoto({ ...as(), photoId: P1, seconds: 45 })

      expect(!result.ok && result.error.code).toBe('wallRemote.durationInvalid')
      expect(!result.ok && result.error.kind).toBe('invalid')
      expect(bus.published).toEqual([])
    })

    it('refuses what is not on the wall with 409 wallRemote.notOnWall: pending, a rehearsal photograph, another event, an unknown id', async () => {
      for (const id of ['p-pending', 'p-test', 'p-other', 'p-ghost']) {
        const result = await remote.featurePhoto({ ...as(), photoId: asPhotoId(id), seconds: 30 })
        expect(!result.ok && result.error.code, id).toBe('wallRemote.notOnWall')
        expect(!result.ok && result.error.kind, id).toBe('conflict')
      }
      expect(wallRemote.has(LIVE)).toBe(false)
      expect(bus.published).toEqual([])
    })

    it('refuses a photograph before the reveal of a disposable-camera evening, and accepts it after', async () => {
      const reveal = new Date(AT.getTime() + 3600 * SECOND)
      events.seed(
        anEvent({
          id: LIVE,
          ownerId: OWNER,
          slug: 'live',
          joinCode: 'H7K2QM',
          status: 'live',
          settings: { reveal: { enabled: true, at: reveal } },
        }),
      )

      const before = await remote.featurePhoto({ ...as(), photoId: P1, seconds: 30 })
      clock.advance(3600 * SECOND)
      const after = await remote.featurePhoto({ ...as(), photoId: P1, seconds: 30 })

      expect(!before.ok && before.error.code).toBe('wallRemote.notOnWall')
      expect(after.ok).toBe(true)
    })

    it('refuses a photograph older than the 200 newest the wall serves, and accepts one inside', async () => {
      for (let i = 0; i < 200; i += 1) {
        photos.seed(
          aPhoto({
            id: `n-${i}`,
            eventId: 'evt-live',
            status: 'published',
            createdAt: new Date(AT.getTime() + (i + 1) * 1000),
          }),
        )
      }

      const old = await remote.featurePhoto({ ...as(), photoId: P1, seconds: 30 })
      const recent = await remote.featurePhoto({ ...as(), photoId: asPhotoId('n-0'), seconds: 30 })

      expect(!old.ok && old.error.code).toBe('wallRemote.notOnWall')
      expect(recent.ok).toBe(true)
    })

    it('replaces the photograph featured before: one at a time', async () => {
      photos.seed(aPhoto({ id: 'p-2', eventId: 'evt-live', status: 'published' }))
      await remote.featurePhoto({ ...as(), photoId: P1, seconds: 30 })

      const result = await remote.featurePhoto({ ...as(), photoId: asPhotoId('p-2'), seconds: 15 })

      expect(result.ok && result.value.view.featured?.photoId).toBe('p-2')
    })

    it('takes it off at once, and says nothing when there was none', async () => {
      await remote.featurePhoto({ ...as(), photoId: P1, seconds: 600 })

      const off = await remote.unfeaturePhoto(as())
      const noop = await remote.unfeaturePhoto(as())

      expect(off.ok && off.value.view.featured).toBeNull()
      expect(noop.ok).toBe(true)
      expect(bus.published).toHaveLength(2)
    })

    it('reads back no featuring once its photograph is no longer published', async () => {
      await remote.featurePhoto({ ...as(), photoId: P1, seconds: 600 })
      const stored = await photos.findById(LIVE, P1)
      if (stored === null) throw new Error('fixture')
      photos.seed(aPhoto({ id: 'p-1', eventId: 'evt-live', status: 'hidden' }))

      const result = await read(as())

      expect(result.ok && result.value.view.featured).toBeNull()
    })
  })

  describe('the QR card', () => {
    it('hides it for ten minutes and shows it again, announcing each change', async () => {
      const hidden = await remote.hideQr(as())
      expect(hidden.ok && hidden.value.view).toMatchObject({
        qrHidden: true,
        qrHiddenUntilMs: AT.getTime() + 600 * SECOND,
      })

      const shown = await remote.showQr(as())
      expect(shown.ok && shown.value.view.qrHidden).toBe(false)
      expect(bus.published).toHaveLength(2)
    })

    it('is idempotent while hidden: no second signal, the ten minutes are not extended', async () => {
      await remote.hideQr(as())
      clock.advance(60 * SECOND)

      const again = await remote.hideQr(as())

      expect(again.ok && again.value.view.qrHiddenUntilMs).toBe(AT.getTime() + 600 * SECOND)
      expect(bus.published).toHaveLength(1)
    })
  })
})
