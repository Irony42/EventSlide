import { describe, expect, it } from 'vitest'
import { TEST_SESSION_MS, TEST_SWEEP_INTERVAL_MS } from '../../../domain/preparation/testSession'
import { asEventId, asGuestId, asPhotoId } from '../../../domain/shared/ids'
import { AT, atPlus, aGuest, aPhoto } from '../../testing/builders'
import {
  MODERATOR,
  OTHER_EVENT,
  OWNER,
  REHEARSAL_EVENT,
  STRANGER,
  digestOf,
  rehearsalScene,
} from '../../testing/rehearsalScene'
import { FakeSecretTokens } from '../../testing/fakeSecretTokens'
import { FakePreparationRepository } from '../../testing/fakePreparationRepository'
import { FakeClock } from '../../testing/fakeClock'
import { makeSweepTestSessions } from './sweepTestSessions'
import { checkTestToken } from './testAccess'
import { readTestState } from './getTestState'

/**
 * The rehearsal's life (spec 38, ADR 0022): it starts with a key whose digest alone is kept, it ends on
 * every path the spec lists, and each end leaves **zero** row of the rehearsal in `photos`, `guests` and
 * `reactions` and zero file — and nothing of anything else.
 */

describe('startTestSession', () => {
  it('mints a key, keeps only its digest, and gives twenty minutes', async () => {
    const s = await rehearsalScene()

    const started = await s.start({ eventId: REHEARSAL_EVENT, actorId: OWNER })

    if (!started.ok) throw new Error(started.error.code)
    const session = await s.preparation.findTestSession(REHEARSAL_EVENT)
    expect(session?.tokenHash).toBe(s.secretTokens.digestOf(started.value.token))
    expect(session?.tokenHash).not.toBe(started.value.token)
    expect(started.value.expiresAt).toEqual(atPlus(TEST_SESSION_MS))
    expect(session?.expiresAt).toEqual(atPlus(TEST_SESSION_MS))
    expect(started.value.joinCode.value).toBe('H7K2QM')
  })

  it('announces the rehearsal as a fact of its own', async () => {
    const s = await rehearsalScene()

    await s.start({ eventId: REHEARSAL_EVENT, actorId: OWNER })

    expect(s.bus.published).toEqual([{ type: 'preparation.testChanged', eventId: REHEARSAL_EVENT }])
  })

  it.each(['draft', 'live'] as const)('is allowed in a %s event', async (status) => {
    const s = await rehearsalScene({ status })

    expect((await s.start({ eventId: REHEARSAL_EVENT, actorId: OWNER })).ok).toBe(true)
  })

  it.each(['closed', 'archived'] as const)('is refused in a %s event, 409', async (status) => {
    const s = await rehearsalScene({ status })

    const result = await s.start({ eventId: REHEARSAL_EVENT, actorId: OWNER })

    expect(!result.ok && [result.error.kind, result.error.code]).toEqual([
      'conflict',
      'preparation.testNotAllowed',
    ])
    expect(await s.preparation.findTestSession(REHEARSAL_EVENT)).toBeNull()
  })

  it('erases the previous rehearsal first: a new session starts from nothing', async () => {
    const s = await rehearsalScene()
    const old = await s.seedRehearsal()

    await s.start({ eventId: REHEARSAL_EVENT, actorId: OWNER })

    const left = await s.holdings(REHEARSAL_EVENT, old.hash)
    expect([left.photos, left.testGuest, left.files]).toEqual([0, null, []])
    expect((await s.preparation.findTestSession(REHEARSAL_EVENT))?.photoId).toBeNull()
  })

  it.each([
    ['a moderator', MODERATOR],
    ['a stranger', STRANGER],
  ])('answers %s as an event that is not there', async (_name, actorId) => {
    const s = await rehearsalScene()

    const result = await s.start({ eventId: REHEARSAL_EVENT, actorId })

    expect(!result.ok && result.error.code).toBe('event.notFound')
    expect(await s.preparation.findTestSession(REHEARSAL_EVENT)).toBeNull()
  })

  it('refuses a suspended client, and an event the operator took down', async () => {
    const suspended = await rehearsalScene({ clientSuspendedAt: AT })
    const refused = await suspended.start({ eventId: REHEARSAL_EVENT, actorId: OWNER })
    expect(!refused.ok && refused.error.code).toBe('client.suspended')

    const gone = await rehearsalScene()
    await gone.events.setTakenDown(REHEARSAL_EVENT, AT)
    const hidden = await gone.start({ eventId: REHEARSAL_EVENT, actorId: OWNER })
    expect(!hidden.ok && hidden.error.code).toBe('event.notFound')
  })
})

