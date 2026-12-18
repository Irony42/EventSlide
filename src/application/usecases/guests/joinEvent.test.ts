import { beforeEach, describe, expect, it } from 'vitest'
import type { Event } from '../../../domain/events/event'
import type { EventStatus } from '../../../domain/events/eventStatus'
import { privacyNoticeFor } from '../../../domain/privacy/privacyNotice'
import { asEventId, asGuestId, type EventId, type GuestId } from '../../../domain/shared/ids'
import { AT, aClient, aGuest, anEvent, anEventSettings, atPlus } from '../../testing/builders'
import { FakeClock } from '../../testing/fakeClock'
import { FakeClientRepository } from '../../testing/fakeClientRepository'
import { CountingClientRepository } from '../../testing/countingClientRepository'
import { FakeEventRepository } from '../../testing/fakeEventRepository'
import { FakeGuestRepository } from '../../testing/fakeGuestRepository'
import { RecordingEventBus } from '../../testing/recordingEventBus'
import { SequentialIdGenerator } from '../../testing/sequentialIdGenerator'
import { makeJoinEvent, type JoinEventInput } from './joinEvent'
import { FakeGuestTokenService } from '../../testing/fakeGuestTokenService'

/** The cookie a phone would present on its way back in. */
const deviceTokenFor = (eventId: EventId, guestId: GuestId): string =>
  new FakeGuestTokenService().issue({ eventId, guestId, issuedAt: AT })

const WEDDING = asEventId('event-1')
const GALA = asEventId('event-2')

/** Both codes carry a `0`, so an `O` typed for a zero is a case this suite can state. */
const WEDDING_CODE = 'H0K2QM'
const GALA_CODE = 'R40T9W'

const aWedding = (status: EventStatus = 'live'): Event =>
  anEvent({ id: WEDDING, slug: 'camille-et-sacha', joinCode: WEDDING_CODE, status })

const aGala = (): Event =>
  anEvent({ id: GALA, slug: 'gala-nova', name: 'Gala Nova', joinCode: GALA_CODE })

