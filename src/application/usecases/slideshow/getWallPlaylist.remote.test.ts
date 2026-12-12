import { beforeEach, describe, expect, it } from 'vitest'
import type { EventStatus } from '../../../domain/events/eventStatus'
import { DEFAULT_EVENT_THEME } from '../../../domain/events/eventTheme'
import { asEventId, asPhotoId } from '../../../domain/shared/ids'
import { EMPTY_WALL_REMOTE, type WallRemoteState } from '../../../domain/slideshow/wallRemote'
import { AT, anEvent, aPhoto, atPlus } from '../../testing/builders'
import { FakeAnnouncementRepository } from '../../testing/fakeAnnouncementRepository'
import { FakeChallengeRepository } from '../../testing/fakeChallengeRepository'
import { FakeClock } from '../../testing/fakeClock'
import { FakeEventRepository } from '../../testing/fakeEventRepository'
import { FakeGuestbookRepository } from '../../testing/fakeGuestbookRepository'
import { FakeGuestRepository } from '../../testing/fakeGuestRepository'
import { FakeMissionRepository } from '../../testing/fakeMissionRepository'
import { FakePhotoRepository } from '../../testing/fakePhotoRepository'
import { FakeWallRemoteRepository } from '../../testing/fakeWallRemoteRepository'
import { makeGetWallPlaylist } from './getWallPlaylist'

/**
 * What the wall is told of the remote control (spec 40, 2.3 and 6): the state at the server's clock,
 * and a featured photograph only if it is in the playlist that very read returns.
 */

const EVENT = asEventId('event-1')
const HOUR = 3_600_000