describe('endTestSession and eraseTestSession', () => {
  it('leaves zero row and zero file of the rehearsal, and keeps the wall fact', async () => {
    const s = await rehearsalScene()
    const made = await s.seedRehearsal()
    await s.preparation.markTestWallServed(REHEARSAL_EVENT, atPlus(5_000), AT)

    const result = await s.end({ eventId: REHEARSAL_EVENT, actorId: OWNER })

    expect(result.ok).toBe(true)
    expect(await s.holdings(REHEARSAL_EVENT, made.hash)).toEqual({
      photos: 0,
      testPhotos: 0,
      testGuest: null,
      session: null,
      files: [],
    })
    expect((await s.preparation.find(REHEARSAL_EVENT)).testWallServedAt).toEqual(atPlus(5_000))
  })

  it('removes the files at once, even when the host confirms seconds after the photograph was written', async () => {
    const s = await rehearsalScene()
    const made = await s.seedRehearsal()
    // The files were written this very second: the age check that spares a recent file must not spare it.
    expect(s.media.variantsOf(REHEARSAL_EVENT, made.hash)).toHaveLength(3)

    await s.erase(REHEARSAL_EVENT)

    expect(s.media.variantsOf(REHEARSAL_EVENT, made.hash)).toEqual([])
  })

  it('erases a photograph the operator took down too', async () => {
    const s = await rehearsalScene()
    const made = await s.seedRehearsal()
    await s.photos.setTakenDown(REHEARSAL_EVENT, asPhotoId(made.photoId), AT)

    await s.erase(REHEARSAL_EVENT)

    expect(await s.photos.listEventsHoldingTest()).toEqual([])
    expect(s.media.variantsOf(REHEARSAL_EVENT, made.hash)).toEqual([])
  })

  it('keeps a file a real photograph still names', async () => {
    const s = await rehearsalScene()
    const made = await s.seedRehearsal()
    s.photos.seed(
      aPhoto({
        id: 'real',
        eventId: 'evt-wedding',
        contentHash: made.hash.value,
        status: 'published',
      }),
    )

    await s.erase(REHEARSAL_EVENT)

    expect(s.media.variantsOf(REHEARSAL_EVENT, made.hash)).toHaveLength(3)
    expect((await s.photos.list(REHEARSAL_EVENT)).items.map((photo) => photo.id)).toEqual(['real'])
  })

  it('touches nothing that is not the rehearsal’s: real photographs and guests, and another event’s rehearsal', async () => {
    const s = await rehearsalScene()
    await s.seedRehearsal()
    const other = await s.seedRehearsal(OTHER_EVENT, { seed: 'b' })
    s.guests.seed(aGuest({ id: 'guest-real', eventId: 'evt-wedding', displayName: 'Léa' }))
    s.photos.seed(
      aPhoto({
        id: 'real',
        eventId: 'evt-wedding',
        author: { kind: 'guest', id: 'guest-real' },
        status: 'published',
        contentHash: digestOf('c').value,
      }),
    )

    await s.erase(REHEARSAL_EVENT)

    expect((await s.photos.list(REHEARSAL_EVENT)).items.map((photo) => photo.id)).toEqual(['real'])
    expect(await s.guests.findById(REHEARSAL_EVENT, asGuestId('guest-real'))).not.toBeNull()
    expect((await s.holdings(OTHER_EVENT, other.hash)).testPhotos).toBe(1)
    expect((await s.holdings(OTHER_EVENT, other.hash)).session).not.toBeNull()
  })

  it('announces once, so the wall and the queue read again, and nothing when there was nothing', async () => {
    const s = await rehearsalScene()
    await s.seedRehearsal()

    await s.erase(REHEARSAL_EVENT)
    await s.erase(REHEARSAL_EVENT)

    expect(s.bus.published).toEqual([{ type: 'preparation.testChanged', eventId: REHEARSAL_EVENT }])
  })

  it('is the owner’s alone to end, and a moderator is told the event is not there', async () => {
    const s = await rehearsalScene()
    await s.seedRehearsal()

    const result = await s.end({ eventId: REHEARSAL_EVENT, actorId: MODERATOR })

    expect(!result.ok && result.error.code).toBe('event.notFound')
    expect((await s.holdings()).testPhotos).toBe(1)
  })

  it('ends what is not there as a success: the host presses once more', async () => {
    const s = await rehearsalScene()

    expect((await s.end({ eventId: REHEARSAL_EVENT, actorId: OWNER })).ok).toBe(true)
  })

  it('still ends it for a suspended client: erasing is the one write that gives data back', async () => {
    const s = await rehearsalScene({ clientSuspendedAt: AT })
    await s.seedRehearsal()

    expect((await s.end({ eventId: REHEARSAL_EVENT, actorId: OWNER })).ok).toBe(true)
    expect((await s.holdings()).testPhotos).toBe(0)
  })
})