describe('joinEvent', () => {
  let events: FakeEventRepository
  let guests: FakeGuestRepository
  let bus: RecordingEventBus
  let clock: FakeClock
  let ids: SequentialIdGenerator
  let maxGuests: number

  /** Built per call, so a test may replace a seeded event before it acts. */
  const joinOn = (operatorName: string | null) => (input: JoinEventInput) =>
    makeJoinEvent({
      events,
      clients: new FakeClientRepository(),
      guests,
      tokens: new FakeGuestTokenService(),
      ids,
      clock,
      bus,
      operatorName,
      maxGuestsPerEvent: maxGuests,
    })(input)
  const join = joinOn(null)

  beforeEach(() => {
    events = new FakeEventRepository().seed(aWedding(), aGala())
    guests = new FakeGuestRepository()
    bus = new RecordingEventBus()
    clock = new FakeClock()
    ids = new SequentialIdGenerator()
    maxGuests = 10_000
  })

  // ------------------------------------------------------------------- joining --

  it('creates a guest at the event the join code names', async () => {
    await join({ joinCode: WEDDING_CODE, displayName: 'Léa' })

    const guest = await guests.findById(WEDDING, asGuestId('guest-1'))
    expect(guest?.label()).toBe('Léa')
  })

  it('stamps a guest who has only scanned the code as seen, so the host counts them', async () => {
    await join({ joinCode: WEDDING_CODE })

    const guest = await guests.findById(WEDDING, asGuestId('guest-1'))
    expect(guest?.lastSeenAt).toEqual(AT)
  })

  it('issues a device token scoped to the joined event and the new guest', async () => {
    const result = await join({ joinCode: WEDDING_CODE })

    expect(result.ok && result.value.token).toBe(`token|event-1|guest-1|${AT.getTime()}`)
  })

  it('announces the join, so the host sees the guest arrive', async () => {
    await join({ joinCode: WEDDING_CODE })

    expect(bus.published).toEqual([
      { type: 'guest.joined', eventId: WEDDING, guestId: asGuestId('guest-1') },
    ])
  })

  it('returns the guest id, the stored name and the event the guest just joined', async () => {
    const result = await join({ joinCode: WEDDING_CODE, displayName: 'Léa' })

    expect(
      result.ok && {
        guestId: result.value.guestId,
        displayName: result.value.displayName,
        slug: result.value.event.slug.value,
      },
    ).toEqual({
      guestId: asGuestId('guest-1'),
      displayName: 'Léa',
      slug: 'camille-et-sacha',
    })
  })

  // ------------------------------------------------------------ privacy notice --

  it('hands a new guest the notice the event is configured to give, not yet read', async () => {
    const result = await join({ joinCode: WEDDING_CODE })

    expect(result.ok && result.value.privacyNotice).toEqual({
      notice: privacyNoticeFor(anEventSettings()),
      acknowledgement: 'none',
    })
  })

  it('tells a returning phone it has already read the notice in force, so it is not shown again', async () => {
    const notice = privacyNoticeFor(anEventSettings())
    guests.seed(
      aGuest({
        id: 'guest-lea',
        eventId: WEDDING,
        noticeAcknowledgement: { revision: notice.revision, at: AT },
      }),
    )

    const result = await join({
      joinCode: WEDDING_CODE,
      deviceToken: deviceTokenFor(WEDDING, asGuestId('guest-lea')),
    })

    expect(result.ok && result.value.privacyNotice.acknowledgement).toBe('current')
  })

  it('tells a returning phone the notice changed since it read it', async () => {
    const older = privacyNoticeFor(anEventSettings({ retentionDays: 30 }))
    guests.seed(
      aGuest({
        id: 'guest-lea',
        eventId: WEDDING,
        noticeAcknowledgement: { revision: older.revision, at: AT },
      }),
    )

    const result = await join({
      joinCode: WEDDING_CODE,
      deviceToken: deviceTokenFor(WEDDING, asGuestId('guest-lea')),
    })

    expect(result.ok && result.value.privacyNotice.acknowledgement).toBe('outdated')
  })

  it('hands the notice that names the operator on a box whose operator named themselves', async () => {
    const result = await joinOn('Association Les Photographes')({ joinCode: WEDDING_CODE })

    expect(result.ok && result.value.privacyNotice).toEqual({
      notice: privacyNoticeFor(anEventSettings(), 'Association Les Photographes'),
      acknowledgement: 'none',
    })
  })

  it('tells a returning phone the notice changed once the box started naming its operator', async () => {
    // The phone read the unnamed notice; the box has since been configured with an operator.
    const unnamed = privacyNoticeFor(anEventSettings())
    guests.seed(
      aGuest({
        id: 'guest-lea',
        eventId: WEDDING,
        noticeAcknowledgement: { revision: unnamed.revision, at: AT },
      }),
    )

    const result = await joinOn('Association Les Photographes')({
      joinCode: WEDDING_CODE,
      deviceToken: deviceTokenFor(WEDDING, asGuestId('guest-lea')),
    })

    expect(result.ok && result.value.privacyNotice.acknowledgement).toBe('outdated')
  })

  // ------------------------------------------------------------- reading a card --

  /**
   * The card is read off a table in a dark room and typed on a phone keyboard: nothing
   * capitalises, separators are decoration, and `O` and `0` look identical in most
   * fonts. Every one of these has to reach the same event.
   */
  it.each([
    { typed: 'lowercase', code: 'h0k2qm' },
    { typed: 'dash-separated, as printed', code: 'H0K2-QM' },
    { typed: 'with an O for the digit 0', code: 'HOK2QM' },
    { typed: 'with the spaces of a clumsy paste', code: ' h0k2 qm ' },
  ])('lets in a guest who typed the code $typed', async ({ code }) => {
    const result = await join({ joinCode: code })

    expect(result.ok && result.value.event.id).toBe(WEDDING)
  })

  // ------------------------------------------------------------ the closed door --

  it('answers an unknown code with event.notFound', async () => {
    const result = await join({ joinCode: 'Z9Z9Z9' })

    expect(!result.ok && result.error.code).toBe('event.notFound')
  })

  /**
   * The same answer as an unknown code, deliberately. Only a draft is told apart (below):
   * a closed or archived event confirms nothing a guest holding its card needs.
   */
  it.each<EventStatus>(['closed', 'archived'])(
    'answers a %s event with event.notFound, indistinguishable from a wrong code',
    async (status) => {
      await events.save(aWedding(status))

      const result = await join({ joinCode: WEDDING_CODE })

      expect(!result.ok && result.error.code).toBe('event.notFound')
    },
  )

  describe('a draft (UX pass G8b)', () => {
    it('answers event.notOpenYet, with no opening time when the host set none', async () => {
      await events.save(aWedding('draft'))

      const result = await join({ joinCode: WEDDING_CODE })

      expect(!result.ok && result.error.code).toBe('event.notOpenYet')
      expect(!result.ok && result.error.details).toEqual({})
    })

    it('gives the scheduled opening, and nothing else about the event', async () => {
      const opensAt = atPlus(3 * 60 * 60 * 1000)
      await events.save(
        anEvent({
          id: WEDDING,
          slug: 'camille-et-sacha',
          joinCode: WEDDING_CODE,
          status: 'draft',
          scheduledOpenAt: opensAt,
        }),
      )

      const result = await join({ joinCode: WEDDING_CODE })

      expect(!result.ok && result.error.details).toEqual({ opensAt: opensAt.toISOString() })
    })

    it('stays an unknown code for a draft whose client is suspended', async () => {
      await events.save(
        anEvent({
          id: WEDDING,
          slug: 'camille-et-sacha',
          joinCode: WEDDING_CODE,
          status: 'draft',
          scheduledOpenAt: atPlus(60 * 1000),
          clientSuspendedAt: AT,
        }),
      )

      const result = await join({ joinCode: WEDDING_CODE })

      expect(!result.ok && result.error.code).toBe('event.notFound')
    })

    it('does not give an opening time that is already behind', async () => {
      await events.save(
        anEvent({
          id: WEDDING,
          slug: 'camille-et-sacha',
          joinCode: WEDDING_CODE,
          status: 'draft',
          scheduledOpenAt: atPlus(-60 * 1000),
        }),
      )

      const result = await join({ joinCode: WEDDING_CODE })

      expect(!result.ok && result.error.details).toEqual({})
    })
  })

  it('creates no guest when the event is not open to guests', async () => {
    await events.save(aWedding('draft'))

    await join({ joinCode: WEDDING_CODE })

    expect(await guests.list(WEDDING)).toEqual([])
  })

  it('announces nothing when the join is refused', async () => {
    await events.save(aWedding('draft'))

    await join({ joinCode: WEDDING_CODE })

    expect(bus.published).toEqual([])
  })

  it('reports the shape of a code that could never exist, which reveals no event', async () => {
    const result = await join({ joinCode: 'H0K2Q' })

    expect(!result.ok && result.error.code).toBe('joinCode.wrongLength')
  })

  // --------------------------------------------------------------------- naming --

  /**
   * Zero friction is the guest surface's only rule: someone holding a drink must get
   * from the QR code to an upload without being asked who they are.
   */
  it.each([
    { given: 'no display name at all', input: { joinCode: WEDDING_CODE } },
    { given: 'an explicit null', input: { joinCode: WEDDING_CODE, displayName: null } },
    {
      given: 'a name of nothing but spaces',
      input: { joinCode: WEDDING_CODE, displayName: '   ' },
    },
  ])('joins anonymously when the guest supplies $given', async ({ input }) => {
    const result = await join(input)

    expect(result.ok && result.value.displayName).toBeNull()
  })

  it('stores no name for a guest who stayed anonymous', async () => {
    await join({ joinCode: WEDDING_CODE, displayName: '   ' })

    const guest = await guests.findById(WEDDING, asGuestId('guest-1'))
    expect(guest?.displayName).toBeNull()
  })

  it('refuses a name longer than the wall can show', async () => {
    const result = await join({ joinCode: WEDDING_CODE, displayName: 'Léa'.repeat(20) })

    expect(!result.ok && result.error.code).toBe('displayName.tooLong')
  })

  it('stores no guest when the domain refuses the name', async () => {
    await join({ joinCode: WEDDING_CODE, displayName: 'Léa'.repeat(20) })

    expect(await guests.list(WEDDING)).toEqual([])
  })

  it('spends no guest id on a name the domain refuses', async () => {
    await join({ joinCode: WEDDING_CODE, displayName: 'Léa'.repeat(20) })

    const result = await join({ joinCode: WEDDING_CODE })

    expect(result.ok && result.value.guestId).toBe(asGuestId('guest-1'))
  })

  // ---------------------------------------------------------------- one event --

  it('joins the event whose code was typed, never the other event on the box', async () => {
    const result = await join({ joinCode: GALA_CODE })

    expect(result.ok && result.value.event.id).toBe(GALA)
  })

  it('creates the guest under the code holder alone, so no wedding guest appears', async () => {
    await join({ joinCode: GALA_CODE })

    expect([(await guests.list(GALA)).length, (await guests.list(WEDDING)).length]).toEqual([1, 0])
  })

  it('announces the arrival on the joined event only', async () => {
    await join({ joinCode: GALA_CODE })

    // The whole recording, not `publishedFor(WEDDING)`: an assertion that one event saw
    // nothing also passes when nothing was announced at all.
    expect(bus.published).toEqual([
      { type: 'guest.joined', eventId: GALA, guestId: asGuestId('guest-1') },
    ])
  })

  // ---------------------------------------------------------------- one phone --

  /**
   * One device is one guest, however many times it arrives.
   *
   * A phone joins more than once in practice: the join page re-submits the code it read
   * from the path, *Rejoindre* gets double-tapped on venue Wi-Fi, and a guest re-opens
   * the link from their camera roll two hours later. Every one of those used to mint a
   * fresh row and orphan the previous one — which is how a guest's typed name stopped
   * short of their photos, how "Mes photos" emptied on a reload, and how a host counted
   * one person three times.
   */
  describe('a phone that has been here before', () => {
    /** Joins anonymously and hands back the cookie that phone now holds. */
    const aPhoneThatJoined = async (displayName?: string): Promise<string> => {
      const result = await join({
        joinCode: WEDDING_CODE,
        ...(displayName === undefined ? {} : { displayName }),
      })
      if (!result.ok) throw new Error(`the arrange join failed: ${result.error.code}`)
      return result.value.token
    }

    it('mints no second guest when one phone joins twice', async () => {
      const deviceToken = await aPhoneThatJoined()

      await join({ joinCode: WEDDING_CODE, deviceToken })

      expect(await guests.list(WEDDING)).toHaveLength(1)
    })

    it('records the name a returning phone adds against the guest it already is', async () => {
      const deviceToken = await aPhoneThatJoined()

      await join({ joinCode: WEDDING_CODE, displayName: 'Léa', deviceToken })

      const guest = await guests.findById(WEDDING, asGuestId('guest-1'))
      expect(guest?.label()).toBe('Léa')
    })

    it('keeps the name a phone already gave when it arrives again without retyping it', async () => {
      // Silence is "did not say", not "take my name off the wall": the join page
      // re-submits the code on its own, and reading that as anonymity would un-sign a
      // returning guest's photos without anybody asking for it.
      const deviceToken = await aPhoneThatJoined('Léa')

      const result = await join({ joinCode: WEDDING_CODE, deviceToken })

      // The name this join answers with is the one the upload screen signs the photos
      // with, so asserting the row would pass while the phone walked away with a fresh
      // anonymous identity.
      expect(result.ok && result.value.displayName).toBe('Léa')
    })

    it('spends no guest id on a phone that has already joined', async () => {
      const deviceToken = await aPhoneThatJoined()

      const result = await join({ joinCode: WEDDING_CODE, deviceToken })

      expect(result.ok && result.value.guestId).toBe(asGuestId('guest-1'))
    })

    it('stamps a returning guest as seen again, so the host still counts them present', async () => {
      const deviceToken = await aPhoneThatJoined()
      clock.advance(90 * 60 * 1000)

      await join({ joinCode: WEDDING_CODE, deviceToken })

      const guest = await guests.findById(WEDDING, asGuestId('guest-1'))
      expect(guest?.lastSeenAt).toEqual(atPlus(90 * 60 * 1000))
    })

    it('issues a fresh token for the guest the phone already is', async () => {
      // The cookie's 36 hours restart, and it still names the same row — a returning
      // guest must not lose the photos their old token let them delete.
      const deviceToken = await aPhoneThatJoined()
      clock.advance(1_000)

      const result = await join({ joinCode: WEDDING_CODE, deviceToken })

      expect(result.ok && result.value.token).toBe(
        `token|event-1|guest-1|${atPlus(1_000).getTime()}`,
      )
    })

    it('announces a returning guest too, so a name added on a second scan reaches the host', async () => {
      const deviceToken = await aPhoneThatJoined()

      await join({ joinCode: WEDDING_CODE, displayName: 'Léa', deviceToken })

      expect(bus.published).toEqual([
        { type: 'guest.joined', eventId: WEDDING, guestId: asGuestId('guest-1') },
        { type: 'guest.joined', eventId: WEDDING, guestId: asGuestId('guest-1') },
      ])
    })

    it('never lets a token from another event name the guest joining this one', async () => {
      // The wrong-tenant case for a door with no principal: a gala token must not be
      // able to influence, or survive, a join to the wedding.
      //
      // The guest id the gala token names is deliberately one the *wedding* also has.
      // Guest ids are unique per event, not globally, so a lookup scoped only by the id
      // on the token would hand this phone somebody else's wedding row — and with a
      // token the wedding never issued. Naming an id no wedding guest holds would let
      // this test pass on the repository's event scoping alone, and say nothing about
      // the check that is actually load-bearing here.
      guests.seed(aGuest({ id: 'guest-9', eventId: WEDDING, displayName: 'Léa' }))
      const deviceToken = deviceTokenFor(GALA, asGuestId('guest-9'))

      const result = await join({ joinCode: WEDDING_CODE, deviceToken })

      expect(result.ok && result.value.guestId).toBe(asGuestId('guest-1'))
    })

    it('leaves the wedding guest a gala token named untouched, name and all', async () => {
      guests.seed(aGuest({ id: 'guest-9', eventId: WEDDING, displayName: 'Léa' }))
      const deviceToken = deviceTokenFor(GALA, asGuestId('guest-9'))

      await join({ joinCode: WEDDING_CODE, displayName: 'Sacha', deviceToken })

      const impersonated = await guests.findById(WEDDING, asGuestId('guest-9'))
      expect(impersonated?.label()).toBe('Léa')
    })

    it('joins a phone carrying a token this server never signed as a stranger', async () => {
      const result = await join({ joinCode: WEDDING_CODE, deviceToken: 'pas-un-jeton' })

      expect(result.ok && result.value.guestId).toBe(asGuestId('guest-1'))
    })

    it('joins a phone whose guest row is gone as a stranger', async () => {
      // A signed token outliving its row — the event was purged and recreated — grants
      // nothing, and must not resurrect an id.
      const deviceToken = deviceTokenFor(WEDDING, asGuestId('guest-404'))

      const result = await join({ joinCode: WEDDING_CODE, deviceToken })

      expect(result.ok && result.value.guestId).toBe(asGuestId('guest-1'))
    })
  })

  // ------------------------------------------------------------- a revoked phone --

  describe('the ceiling on guest identities (L2)', () => {
    /** Fills the wedding with `count` guests, the last `revoked` of them revoked. */
    const seedGuests = async (count: number, revoked = 0): Promise<void> => {
      for (let index = 0; index < count; index += 1) {
        await guests.save(
          aGuest({
            id: `seed-${index}`,
            eventId: WEDDING,
            ...(index >= count - revoked ? { revokedAt: atPlus(1_000) } : {}),
          }),
        )
      }
    }

    it('refuses a new guest once the event holds the ceiling, with a conflict', async () => {
      maxGuests = 3
      await seedGuests(3)

      const result = await join({ joinCode: WEDDING_CODE })

      expect(!result.ok && [result.error.kind, result.error.code]).toEqual([
        'conflict',
        'event.guestsFull',
      ])
      expect(await guests.countActiveByEvent(WEDDING)).toBe(3)
      expect(bus.published).toEqual([])
    })

    it('admits the guest that fills the last place', async () => {
      maxGuests = 3
      await seedGuests(2)

      const result = await join({ joinCode: WEDDING_CODE })

      expect(result.ok).toBe(true)
      expect(await guests.countActiveByEvent(WEDDING)).toBe(3)
    })

    it('does not count revoked guests: revoking a flood frees the seats', async () => {
      maxGuests = 3
      await seedGuests(3, 1)
      expect((await join({ joinCode: WEDDING_CODE })).ok).toBe(true)

      const full = await join({ joinCode: WEDDING_CODE })
      expect(!full.ok && full.error.code).toBe('event.guestsFull')
    })

    it('admits again once the host revoked the guests who filled the event', async () => {
      maxGuests = 3
      await seedGuests(3, 3)

      expect((await join({ joinCode: WEDDING_CODE })).ok).toBe(true)
    })

    it('does not count the guests of another event', async () => {
      maxGuests = 2
      await guests.save(aGuest({ id: 'gala-1', eventId: GALA }))
      await guests.save(aGuest({ id: 'gala-2', eventId: GALA }))

      expect((await join({ joinCode: WEDDING_CODE })).ok).toBe(true)
    })

    it('still lets a returning device in, and rename, once the ceiling is reached', async () => {
      const first = await join({ joinCode: WEDDING_CODE })
      if (!first.ok) throw new Error('arrange: the first join failed')
      maxGuests = 1

      const again = await join({
        joinCode: WEDDING_CODE,
        deviceToken: first.value.token,
        displayName: 'Léa',
      })

      expect(again.ok && [again.value.guestId, again.value.displayName]).toEqual([
        first.value.guestId,
        'Léa',
      ])
      expect(await guests.countActiveByEvent(WEDDING)).toBe(1)
    })

    it('refuses a device whose token names no guest of this event: that is a new identity', async () => {
      maxGuests = 1
      await seedGuests(1)

      const result = await join({
        joinCode: WEDDING_CODE,
        deviceToken: deviceTokenFor(WEDDING, asGuestId('gone')),
      })

      expect(!result.ok && result.error.code).toBe('event.guestsFull')
    })

    it('says whether the join created a guest', async () => {
      const first = await join({ joinCode: WEDDING_CODE })
      if (!first.ok) throw new Error('arrange: the first join failed')

      const again = await join({ joinCode: WEDDING_CODE, deviceToken: first.value.token })

      expect([first.value.created, again.ok && again.value.created]).toEqual([true, false])
    })
  })

  /**
   * A host revoking a disruptive guest has to stop the next upload, and the QR code is
   * printed on every table: a re-scan that minted a fresh unrevoked identity made the
   * whole control decorative, and the guest was uploading again within seconds.
   *
   * The refusal explains nothing. The person reading it is a guest who has just been
   * ejected, standing in a room full of people, so the answer is the one an unknown code
   * gets — indistinguishable from a rotated code, and enough to stop them trying.
   */
  describe('a phone the host revoked', () => {
    const aRevokedPhone = (eventId: EventId = WEDDING): string => {
      guests.seed(aGuest({ id: 'guest-9', eventId, displayName: 'Léa', revokedAt: AT }))
      return deviceTokenFor(eventId, asGuestId('guest-9'))
    }

    it('refuses a re-scan from a device the host cut off', async () => {
      const deviceToken = aRevokedPhone()

      const result = await join({ joinCode: WEDDING_CODE, deviceToken })

      expect(result.ok).toBe(false)
    })

    it('answers a revoked device exactly as an unknown code, explaining nothing', async () => {
      // The whole error, not just its code: a status or a `details` bag that differed
      // would still make the front door the place that tells a guest they were ejected.
      const deviceToken = aRevokedPhone()

      const revoked = await join({ joinCode: WEDDING_CODE, deviceToken })
      const stranger = await join({ joinCode: 'Z9Z9Z9' })

      expect(!revoked.ok && revoked.error).toEqual(!stranger.ok && stranger.error)
      expect(!revoked.ok && revoked.error.code).toBe('event.notFound')
    })

    it('mints no new guest for a device the host cut off', async () => {
      // The defect itself: a second row, unrevoked, and the next upload goes through.
      const deviceToken = aRevokedPhone()

      await join({ joinCode: WEDDING_CODE, deviceToken })

      expect((await guests.list(WEDDING)).map((guest) => guest.id)).toEqual([asGuestId('guest-9')])
    })

    it('spends no guest id on a device it turned away', async () => {
      const deviceToken = aRevokedPhone()
      await join({ joinCode: WEDDING_CODE, deviceToken })

      const next = await join({ joinCode: WEDDING_CODE })

      expect(next.ok && next.value.guestId).toBe(asGuestId('guest-1'))
    })

    it('leaves the revoked guest revoked rather than reviving their row', async () => {
      const deviceToken = aRevokedPhone()

      await join({ joinCode: WEDDING_CODE, displayName: 'Sacha', deviceToken })

      const guest = await guests.findById(WEDDING, asGuestId('guest-9'))
      expect([guest?.isRevoked(), guest?.label()]).toEqual([true, 'Léa'])
    })

    it('announces nothing, so the host sees no arrival for a guest they removed', async () => {
      const deviceToken = aRevokedPhone()

      await join({ joinCode: WEDDING_CODE, deviceToken })

      expect(bus.published).toEqual([])
    })

    it('refuses before grading the name, so the refusal reads the same whatever was typed', async () => {
      // `displayName.tooLong` here would confirm the code resolved to a real event and
      // that the request got past the door — which is what this refusal must not say.
      const deviceToken = aRevokedPhone()

      const result = await join({
        joinCode: WEDDING_CODE,
        displayName: 'Léa'.repeat(20),
        deviceToken,
      })

      expect(!result.ok && result.error.code).toBe('event.notFound')
    })

    it('turns away only the revoked device, not everyone still holding a printed card', async () => {
      // The refusal is about one device, never about the event: a revocation that closed
      // the front door would be a worse outage than the defect it replaced.
      aRevokedPhone()

      const result = await join({ joinCode: WEDDING_CODE, displayName: 'Sacha' })

      expect(result.ok && result.value.guestId).toBe(asGuestId('guest-1'))
    })

    it('lets a phone revoked at another event join this one', async () => {
      // Revocation is scoped to the event that issued the token, like every other guest
      // rule here. Being thrown out of the gala is not a ban from the wedding.
      const deviceToken = aRevokedPhone(GALA)

      const result = await join({ joinCode: WEDDING_CODE, deviceToken })

      expect(result.ok && result.value.guestId).toBe(asGuestId('guest-1'))
    })

    it('still lets the phone it already knows back in, so a re-join is unaffected', async () => {
      // The ordinary path, asserted next to the refusal: one phone is one guest, and the
      // fix must not cost a returning guest the row their photos are filed under.
      aRevokedPhone()
      const first = await join({ joinCode: WEDDING_CODE, displayName: 'Sacha' })
      if (!first.ok) throw new Error(`the arrange join failed: ${first.error.code}`)

      const again = await join({ joinCode: WEDDING_CODE, deviceToken: first.value.token })

      expect(again.ok && again.value.guestId).toBe(asGuestId('guest-1'))
    })
  })

  // ------------------------------------------ an event of a client with a ceiling --

  describe('the notice an event of a client with a retention ceiling hands out', () => {
    const CLIENT_EVENT_CODE = 'K8M3NP'

    const joinClientEvent = (retentionDays: number | null) => {
      const clients = new FakeClientRepository().seed(
        aClient({ id: 'client-1', ceilings: { maxRetentionDays: 30 } }),
      )
      const clientEvents = new FakeEventRepository({ clients }).seed(
        anEvent({
          id: 'event-client',
          slug: 'soiree-cliente',
          joinCode: CLIENT_EVENT_CODE,
          clientId: 'client-1',
          settings: { retentionDays },
        }),
      )
      return makeJoinEvent({
        events: clientEvents,
        clients,
        guests,
        tokens: new FakeGuestTokenService(),
        ids,
        clock,
        bus,
        operatorName: null,
        maxGuestsPerEvent: 10_000,
      })({ joinCode: CLIENT_EVENT_CODE })
    }

    it('says thirty days for an album kept for ever, which is what the box does with it', async () => {
      const result = await joinClientEvent(null)

      expect(result.ok && result.value.privacyNotice.notice.retentionDays).toBe(30)
    })

    it('reads the client once for the notice and the video switch together', async () => {
      const clients = new CountingClientRepository().seed(
        aClient({ id: 'client-1', ceilings: { maxRetentionDays: 30 } }),
      )
      const clientEvents = new FakeEventRepository({ clients }).seed(
        anEvent({
          id: 'event-client',
          slug: 'soiree-cliente',
          joinCode: CLIENT_EVENT_CODE,
          clientId: 'client-1',
        }),
      )

      await makeJoinEvent({
        events: clientEvents,
        clients,
        guests,
        tokens: new FakeGuestTokenService(),
        ids,
        clock,
        bus,
        operatorName: null,
        maxGuestsPerEvent: 10_000,
      })({ joinCode: CLIENT_EVENT_CODE })

      expect(clients.contextReads).toBe(1)
    })

    it('says the host’s own number when it is the shorter', async () => {
      const result = await joinClientEvent(7)

      expect(result.ok && result.value.privacyNotice.notice.retentionDays).toBe(7)
    })
  })
})