describe('getWallPlaylist: the remote control', () => {
  let events: FakeEventRepository
  let photos: FakePhotoRepository
  let wallRemote: FakeWallRemoteRepository
  let clock: FakeClock
  let wall: ReturnType<typeof makeGetWallPlaylist>

  beforeEach(() => {
    events = new FakeEventRepository()
    photos = new FakePhotoRepository()
    wallRemote = new FakeWallRemoteRepository()
    clock = new FakeClock(AT)
    wall = makeGetWallPlaylist({
      events,
      photos,
      guests: new FakeGuestRepository(),
      missions: new FakeMissionRepository(photos),
      guestbook: new FakeGuestbookRepository(),
      challenges: new FakeChallengeRepository(photos),
      announcements: new FakeAnnouncementRepository(),
      wallRemote,
      clock,
    })
    photos.seed(
      aPhoto({ id: 'p-1', eventId: 'event-1', status: 'published', createdAt: atPlus(1) }),
      aPhoto({ id: 'p-hidden', eventId: 'event-1', status: 'hidden', createdAt: atPlus(2) }),
      aPhoto({
        id: 'p-test',
        eventId: 'event-1',
        status: 'published',
        isTest: true,
        createdAt: atPlus(3),
      }),
    )
  })

  const open = (status: EventStatus = 'live', settings = {}): void => {
    events.seed(anEvent({ id: 'event-1', slug: 'camille-et-sacha', status, settings }))
  }

  const remoteOf = async (windowSize: number | null = null) => {
    const result = await wall({
      slug: anEvent({ slug: 'camille-et-sacha' }).slug,
      layout: null,
      slideIntervalMs: null,
      windowSize,
    })
    if (!result.ok) throw new Error(result.error.code)
    return result.value.remote
  }

  const featured = (id: string, untilMs = AT.getTime() + 30_000): WallRemoteState => ({
    ...EMPTY_WALL_REMOTE,
    featured: { photoId: asPhotoId(id), untilMs },
  })

  it('says nothing is held for an event that has no row', async () => {
    open()
    expect(await remoteOf()).toEqual({
      paused: false,
      featured: null,
      qrHidden: false,
      moment: null,
    })
  })

  it('serves the host moment while it plays, and none once over or once the host switched moments off', async () => {
    const moment = {
      kind: 'maries' as const,
      startedAtMs: AT.getTime(),
      untilMs: AT.getTime() + 18_000,
    }
    const noces = { ...DEFAULT_EVENT_THEME, ambiance: 'noces' as const }
    open('live', { theme: noces })
    wallRemote.seed(EVENT, { ...EMPTY_WALL_REMOTE, moment })
    expect((await remoteOf()).moment).toEqual(moment)

    clock.advance(18_000)
    expect((await remoteOf()).moment).toBeNull()

    events.seed(
      anEvent({
        id: 'event-2',
        slug: 'muted',
        joinCode: 'B4N9PT',
        settings: { theme: noces, wall: { momentEnabled: false } },
      }),
    )
    wallRemote.seed(asEventId('event-2'), {
      ...EMPTY_WALL_REMOTE,
      moment: { ...moment, untilMs: clock.now().getTime() + 5000 },
    })
    const muted = await wall({
      slug: anEvent({ slug: 'muted' }).slug,
      layout: null,
      slideIntervalMs: null,
      windowSize: null,
    })
    expect(muted.ok && muted.value.remote.moment).toBeNull()
  })

  it('serves no host moment of another ambiance than the one the event wears', async () => {
    // « Vive les mariés » stored, then the host switched the ambiance from Noces to Cabaret.
    open('live', { theme: { ...DEFAULT_EVENT_THEME, ambiance: 'cabaret' } })
    wallRemote.seed(EVENT, {
      ...EMPTY_WALL_REMOTE,
      moment: { kind: 'maries', startedAtMs: AT.getTime(), untilMs: AT.getTime() + 18_000 },
    })
    expect((await remoteOf()).moment).toBeNull()
  })

  it('serves the pause and the hidden QR card with their deadline', async () => {
    open()
    wallRemote.seed(EVENT, {
      pausedAtMs: AT.getTime(),
      featured: null,
      qrHiddenUntilMs: AT.getTime() + 1000,
      moment: null,
    })

    expect(await remoteOf()).toEqual({
      paused: true,
      pausedSinceMs: AT.getTime(),
      featured: null,
      qrHidden: true,
      qrHiddenUntilMs: AT.getTime() + 1000,
      moment: null,
    })
  })

  it('serves a featured photograph that is in the playlist, until its deadline, judged on the read’s clock', async () => {
    open()
    wallRemote.seed(EVENT, featured('p-1'))

    expect((await remoteOf()).featured).toEqual({ photoId: 'p-1', untilMs: AT.getTime() + 30_000 })
    clock.advance(30_000)
    expect((await remoteOf()).featured).toBeNull()
  })

  it.each(['p-hidden', 'p-test', 'p-ghost'])(
    'drops a featured photograph that is not in the playlist: %s',
    async (id) => {
      open()
      wallRemote.seed(EVENT, featured(id))

      expect((await remoteOf()).featured).toBeNull()
    },
  )

  it('drops it when the reveal is moved back, and serves it once revealed', async () => {
    open('live', { reveal: { enabled: true, at: new Date(AT.getTime() + HOUR) } })
    wallRemote.seed(EVENT, featured('p-1', AT.getTime() + 2 * HOUR))

    expect((await remoteOf()).featured).toBeNull()
    clock.advance(HOUR)
    expect((await remoteOf()).featured).not.toBeNull()
  })

  it('drops it when the photograph falls outside the window of the playlist this read returns', async () => {
    open()
    photos.seed(
      aPhoto({ id: 'p-new', eventId: 'event-1', status: 'published', createdAt: atPlus(10) }),
    )
    wallRemote.seed(EVENT, featured('p-1'))

    expect((await remoteOf(1)).featured).toBeNull()
    expect((await remoteOf(5)).featured).not.toBeNull()
  })

  it('ignores everything for a closed event: its wall is a keepsake', async () => {
    open('closed')
    wallRemote.seed(EVENT, {
      ...featured('p-1'),
      pausedAtMs: AT.getTime(),
      qrHiddenUntilMs: AT.getTime() + 1000,
      moment: null,
    })

    expect(await remoteOf()).toEqual({
      paused: false,
      featured: null,
      qrHidden: false,
      moment: null,
    })
  })
})