describe('sweepTestSessions', () => {
  it('erases a rehearsal whose twenty minutes are up, and keeps one that is still open', async () => {
    const s = await rehearsalScene()
    const open = await s.seedRehearsal(OTHER_EVENT, { seed: 'b' })
    const old = await s.seedRehearsal(REHEARSAL_EVENT)

    s.clock.advance(TEST_SESSION_MS)
    await s.preparation.startTestSession(OTHER_EVENT, 'k', atPlus(TEST_SESSION_MS * 2))
    await s.sweep()

    expect((await s.holdings(REHEARSAL_EVENT, old.hash)).testPhotos).toBe(0)
    expect((await s.holdings(OTHER_EVENT, open.hash)).testPhotos).toBe(1)
  })

  it('leaves a photograph at most twenty minutes plus one tick of the job', async () => {
    const s = await rehearsalScene()
    const made = await s.seedRehearsal()

    s.clock.advance(TEST_SESSION_MS - 1)
    await s.sweep()
    expect((await s.holdings(REHEARSAL_EVENT, made.hash)).testPhotos).toBe(1)

    s.clock.advance(1)
    await s.sweep()
    expect((await s.holdings(REHEARSAL_EVENT, made.hash)).testPhotos).toBe(0)
    expect(TEST_SESSION_MS + TEST_SWEEP_INTERVAL_MS).toBe(21 * 60_000)
  })

  it('erases what no session names: a crash after the end of a session, or a restored backup', async () => {
    const s = await rehearsalScene()
    const made = await s.seedRehearsal()
    await s.preparation.clearTestSession(REHEARSAL_EVENT)

    await s.sweep()

    expect(await s.holdings(REHEARSAL_EVENT, made.hash)).toMatchObject({ photos: 0, files: [] })
    expect((await s.holdings()).testGuest).toBeNull()
  })

  it('erases every rehearsal at start-up, open or not', async () => {
    const s = await rehearsalScene()
    const made = await s.seedRehearsal()

    await s.sweep({ everything: true })

    expect((await s.holdings(REHEARSAL_EVENT, made.hash)).testPhotos).toBe(0)
  })

  it('erases an open session of an event that no longer accepts one: closed, archived or taken down', async () => {
    const s = await rehearsalScene()
    const made = await s.seedRehearsal()
    await s.events.setTakenDown(REHEARSAL_EVENT, AT)

    await s.sweep()

    expect((await s.holdings(REHEARSAL_EVENT, made.hash)).testPhotos).toBe(0)
  })

  it('erases the rehearsal of an event that is gone, and counts what it erased', async () => {
    const s = await rehearsalScene()
    await s.seedRehearsal()
    await s.seedRehearsal(OTHER_EVENT, { seed: 'b' })
    s.clock.advance(TEST_SESSION_MS)

    expect(await s.sweep()).toBe(2)
  })

  it('reports a failure on one event and goes on to the others', async () => {
    const s = await rehearsalScene()
    await s.seedRehearsal(REHEARSAL_EVENT)
    await s.seedRehearsal(OTHER_EVENT, { seed: 'b' })
    s.clock.advance(TEST_SESSION_MS)
    const failures: string[] = []
    const sweep = makeSweepTestSessions({
      events: s.events,
      preparation: s.preparation,
      photos: s.photos,
      guests: s.guests,
      erase: async (eventId) => {
        if (eventId === REHEARSAL_EVENT) throw new Error('the disk is busy')
        return s.erase(eventId)
      },
      clock: s.clock,
      onFailure: (eventId) => failures.push(eventId),
    })

    const erased = await sweep()

    expect(failures).toEqual([REHEARSAL_EVENT])
    expect(erased).toBe(1)
    expect((await s.holdings(OTHER_EVENT)).testPhotos).toBe(0)
  })

  it('does nothing, and says so, when there is nothing to erase', async () => {
    const s = await rehearsalScene()

    expect(await s.sweep()).toBe(0)
  })
})

