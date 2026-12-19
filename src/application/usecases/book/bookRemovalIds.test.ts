import { beforeEach, describe, expect, it } from 'vitest'
import { asEventId, asGuestId, asPhotoId, asUserId } from '../../../domain/shared/ids'
import { AT, aGuest, aPhoto, anEvent, atPlus } from '../../testing/builders'
import { FakeAuditLog } from '../../testing/fakeAuditLog'
import { FakeClipJobRepository } from '../../testing/fakeClipJobRepository'
import { FakeClock } from '../../testing/fakeClock'
import { FakeEventRepository } from '../../testing/fakeEventRepository'
import { FakeGuestbookRepository } from '../../testing/fakeGuestbookRepository'
import { FakeGuestbookVoiceRepository } from '../../testing/fakeGuestbookVoiceRepository'
import { FakeGuestRepository } from '../../testing/fakeGuestRepository'
import { FakeMembershipRepository } from '../../testing/fakeMembershipRepository'
import { FakePhotoRepository } from '../../testing/fakePhotoRepository'
import { FakeReactionRepository } from '../../testing/fakeReactionRepository'
import { InMemoryMediaStore } from '../../testing/inMemoryMediaStore'
import { RecordingEventBus } from '../../testing/recordingEventBus'
import { makeEraseGuestContribution } from '../guests/eraseGuestContribution'
import { makeModeratePhoto } from '../moderation/moderatePhoto'
import { makeModeratePhotosBulk } from '../moderation/moderatePhotosBulk'
import { makeDeletePhoto } from '../photos/deletePhoto'
import { makeSetPhotoCaption } from '../photos/setPhotoCaption'
import { makeSetPhotoTakedown } from '../site/setPhotoTakedown'
import type { InvalidateBook } from './invalidateAlbumBook'

/**
 * Every photo removal path tells the hook which photographs left (spec 47, 4.5), so the draft is
 * repaired from ids instead of a re-read. A photograph that was never in the book is not named.
 */

const EVENT = asEventId('event-1')
const HOST = asUserId('user-host')
const LEA = asGuestId('guest-lea')
const hostActor = { kind: 'host', userId: HOST } as const

type Call = Parameters<InvalidateBook>

describe('the photographs a removal path names to the book hook', () => {
  let events: FakeEventRepository
  let photos: FakePhotoRepository
  let media: InMemoryMediaStore
  let bus: RecordingEventBus
  let clock: FakeClock
  let guests: FakeGuestRepository
  let memberships: FakeMembershipRepository
  let calls: Call[]
  const invalidateBook: InvalidateBook = async (...call) => {
    calls.push(call)
  }

  beforeEach(() => {
    calls = []
    events = new FakeEventRepository().seed(anEvent({ id: 'event-1' }))
    photos = new FakePhotoRepository()
    media = new InMemoryMediaStore()
    bus = new RecordingEventBus()
    clock = new FakeClock(atPlus(60_000))
    guests = new FakeGuestRepository()
    memberships = new FakeMembershipRepository()
    memberships.seed({ eventId: EVENT, userId: HOST, role: 'moderator', grantedAt: AT })
    guests.seed(aGuest({ id: 'guest-lea', eventId: 'event-1', displayName: 'Léa' }))
    const byLea = { kind: 'guest', id: LEA } as const
    photos.seed(
      aPhoto({ id: 'lea-1', eventId: 'event-1', status: 'published', author: byLea }),
      aPhoto({ id: 'lea-2', eventId: 'event-1', status: 'published', author: byLea }),
      aPhoto({ id: 'lea-wait', eventId: 'event-1', status: 'pending', author: byLea }),
      aPhoto({ id: 'wait', eventId: 'event-1', status: 'pending' }),
    )
  })

  it('deletePhoto names the photograph', async () => {
    await makeDeletePhoto({
      events,
      photos,
      clips: new FakeClipJobRepository(),
      media,
      bus,
      clock,
      invalidateBook,
    })({ eventId: EVENT, photoId: asPhotoId('lea-1'), actor: hostActor })

    expect(calls).toEqual([[EVENT, 'photoRemoved', { photoIds: ['lea-1'] }]])
  })

  it('moderatePhoto names the photograph that left', async () => {
    await makeModeratePhoto({ events, photos, memberships, bus, clock, invalidateBook })({
      eventId: EVENT,
      photoId: asPhotoId('lea-1'),
      decision: 'hide',
      actor: hostActor,
    })

    expect(calls).toEqual([[EVENT, 'photoRemoved', { photoIds: ['lea-1'] }]])
  })

  it('moderatePhotosBulk names only the photographs that were in the book', async () => {
    await makeModeratePhotosBulk({ events, photos, memberships, bus, clock, invalidateBook })({
      eventId: EVENT,
      photoIds: ['lea-2', 'wait', 'lea-1'].map(asPhotoId),
      decision: 'reject',
      actor: hostActor,
    })

    expect(calls).toHaveLength(1)
    expect(calls[0]?.[2]?.photoIds).toEqual(['lea-2', 'lea-1'])
  })

  it('setPhotoTakedown names the photograph, once, when taking it down', async () => {
    const audit = new FakeAuditLog().withAccounts(asUserId('user-operator'))
    const act = (down: boolean) =>
      makeSetPhotoTakedown({ photos, audit, bus, clock, invalidateBook })({
        photoId: asPhotoId('lea-2'),
        down,
        reason: 'Signalement reçu, retrait conservatoire',
        actor: { kind: 'operator', userId: asUserId('user-operator') },
      })

    await act(true)
    await act(false)

    expect(calls).toEqual([[EVENT, 'photoRemoved', { photoIds: ['lea-2'] }]])
  })

  it('eraseGuestContribution names the guest’s photographs that were in the book (authoredBy)', async () => {
    await makeEraseGuestContribution({
      events,
      guests,
      photos,
      reactions: new FakeReactionRepository(),
      clips: new FakeClipJobRepository(),
      guestbook: new FakeGuestbookRepository(),
      voices: new FakeGuestbookVoiceRepository(new FakeGuestbookRepository()),
      media,
      bus,
      clock,
      invalidateBook,
    })({ eventId: EVENT, guestId: LEA })

    const photoCalls = calls.filter(([, reason]) => reason === 'photoRemoved')
    expect(photoCalls).toHaveLength(1)
    expect([...(photoCalls[0]?.[2]?.photoIds ?? [])].sort()).toEqual(['lea-1', 'lea-2'])
  })

  it('a caption edit names nothing', async () => {
    await makeSetPhotoCaption({ events, photos, bus, clock, invalidateBook })({
      eventId: EVENT,
      photoId: asPhotoId('lea-1'),
      actor: { ...hostActor, role: 'moderator' },
      caption: 'Autre légende',
    })

    expect(calls).toEqual([[EVENT, 'captionChanged']])
  })
})
