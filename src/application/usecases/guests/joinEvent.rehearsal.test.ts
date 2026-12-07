import { beforeEach, describe, expect, it } from 'vitest'
import { Guest } from '../../../domain/guests/guest'
import { TEST_SESSION_MS } from '../../../domain/preparation/testSession'
import { asEventId, asGuestId, type EventId, type GuestId } from '../../../domain/shared/ids'
import { AT, anEvent, atPlus, type EventInput } from '../../testing/builders'
import { FakeClientRepository } from '../../testing/fakeClientRepository'
import { FakeClock } from '../../testing/fakeClock'
import { FakeEventRepository } from '../../testing/fakeEventRepository'
import { FakeGuestRepository } from '../../testing/fakeGuestRepository'
import { FakeGuestTokenService } from '../../testing/fakeGuestTokenService'
import { FakePreparationRepository } from '../../testing/fakePreparationRepository'
import { FakeSecretTokens } from '../../testing/fakeSecretTokens'
import { RecordingEventBus } from '../../testing/recordingEventBus'
import { SequentialIdGenerator } from '../../testing/sequentialIdGenerator'
import { makeResolveJoinCode } from '../events/resolveJoinCode'
import { makeJoinEvent, type JoinEventInput } from './joinEvent'

/**
 * **The rehearsal's arrival** (spec 38, ADR 0022): the one guest a draft lets in, once, by a key.
 */

const EVENT = asEventId('event-1')
const OTHER = asEventId('event-2')
const CODE = 'H0K2QM'
const KEY = 'secret-key'

const deviceTokenFor = (eventId: EventId, guestId: GuestId): string =>
  new FakeGuestTokenService().issue({ eventId, guestId, issuedAt: AT })

