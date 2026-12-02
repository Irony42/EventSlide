import { beforeEach, describe, expect, it } from 'vitest'
import { makeGetWallPlaylist, type GetWallPlaylist } from './getWallPlaylist'
import type { EventStatus } from '../../../domain/events/eventStatus'
import { asEventId } from '../../../domain/shared/ids'
import { AT, aPhoto, anEvent } from '../../testing/builders'
import { FakeAnnouncementRepository } from '../../testing/fakeAnnouncementRepository'
import { FakeWallRemoteRepository } from '../../testing/fakeWallRemoteRepository'
import { FakeChallengeRepository } from '../../testing/fakeChallengeRepository'
import { FakeClock } from '../../testing/fakeClock'
import { FakeEventRepository } from '../../testing/fakeEventRepository'
import { FakeGuestbookRepository } from '../../testing/fakeGuestbookRepository'
import { FakeGuestRepository } from '../../testing/fakeGuestRepository'
import { FakeMissionRepository } from '../../testing/fakeMissionRepository'
import { FakePhotoRepository } from '../../testing/fakePhotoRepository'
import { FakePreparationRepository } from '../../testing/fakePreparationRepository'

const EVENT = asEventId('event-1')
const MINUTE = 60_000
const SLUG = anEvent({ slug: 'camille-et-sacha' }).slug

/**
 * Who reads the wall, and what the rehearsal's photograph does to it (spec 38): the default is a guest's feed,
 * which never sees the rehearsal; a draft is served to the room only while a rehearsal is open; and the
 * rehearsal's photograph, alone, bypasses the reveal gate.
 */
describe('getWallPlaylist: the rehearsal', () => {
  let events: FakeEventRepository
  let photos: FakePhotoRepository
  let preparation: FakePreparationRepository
  let getWallPlaylist: GetWallPlaylist

  beforeEach(() => {
    events = new FakeEventRepository()
    photos = new FakePhotoRepository()
    preparation = new FakePreparationRepository().withEvents(EVENT)
    getWallPlaylist = makeGetWallPlaylist({
      events,
      photos,
      guests: new FakeGuestRepository(),
      missions: new FakeMissionRepository(photos),
      guestbook: new FakeGuestbookRepository(),
      challenges: new FakeChallengeRepository(photos),
      announcements: new FakeAnnouncementRepository(),
      wallRemote: new FakeWallRemoteRepository(),
      clock: new FakeClock(AT),
      preparation,
    })
  })

  const ask = (audience?: 'room' | 'guests') =>
    getWallPlaylist({
      slug: SLUG,
      layout: null,
      slideIntervalMs: null,
      windowSize: null,
      ...(audience === undefined ? {} : { audience }),
    })

  const seed = (status: EventStatus, settings = {}) => {
    events.seed(anEvent({ id: 'event-1', slug: 'camille-et-sacha', status, settings }))
    photos.seed(
      aPhoto({ id: 'real', eventId: 'event-1', status: 'published' }),
      aPhoto({ id: 'test', eventId: 'event-1', status: 'published', isTest: true }),
    )
  }
  const openRehearsal = (minutes: number) =>
    preparation.startTestSession(EVENT, 'digest', new Date(AT.getTime() + minutes * MINUTE))

  it('excludes the rehearsal’s photograph when nobody says who reads: the default is a guest’s feed', async () => {
    seed('live')

    const result = await ask()

    expect(result.ok && result.value.playlist.items).toEqual(['real'])
  })

  it('shows it to the room, which asks for it by name', async () => {
    seed('live')

    const result = await ask('room')

    expect(result.ok && [...result.value.playlist.items].sort()).toEqual(['real', 'test'])
  })

  it('does not serve a draft to the room with no rehearsal open: the answer of an unknown event', async () => {
    seed('draft')

    const result = await ask('room')

    expect(!result.ok && result.error.code).toBe('event.notFound')
  })

  it('does not serve it once the rehearsal has expired', async () => {
    seed('draft')
    await openRehearsal(0)

    const result = await ask('room')

    expect(!result.ok && result.error.code).toBe('event.notFound')
  })

  it('serves it in preparation mode while a rehearsal is open: the rehearsal’s photograph alone', async () => {
    seed('draft')
    await openRehearsal(20)

    const result = await ask('room')

    expect(result.ok && [result.value.preparation, result.value.playlist.items]).toEqual([
      true,
      ['test'],
    ])
  })

  it('never serves a draft to a guest’s feed, even with a rehearsal open', async () => {
    seed('draft')
    await openRehearsal(20)

    const result = await ask('guests')

    expect(!result.ok && result.error.code).toBe('event.notFound')
  })

  it('shows the rehearsal’s photograph before a disposable-camera reveal, and nobody else’s', async () => {
    seed('live', { reveal: { enabled: true, at: new Date(AT.getTime() + 60 * MINUTE) } })

    const result = await ask('room')

    expect(result.ok && result.value.playlist.items).toEqual(['test'])
  })

  it('still shows no one the real photographs before the reveal, a guest’s feed included', async () => {
    seed('live', { reveal: { enabled: true, at: new Date(AT.getTime() + 60 * MINUTE) } })

    const result = await ask('guests')

    expect(result.ok && result.value.playlist.items).toEqual([])
  })
})