/**
 * Whether the join says a guest may send a video (G2-16 / P3-17, closing a finding of G2-05's
 * review): the host's switch **and** the client's plan, the two conditions `uploadClip`
 * refuses on, so the upload screen does not offer a control that answers 403 after the bytes.
 */
describe('joinEvent: clipsAccepted', () => {
  const joinWith = async (options: {
    readonly hostAllowsClips: boolean
    readonly client: ReturnType<typeof aClient> | null
  }) => {
    const clients = new FakeClientRepository()
    if (options.client !== null) clients.seed(options.client)
    const event = anEvent({
      id: WEDDING,
      slug: 'camille-et-sacha',
      joinCode: WEDDING_CODE,
      settings: { allowClips: options.hostAllowsClips },
      ...(options.client === null ? {} : { clientId: options.client.id }),
    })
    const result = await makeJoinEvent({
      events: new FakeEventRepository({ clients }).seed(event),
      clients,
      guests: new FakeGuestRepository(),
      tokens: new FakeGuestTokenService(),
      ids: new SequentialIdGenerator(),
      clock: new FakeClock(),
      bus: new RecordingEventBus(),
      operatorName: null,
      maxGuestsPerEvent: 10_000,
    })({ joinCode: WEDDING_CODE })
    if (!result.ok) throw new Error('fixture: the join was refused')
    return result.value.clipsAccepted
  }

  it('follows the host’s switch for an event with no client', async () => {
    expect(await joinWith({ hostAllowsClips: true, client: null })).toBe(true)
    expect(await joinWith({ hostAllowsClips: false, client: null })).toBe(false)
  })

  it('is false once the client’s plan lost clips, though the host’s switch still says yes', async () => {
    const client = aClient({ ceilings: { clipsAllowed: false } })

    expect(await joinWith({ hostAllowsClips: true, client })).toBe(false)
  })

  it('is true when the host and the client’s plan both allow clips', async () => {
    expect(await joinWith({ hostAllowsClips: true, client: aClient() })).toBe(true)
  })
})