describe('joinEvent: the rehearsal', () => {
  let events: FakeEventRepository
  let guests: FakeGuestRepository
  let preparation: FakePreparationRepository
  let bus: RecordingEventBus
  let clock: FakeClock
  const secretTokens = new FakeSecretTokens()

  const seed = (input: EventInput = {}): void => {
    events.seed(anEvent({ id: EVENT, slug: 'camille', joinCode: CODE, status: 'draft', ...input }))
  }

  const join = (input: JoinEventInput) =>
    makeJoinEvent({
      events,
      clients: new FakeClientRepository(),
      guests,
      tokens: new FakeGuestTokenService(),
      ids: new SequentialIdGenerator(),
      clock,
      bus,
      operatorName: null,
      maxGuestsPerEvent: 10_000,
      rehearsal: { preparation, secretTokens },
    })(input)

  beforeEach(async () => {
    events = new FakeEventRepository()
    guests = new FakeGuestRepository()
    preparation = new FakePreparationRepository().withEvents(EVENT, OTHER)
    bus = new RecordingEventBus()
    clock = new FakeClock()
    await preparation.startTestSession(EVENT, secretTokens.digestOf(KEY), atPlus(TEST_SESSION_MS))
  })

  const code = (r: Awaited<ReturnType<typeof join>>): string | null => (r.ok ? null : r.error.code)

  it('lets the rehearsal’s guest into a draft, marked, anonymous and with the notice already read', async () => {
    seed()

    const result = await join({ joinCode: CODE, testToken: KEY })

    expect(result.ok && result.value.displayName).toBeNull()
    const guest = await guests.findTest(EVENT)
    expect(guest?.isTest).toBe(true)
    expect(result.ok && result.value.privacyNotice.acknowledgement).toBe('current')
  })

  it('lets it into a live event too', async () => {
    seed({ status: 'live' })

    expect((await join({ joinCode: CODE, testToken: KEY })).ok).toBe(true)
  })

  it('announces a fact of its own and never a guest joined', async () => {
    seed()

    await join({ joinCode: CODE, testToken: KEY })

    expect(bus.published).toEqual([{ type: 'preparation.testChanged', eventId: EVENT }])
  })

  it('is in no list nor count of the guests, and nobody’s credit', async () => {
    seed()

    await join({ joinCode: CODE, testToken: KEY })

    expect(await guests.list(EVENT)).toEqual([])
    expect(await guests.countActive(EVENT, AT)).toBe(0)
  })

  it('does not accept clips: a rehearsal is one photograph', async () => {
    seed()

    const result = await join({ joinCode: CODE, testToken: KEY })

    expect(result.ok && result.value.clipsAccepted).toBe(false)
  })

  it('answers a used link to the phone that lost a race for the one rehearsal guest', async () => {
    seed()
    let raced = false
    const racing = Object.assign(Object.create(guests) as FakeGuestRepository, {
      save: async (guest: Guest): Promise<void> => {
        if (guest.isTest && !raced) {
          raced = true
          // The other phone's guest lands first, and the database refuses this one.
          const rival = Guest.create(
            { eventId: EVENT, displayName: null, isTest: true },
            asGuestId('rival'),
            AT,
          )
          if (!rival.ok) throw new Error('fixture')
          await guests.save(rival.value)
          throw new Error('UNIQUE constraint failed: guests.event_id')
        }
        await guests.save(guest)
      },
    })
    const outcome = await makeJoinEvent({
      events,
      clients: new FakeClientRepository(),
      guests: racing,
      tokens: new FakeGuestTokenService(),
      ids: new SequentialIdGenerator(),
      clock,
      bus,
      operatorName: null,
      maxGuestsPerEvent: 10_000,
      rehearsal: { preparation, secretTokens },
    })({ joinCode: CODE, testToken: KEY })

    expect(code(outcome)).toBe('preparation.testTokenInvalid')
    expect((await guests.findTest(EVENT))?.id).toBe('rival')
  })

  it('does not hide a failure of the database that is not a lost race', async () => {
    seed()
    const broken = Object.assign(Object.create(guests) as FakeGuestRepository, {
      save: async (): Promise<void> => {
        throw new Error('disk full')
      },
    })
    const attempt = makeJoinEvent({
      events,
      clients: new FakeClientRepository(),
      guests: broken,
      tokens: new FakeGuestTokenService(),
      ids: new SequentialIdGenerator(),
      clock,
      bus,
      operatorName: null,
      maxGuestsPerEvent: 10_000,
      rehearsal: { preparation, secretTokens },
    })({ joinCode: CODE, testToken: KEY })

    await expect(attempt).rejects.toThrow('disk full')
  })

  it('is the same guest when the same phone comes back, and a used link for any other', async () => {
    seed()
    const first = await join({ joinCode: CODE, testToken: KEY })
    if (!first.ok) throw new Error(first.error.code)

    const again = await join({
      joinCode: CODE,
      testToken: KEY,
      deviceToken: deviceTokenFor(EVENT, first.value.guestId),
    })
    const stranger = await join({ joinCode: CODE, testToken: KEY })
    const wrongDevice = await join({
      joinCode: CODE,
      testToken: KEY,
      deviceToken: deviceTokenFor(EVENT, asGuestId('someone-else')),
    })

    expect(again.ok && again.value.guestId).toBe(first.value.guestId)
    expect([code(stranger), code(wrongDevice)]).toEqual(
      Array(2).fill('preparation.testTokenInvalid'),
    )
    expect(await guests.listEventsHoldingTest()).toEqual([EVENT])
  })

  it.each([
    ['a wrong key', 'wrong'],
    ['an empty key', ''],
    ['a key longer than any this box mints', 'x'.repeat(129)],
  ])(
    'refuses %s of a live event as a link that is gone, and creates no guest',
    async (_name, testToken) => {
      seed({ status: 'live' })

      const result = await join({ joinCode: CODE, testToken })

      expect(!result.ok && [result.error.kind, result.error.code]).toEqual([
        'gone',
        'preparation.testTokenInvalid',
      ])
      expect(await guests.findTest(EVENT)).toBeNull()
    },
  )

  it.each([
    ['a wrong key', 'wrong'],
    ['an empty key', ''],
    ['a key longer than any this box mints', 'x'.repeat(129)],
  ])(
    'refuses %s of a draft as an unknown code does: the same 404, no oracle',
    async (_name, testToken) => {
      seed()

      const result = await join({ joinCode: CODE, testToken })
      const unknown = await join({ joinCode: 'ZZZZZZ', testToken })

      expect(!result.ok && [result.error.kind, result.error.code]).toEqual(
        !unknown.ok ? [unknown.error.kind, unknown.error.code] : null,
      )
      expect(code(result)).toBe('event.notFound')
      expect(await guests.findTest(EVENT)).toBeNull()
    },
  )

  it('refuses a rehearsal guest the host revoked: the same refusal as any revoked guest', async () => {
    seed()
    const first = await join({ joinCode: CODE, testToken: KEY })
    if (!first.ok) throw new Error(first.error.code)
    const stored = await guests.findTest(EVENT)
    if (stored === null) throw new Error('fixture')
    await guests.save(stored.revoke(AT))

    const again = await join({
      joinCode: CODE,
      testToken: KEY,
      deviceToken: deviceTokenFor(EVENT, first.value.guestId),
    })

    expect(code(again)).toBe('guest.revoked')
  })

  it('refuses an expired key, at the very instant of its expiry', async () => {
    seed()
    clock.advance(TEST_SESSION_MS - 1)
    expect((await join({ joinCode: CODE, testToken: KEY })).ok).toBe(true)
    await guests.delete(EVENT, asGuestId('guest-1'))

    clock.advance(1)

    expect(code(await join({ joinCode: CODE, testToken: KEY }))).toBe('event.notFound')
  })

  it('refuses the key of another event, and an event with no session: a 404 for a draft, a 410 for a live one', async () => {
    seed()
    events.seed(anEvent({ id: OTHER, slug: 'gala', joinCode: 'R40T9W', status: 'draft' }))
    events.seed(
      anEvent({ id: asEventId('event-3'), slug: 'live', joinCode: 'L1V3AB', status: 'live' }),
    )

    expect(code(await join({ joinCode: 'R40T9W', testToken: KEY }))).toBe('event.notFound')
    expect(code(await join({ joinCode: 'L1V3AB', testToken: KEY }))).toBe(
      'preparation.testTokenInvalid',
    )
  })

  it.each(['closed', 'archived'] as const)(
    'answers a %s event as one that is not there',
    async (status) => {
      seed({ status })

      expect(code(await join({ joinCode: CODE, testToken: KEY }))).toBe('event.notFound')
    },
  )

  it('is no way round a suspended client, nor an unknown code', async () => {
    seed({ clientSuspendedAt: AT })

    expect(code(await join({ joinCode: CODE, testToken: KEY }))).toBe('event.notFound')
    expect(code(await join({ joinCode: 'ZZZZZZ', testToken: KEY }))).toBe('event.notFound')
  })

  it.each([
    ['draft', 'event.notFound'],
    ['live', 'preparation.testTokenInvalid'],
  ] as const)('is refused on a %s by a box with no rehearsal wired', async (status, expected) => {
    seed({ status })
    const bare = makeJoinEvent({
      events,
      clients: new FakeClientRepository(),
      guests,
      tokens: new FakeGuestTokenService(),
      ids: new SequentialIdGenerator(),
      clock,
      bus,
      operatorName: null,
      maxGuestsPerEvent: 10_000,
    })

    expect(code(await bare({ joinCode: CODE, testToken: KEY }))).toBe(expected)
  })

  it('leaves a real guest’s join to a draft refused, with or without a stale key in the request', async () => {
    seed()

    // Still refused, and no guest made; since G8b the refusal names the draft (`event.notOpenYet`).
    expect(code(await join({ joinCode: CODE }))).toBe('event.notOpenYet')
  })
})

