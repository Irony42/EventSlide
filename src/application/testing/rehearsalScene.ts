import { anEvent, AT, aGuest, aPhoto, aUser, type EventInput } from './builders'
import { FakeClock } from './fakeClock'
import { FakeEventRepository } from './fakeEventRepository'
import { FakeGuestRepository } from './fakeGuestRepository'
import { FakeMembershipRepository } from './fakeMembershipRepository'
import { FakePhotoRepository } from './fakePhotoRepository'
import { FakePreparationRepository } from './fakePreparationRepository'
import { FakeSecretTokens } from './fakeSecretTokens'
import { FakeUserRepository } from './fakeUserRepository'
import { InMemoryMediaStore } from './inMemoryMediaStore'
import { RecordingEventBus } from './recordingEventBus'
import { makeEndTestSession } from '../usecases/preparation/endTestSession'
import { makeEraseTestSession } from '../usecases/preparation/eraseTestSession'
import { makeStartTestSession } from '../usecases/preparation/startTestSession'
import { makeSweepTestSessions } from '../usecases/preparation/sweepTestSessions'
import { ContentHash } from '../../domain/photos/contentHash'
import { asEventId, asUserId } from '../../domain/shared/ids'

/**
 * The rehearsal's world over fakes (spec 38): one event with its owner, a moderator and a stranger, the
 * stores a rehearsal writes to, and the use cases that end one. For the tests that read like a scenario:
 * a rehearsal's photograph and guest are seeded by `seedRehearsal`, and what an erasure leaves is read
 * by `holdings`.
 */

export const REHEARSAL_EVENT = asEventId('evt-wedding')
export const OTHER_EVENT = asEventId('evt-gala')
export const OWNER = asUserId('user-host')
export const MODERATOR = asUserId('user-mod')
export const STRANGER = asUserId('user-stranger')

/** A digest of 64 hex characters: what a photograph's file is named by. */
export const digestOf = (seed: string): ContentHash => {
  const made = ContentHash.create(seed.padEnd(64, '0').slice(0, 64))
  if (!made.ok) throw new Error(`bad fixture digest: ${seed}`)
  return made.value
}

export const rehearsalScene = async (eventInput: EventInput = {}) => {
  const clock = new FakeClock(AT)
  const users = new FakeUserRepository()
  const memberships = new FakeMembershipRepository({ users })
  const photos = new FakePhotoRepository()
  const guests = new FakeGuestRepository(photos)
  const events = new FakeEventRepository({ memberships, photos, guests })
  const preparation = new FakePreparationRepository().withEvents(REHEARSAL_EVENT, OTHER_EVENT)
  const media = new InMemoryMediaStore(clock)
  const bus = new RecordingEventBus()
  const secretTokens = new FakeSecretTokens()

  users.seed(
    aUser({ id: OWNER, email: 'hote@example.test' }),
    aUser({ id: MODERATOR, email: 'mod@example.test' }),
    aUser({ id: STRANGER, email: 'x@example.test' }),
  )
  memberships.seed(
    { eventId: REHEARSAL_EVENT, userId: OWNER, role: 'owner', grantedAt: AT },
    { eventId: REHEARSAL_EVENT, userId: MODERATOR, role: 'moderator', grantedAt: AT },
  )
  events.seed(
    anEvent({ id: 'evt-wedding', ownerId: 'user-host', status: 'draft', ...eventInput }),
    anEvent({
      id: 'evt-gala',
      ownerId: 'user-host',
      slug: 'gala-annuel',
      joinCode: 'Z3N9PT',
      status: 'draft',
    }),
  )

  const erase = makeEraseTestSession({ photos, guests, media, preparation, bus, clock })

  /**
   * A rehearsal as it stands after its photograph arrived: the session, the rehearsal's guest, its photograph
   * (a published or pending one) and its three files on the disk.
   */
  const seedRehearsal = async (
    eventId = REHEARSAL_EVENT,
    options: { readonly status?: 'pending' | 'published'; readonly seed?: string } = {},
  ) => {
    const seed = options.seed ?? `a${eventId.length}`
    const hash = digestOf(seed)
    await preparation.startTestSession(
      eventId,
      secretTokens.digestOf('secret-0'),
      new Date(AT.getTime() + 20 * 60_000),
    )
    guests.seed(aGuest({ id: `guest-test-${eventId}`, eventId, displayName: null, isTest: true }))
    photos.seed(
      aPhoto({
        id: `photo-test-${eventId}`,
        eventId,
        author: { kind: 'guest', id: `guest-test-${eventId}` },
        status: options.status ?? 'published',
        contentHash: hash.value,
        isTest: true,
      }),
    )
    await preparation.attachTestPhoto(
      eventId,
      secretTokens.digestOf('secret-0'),
      `photo-test-${eventId}` as never,
    )
    for (const variant of ['original', 'display', 'thumb'] as const) {
      await media.put(eventId, hash, variant, new Uint8Array([1, 2, 3]))
    }
    return { hash, photoId: `photo-test-${eventId}`, guestId: `guest-test-${eventId}` }
  }

  /** What is left of the rehearsal in every place it could be. */
  const holdings = async (eventId = REHEARSAL_EVENT, hash?: ContentHash) => ({
    photos: (await photos.list(eventId, { tests: 'include' })).items.length,
    testPhotos: (await photos.listTestPhotos(eventId)).length,
    testGuest: await guests.findTest(eventId),
    session: await preparation.findTestSession(eventId),
    files: hash === undefined ? [] : media.variantsOf(eventId, hash),
  })

  return {
    clock,
    users,
    memberships,
    photos,
    guests,
    events,
    preparation,
    media,
    bus,
    secretTokens,
    erase,
    seedRehearsal,
    holdings,
    start: makeStartTestSession({
      events,
      memberships,
      preparation,
      secretTokens,
      erase,
      bus,
      clock,
    }),
    end: makeEndTestSession({ events, memberships, erase }),
    sweep: makeSweepTestSessions({ events, preparation, photos, guests, erase, clock }),
  }
}