describe('joinEvent: the language an arrival is counted in (spec 44, section 5.1)', () => {
  const counted: { eventId: EventId; metric: string; delta: number }[] = []
  let events: FakeEventRepository
  let guests: FakeGuestRepository
  let ids: SequentialIdGenerator
  let clock: FakeClock

  const join = (input: JoinEventInput, withCounter = true) =>
    makeJoinEvent({
      events,
      clients: new FakeClientRepository(),
      guests,
      tokens: new FakeGuestTokenService(),
      ids,
      clock,
      bus: new RecordingEventBus(),
      operatorName: null,
      maxGuestsPerEvent: 10_000,
      ...(withCounter
        ? {
            engagement: async (entry: { eventId: EventId; metric: string; delta: number }) => {
              counted.push(entry)
            },
          }
        : {}),
    })(input)

  beforeEach(() => {
    counted.length = 0
    events = new FakeEventRepository().seed(aWedding())
    guests = new FakeGuestRepository()
    ids = new SequentialIdGenerator()
    clock = new FakeClock()
  })

  it('counts a new guest once, under the language of the phone and the event they joined', async () => {
    await join({ joinCode: WEDDING_CODE, locale: 'pt' })

    expect(counted).toEqual([{ eventId: WEDDING, metric: 'guestLocale:pt', delta: 1 }])
  })

  it('does not count a guest coming back on the same phone', async () => {
    await join({ joinCode: WEDDING_CODE, locale: 'fr' })
    counted.length = 0

    await join({
      joinCode: WEDDING_CODE,
      locale: 'fr',
      deviceToken: deviceTokenFor(WEDDING, asGuestId('guest-1')),
    })

    expect(counted).toEqual([])
  })

  it('counts nothing when the phone did not say its language, and the join still works', async () => {
    const result = await join({ joinCode: WEDDING_CODE })

    expect(result.ok).toBe(true)
    expect(counted).toEqual([])
  })

  it('joins all the same on a box wired without the counter', async () => {
    const result = await join({ joinCode: WEDDING_CODE, locale: 'de' }, false)

    expect(result.ok).toBe(true)
  })

  it('does not count a refused join', async () => {
    const result = await join({ joinCode: 'ZZZZZZ', locale: 'fr' })

    expect(result.ok).toBe(false)
    expect(counted).toEqual([])
  })
})