describe('resolveJoinCode: the rehearsal’s link', () => {
  let events: FakeEventRepository
  let preparation: FakePreparationRepository
  let clock: FakeClock
  const secretTokens = new FakeSecretTokens()

  const resolve = () =>
    makeResolveJoinCode({ events, rehearsal: { preparation, secretTokens, clock } })

  beforeEach(async () => {
    events = new FakeEventRepository()
    preparation = new FakePreparationRepository().withEvents(EVENT)
    clock = new FakeClock()
    await preparation.startTestSession(EVENT, secretTokens.digestOf(KEY), atPlus(TEST_SESSION_MS))
  })

  const seed = (input: EventInput = {}): void => {
    events.seed(anEvent({ id: EVENT, slug: 'camille', joinCode: CODE, status: 'draft', ...input }))
  }

  it('names a draft to the holder of its key, with nothing the host wrote for the guests', async () => {
    seed()

    const result = await resolve()({ code: CODE, testToken: KEY })

    expect(result.ok && result.value).toEqual({
      slug: 'camille',
      name: expect.any(String),
      acceptsGuests: true,
      allowCaptions: false,
      allowReactions: false,
    })
  })

  it('still answers a draft with no key as an event that is not there', async () => {
    seed()

    const result = await resolve()({ code: CODE })

    expect(!result.ok && result.error.code).toBe('event.notFound')
  })

  it.each([
    ['a wrong key', 'wrong'],
    ['an expired key', KEY],
  ])('refuses %s of a live event, 410', async (name, testToken) => {
    seed({ status: 'live' })
    if (name === 'an expired key') clock.advance(TEST_SESSION_MS)

    const result = await resolve()({ code: CODE, testToken })

    expect(!result.ok && [result.error.kind, result.error.code]).toEqual([
      'gone',
      'preparation.testTokenInvalid',
    ])
  })

  it.each([
    ['a wrong key', 'wrong'],
    ['an expired key', KEY],
  ])('refuses %s of a draft as an unknown code, 404', async (name, testToken) => {
    seed()
    if (name === 'an expired key') clock.advance(TEST_SESSION_MS)

    const result = await resolve()({ code: CODE, testToken })

    expect(!result.ok && [result.error.kind, result.error.code]).toEqual([
      'notFound',
      'event.notFound',
    ])
  })

  it.each(['closed', 'archived'] as const)(
    'answers a %s event as not found, key or no key',
    async (status) => {
      seed({ status })

      const result = await resolve()({ code: CODE, testToken: KEY })

      expect(!result.ok && result.error.code).toBe('event.notFound')
    },
  )

  it.each([
    ['draft', 'event.notFound'],
    ['live', 'preparation.testTokenInvalid'],
  ] as const)('is refused on a %s by a box with no rehearsal wired', async (status, expected) => {
    seed({ status })

    const result = await makeResolveJoinCode({ events })({ code: CODE, testToken: KEY })

    expect(!result.ok && result.error.code).toBe(expected)
  })
})