describe('checkTestToken', () => {
  const setup = async () => {
    const clock = new FakeClock(AT)
    const secretTokens = new FakeSecretTokens()
    const preparation = new FakePreparationRepository().withEvents(REHEARSAL_EVENT)
    await preparation.startTestSession(
      REHEARSAL_EVENT,
      secretTokens.digestOf('good'),
      atPlus(TEST_SESSION_MS),
    )
    return { deps: { preparation, secretTokens, clock }, clock }
  }
  const refused = (r: Awaited<ReturnType<typeof checkTestToken>>) =>
    r.ok ? null : [r.error.kind, r.error.code]

  it('accepts the key of the open session of its own event', async () => {
    const { deps } = await setup()

    expect((await checkTestToken(deps, REHEARSAL_EVENT, 'good')).ok).toBe(true)
  })

  it.each([
    ['a wrong key', 'bad'],
    ['no key', undefined],
    ['a key that is not text', 12],
    ['an empty key', ''],
    ['a key longer than any this box mints', 'x'.repeat(129)],
  ])('refuses %s as a link that is gone, 410', async (_name, token) => {
    const { deps } = await setup()

    expect(refused(await checkTestToken(deps, REHEARSAL_EVENT, token))).toEqual([
      'gone',
      'preparation.testTokenInvalid',
    ])
  })

  it('never hashes a key longer than any this box mints', async () => {
    const { deps } = await setup()
    let hashed = 0
    const counting = {
      verify: (token: string, digest: string): boolean => {
        hashed += 1
        return deps.secretTokens.verify(token, digest)
      },
    }

    await checkTestToken({ ...deps, secretTokens: counting }, REHEARSAL_EVENT, 'x'.repeat(129))
    await checkTestToken({ ...deps, secretTokens: counting }, REHEARSAL_EVENT, 'good')

    expect(hashed).toBe(1)
  })

  it('refuses another event’s key, and the key of an event with no session', async () => {
    const { deps } = await setup()

    expect(refused(await checkTestToken(deps, asEventId('evt-other'), 'good'))).toEqual([
      'gone',
      'preparation.testTokenInvalid',
    ])
  })

  it('ends at the very instant of its expiry', async () => {
    const { deps, clock } = await setup()
    clock.advance(TEST_SESSION_MS - 1)
    expect((await checkTestToken(deps, REHEARSAL_EVENT, 'good')).ok).toBe(true)

    clock.advance(1)

    expect(refused(await checkTestToken(deps, REHEARSAL_EVENT, 'good'))).toEqual([
      'gone',
      'preparation.testTokenInvalid',
    ])
  })
})

describe('readTestState', () => {
  it('follows the rehearsal: nothing, waiting, pending, published, on the wall, and nothing again', async () => {
    const s = await rehearsalScene()
    const read = () =>
      readTestState(
        { preparation: s.preparation, photos: s.photos, clock: s.clock },
        REHEARSAL_EVENT,
      )
    expect((await read()).state).toBe('none')

    await s.preparation.startTestSession(REHEARSAL_EVENT, 'k', atPlus(TEST_SESSION_MS))
    expect(await read()).toEqual({ state: 'waiting', expiresAt: atPlus(TEST_SESSION_MS) })

    s.guests.seed(aGuest({ id: 'g-test', eventId: 'evt-wedding', isTest: true }))
    s.photos.seed(
      aPhoto({
        id: 'p-test',
        eventId: 'evt-wedding',
        author: { kind: 'guest', id: 'g-test' },
        status: 'pending',
        isTest: true,
        createdAt: atPlus(1_000),
      }),
    )
    await s.preparation.attachTestPhoto(REHEARSAL_EVENT, 'k', asPhotoId('p-test'))
    expect((await read()).state).toBe('pending')

    await s.photos.updateStatuses(REHEARSAL_EVENT, [asPhotoId('p-test')], 'published', {
      kind: 'automatic',
      at: AT,
    })
    expect((await read()).state).toBe('published')

    await s.preparation.markTestWallServed(REHEARSAL_EVENT, atPlus(2_000), atPlus(1_000))
    expect((await read()).state).toBe('onWall')

    s.clock.advance(TEST_SESSION_MS)
    expect(await read()).toEqual({ state: 'none', expiresAt: null })
  })
})
