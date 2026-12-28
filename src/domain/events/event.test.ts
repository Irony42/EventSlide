import { describe, expect, it } from 'vitest'
import type { DomainError } from '../shared/errors'
import { asClientId, asEventId, asUserId } from '../shared/ids'
import { JoinCode } from '../shared/joinCode'
import type { Result } from '../shared/result'
import { Slug } from '../shared/slug'
import { ClientCeilings } from '../clients/clientCeilings'
import { Event, type EventProps, type NewEvent } from './event'
import { EventName } from './eventName'
import { EventSettings } from './eventSettings'
import { EVENT_STATUSES, type EventStatus } from './eventStatus'

const unwrap = <T>(result: Result<T, DomainError>): T => {
  if (!result.ok) throw new Error(`unexpected domain error: ${result.error.code}`)
  return result.value
}

const EVENT_ID = asEventId('evt-1')
const OTHER_EVENT_ID = asEventId('evt-2')
const OWNER_ID = asUserId('usr-1')
const NAME = unwrap(EventName.create('Camille & Sacha'))
const OTHER_NAME = unwrap(EventName.create('Anniversaire de Jean'))
const SLUG = unwrap(Slug.create('camille-et-sacha'))
const JOIN_CODE = unwrap(JoinCode.create('H7K2QM'))
const OTHER_JOIN_CODE = unwrap(JoinCode.create('Z3N9PT'))

const CREATED_AT = new Date('2026-06-20T09:00:00.000Z')
const STARTS_AT = new Date('2026-06-20T17:00:00.000Z')
const WENT_LIVE_AT = new Date('2026-06-20T18:00:00.000Z')
const ENDED_AT = new Date('2026-06-21T02:00:00.000Z')
/** The party restarted after the speeches and ended for good two hours later. */
const REALLY_ENDED_AT = new Date('2026-06-21T04:00:00.000Z')
const QUOTA_BYTES = 1_000

const RETAINED_30_DAYS = unwrap(EventSettings.create({ retentionDays: 30 }))
/** ENDED_AT plus the 30 days of {@link RETAINED_30_DAYS}. */
const PURGE_DUE_AT = new Date('2026-07-21T02:00:00.000Z')

const newEvent = (overrides: Partial<NewEvent> = {}): NewEvent => ({
  ownerId: OWNER_ID,
  name: NAME,
  slug: SLUG,
  joinCode: JOIN_CODE,
  settings: EventSettings.default(),
  quotaBytes: QUOTA_BYTES,
  startsAt: null,
  clientId: null,
  ...overrides,
})

const anEvent = (overrides: Partial<EventProps> = {}): Event =>
  Event.restore({
    id: EVENT_ID,
    ownerId: OWNER_ID,
    name: NAME,
    slug: SLUG,
    joinCode: JOIN_CODE,
    status: 'draft',
    settings: EventSettings.default(),
    quotaBytes: QUOTA_BYTES,
    createdAt: CREATED_AT,
    startsAt: null,
    clientId: null,
    endsAt: null,
    timeZone: null,
    startTimeKnown: false,
    dateSavedAt: null,
    closedAt: null,
    openedAt: null,
    scheduledOpenAt: null,
    scheduledCloseAt: null,
    scheduleDiscardedAt: null,
    ...overrides,
  })

describe('Event.create', () => {
  it('starts in draft, so a printed join card resolves to nothing until the host opens', () => {
    const event = unwrap(Event.create(newEvent(), EVENT_ID, CREATED_AT))

    expect(event.status).toBe('draft')
  })

  it('reads a start given alone as an hour, a day alone when told so, and no start as neither', () => {
    const startsAt = new Date('2026-06-20T16:00:00Z')
    const known = (overrides: Partial<NewEvent>): boolean =>
      unwrap(Event.create(newEvent(overrides), EVENT_ID, CREATED_AT)).startTimeKnown

    expect(known({ startsAt })).toBe(true)
    expect(known({ startsAt, startTimeKnown: false })).toBe(false)
    expect(known({ startsAt: null })).toBe(false)
  })

  it('stamps the creation time from the injected clock and nothing else', () => {
    const event = unwrap(Event.create(newEvent(), EVENT_ID, CREATED_AT))

    expect(event.createdAt).toBe(CREATED_AT)
    expect(event.closedAt).toBeNull()
  })

  it('has never been opened, so its live window has not started', () => {
    const event = unwrap(Event.create(newEvent(), EVENT_ID, CREATED_AT))

    expect(event.openedAt).toBeNull()
  })

  it('carries the identity the host chose', () => {
    const event = unwrap(Event.create(newEvent(), EVENT_ID, CREATED_AT))

    expect(event.id).toBe(EVENT_ID)
    expect(event.ownerId).toBe(OWNER_ID)
    expect(event.name).toBe(NAME)
    expect(event.slug).toBe(SLUG)
    expect(event.joinCode).toBe(JOIN_CODE)
  })

  it('carries the quota and the settings it was given', () => {
    const event = unwrap(
      Event.create(newEvent({ settings: RETAINED_30_DAYS }), EVENT_ID, CREATED_AT),
    )

    expect(event.quotaBytes).toBe(QUOTA_BYTES)
    expect(event.settings).toBe(RETAINED_30_DAYS)
  })

  it('carries the client it was created for, which is how its ceilings are found later', () => {
    const event = unwrap(
      Event.create(newEvent({ clientId: asClientId('client-1') }), EVENT_ID, CREATED_AT),
    )

    expect(event.clientId).toBe('client-1')
  })

  it('belongs to no client when it was created for none, as on a box that has no clients', () => {
    const event = unwrap(Event.create(newEvent({ clientId: null }), EVENT_ID, CREATED_AT))

    expect(event.clientId).toBeNull()
  })

  it('keeps its client through a lifecycle change, because a transition is not a handover', () => {
    const event = unwrap(
      Event.create(newEvent({ clientId: asClientId('client-1') }), EVENT_ID, CREATED_AT),
    )

    const live = unwrap(event.goLive(WENT_LIVE_AT))

    expect(live.clientId).toBe('client-1')
  })

  it('keeps a start date the host scheduled ahead of the party', () => {
    const event = unwrap(Event.create(newEvent({ startsAt: STARTS_AT }), EVENT_ID, CREATED_AT))

    expect(event.startsAt).toBe(STARTS_AT)
  })

  it.each([[0], [-1], [1.5]])('refuses a quota of %p bytes', (quotaBytes: number) => {
    const result = Event.create(newEvent({ quotaBytes }), EVENT_ID, CREATED_AT)

    expect(!result.ok && result.error.code).toBe('event.quotaBytesInvalid')
  })

  it('reports a bad quota as a parse failure, not a conflict', () => {
    const result = Event.create(newEvent({ quotaBytes: 0 }), EVENT_ID, CREATED_AT)

    expect(!result.ok && result.error.kind).toBe('invalid')
  })
})

describe('Event lifecycle', () => {
  it.each<[EventStatus, EventStatus]>([
    ['draft', 'live'],
    ['draft', 'archived'],
    ['live', 'closed'],
    ['live', 'archived'],
    ['closed', 'live'],
    ['closed', 'archived'],
  ])('moves a %s event to %s', (from, to) => {
    const moved = unwrap(anEvent({ status: from }).transitionTo(to, WENT_LIVE_AT))

    expect(moved.status).toBe(to)
  })

  it.each<[EventStatus, EventStatus]>([
    ['draft', 'closed'],
    ['live', 'draft'],
    ['closed', 'draft'],
    ['archived', 'draft'],
    ['archived', 'live'],
    ['archived', 'closed'],
  ])('refuses to move a %s event to %s', (from, to) => {
    const result = anEvent({ status: from }).transitionTo(to, WENT_LIVE_AT)

    expect(!result.ok && result.error.code).toBe('event.illegalTransition')
  })

  it('reports an illegal transition as a conflict, so the API answers 409', () => {
    const result = anEvent({ status: 'archived' }).goLive(WENT_LIVE_AT)

    expect(!result.ok && result.error.kind).toBe('conflict')
  })

  it('names the transition it refused', () => {
    const result = anEvent({ status: 'archived' }).goLive(WENT_LIVE_AT)

    expect(!result.ok && result.error.details).toEqual({ from: 'archived', to: 'live' })
  })

  it('opens the doors with goLive', () => {
    const event = unwrap(anEvent().goLive(WENT_LIVE_AT))

    expect(event.status).toBe('live')
  })

  it('stamps the closing time, which is what starts the retention clock', () => {
    const event = unwrap(anEvent({ status: 'live' }).close(ENDED_AT))

    expect(event.closedAt).toBe(ENDED_AT)
  })

  it('starts the retention clock even when an event is archived straight from live', () => {
    const event = unwrap(anEvent({ status: 'live' }).archive(ENDED_AT))

    expect(event.closedAt).toBe(ENDED_AT)
  })

  it('keeps the original closing time when a closed event is archived later', () => {
    const closed = anEvent({ status: 'closed', closedAt: ENDED_AT })

    const archived = unwrap(closed.archive(new Date('2026-06-30T12:00:00.000Z')))

    expect(archived.closedAt).toBe(ENDED_AT)
  })

  it('clears the closing time when the party restarts after the speeches', () => {
    const closed = anEvent({ status: 'closed', closedAt: ENDED_AT })

    const reopened = unwrap(closed.goLive(new Date('2026-06-21T02:30:00.000Z')))

    expect(reopened.closedAt).toBeNull()
  })

  it('restarts the retention clock at the second ending when a party reopens', () => {
    const closed = anEvent({ status: 'closed', closedAt: ENDED_AT })
    const reopened = unwrap(closed.goLive(new Date('2026-06-21T02:30:00.000Z')))

    const closedAgain = unwrap(reopened.close(REALLY_ENDED_AT))

    expect(closedAgain.closedAt).toBe(REALLY_ENDED_AT)
  })

  it('does not move the purge date when a host closes an event twice', () => {
    const closed = anEvent({ status: 'closed', closedAt: ENDED_AT })

    const again = unwrap(closed.close(new Date('2026-06-21T03:00:00.000Z')))

    expect(again.closedAt).toBe(ENDED_AT)
  })

  it('leaves a draft event without a closing time when the transition is a no-op', () => {
    const again = unwrap(anEvent().transitionTo('draft', WENT_LIVE_AT))

    expect(again.closedAt).toBeNull()
  })

  it('returns a new instance and leaves the original untouched', () => {
    const draft = anEvent()

    const live = unwrap(draft.goLive(WENT_LIVE_AT))

    expect(draft.status).toBe('draft')
    expect(live.status).toBe('live')
  })
})

describe('Event editing', () => {
  it('renames an event', () => {
    const renamed = unwrap(anEvent().rename(OTHER_NAME))

    expect(renamed.name).toBe(OTHER_NAME)
  })

  it('replaces the settings wholesale', () => {
    const updated = unwrap(anEvent().withSettings(RETAINED_30_DAYS))

    expect(updated.settings).toBe(RETAINED_30_DAYS)
  })

  it('rotates the join code when the link escapes the venue', () => {
    const rotated = unwrap(anEvent({ status: 'live' }).rotateJoinCode(OTHER_JOIN_CODE))

    expect(rotated.joinCode).toBe(OTHER_JOIN_CODE)
  })

  it('leaves the original untouched when renaming', () => {
    const event = anEvent()

    unwrap(event.rename(OTHER_NAME))

    expect(event.name).toBe(NAME)
  })

  it.each<[string, (event: Event) => Result<Event, DomainError>]>([
    ['rename', (event) => event.rename(OTHER_NAME)],
    ['settings change', (event) => event.withSettings(RETAINED_30_DAYS)],
    ['join code rotation', (event) => event.rotateJoinCode(OTHER_JOIN_CODE)],
  ])('refuses a %s on an archived event', (_label, edit) => {
    const result = edit(anEvent({ status: 'archived', closedAt: ENDED_AT }))

    expect(!result.ok && result.error.code).toBe('event.immutable')
  })

  it('reports an edit of an archived event as a conflict, so the API answers 409', () => {
    const result = anEvent({ status: 'archived' }).rename(OTHER_NAME)

    expect(!result.ok && result.error.kind).toBe('conflict')
  })
})

describe('Event capabilities', () => {
  it('accepts uploads only while live', () => {
    expect(anEvent({ status: 'live' }).acceptsUploads()).toBe(true)
    expect(anEvent({ status: 'draft' }).acceptsUploads()).toBe(false)
  })

  it('accepts new guests only while live', () => {
    expect(anEvent({ status: 'live' }).acceptsGuests()).toBe(true)
    expect(anEvent({ status: 'closed' }).acceptsGuests()).toBe(false)
  })

  it('keeps serving the wall after closing, but not once archived', () => {
    expect(anEvent({ status: 'closed' }).servesWall()).toBe(true)
    expect(anEvent({ status: 'archived' }).servesWall()).toBe(false)
  })

  it('serves the public wall only while the lifecycle serves it and its client is not suspended', () => {
    // The one definition both the opening of a public request and every beat of an open stream ask.
    const suspended = (status: 'live' | 'closed' | 'archived'): Event =>
      Event.restore({ ...anEvent({ status }).toProps(), clientSuspendedAt: new Date(0) })

    expect(anEvent({ status: 'live' }).servesPublicWall()).toBe(true)
    expect(anEvent({ status: 'closed' }).servesPublicWall()).toBe(true)
    expect(anEvent({ status: 'archived' }).servesPublicWall()).toBe(false)
    expect(anEvent({ status: 'draft' }).servesPublicWall()).toBe(false)
    expect(suspended('live').servesPublicWall()).toBe(false)
    // Suspension does not change the lifecycle's own answer.
    expect(suspended('live').servesWall()).toBe(true)
  })

  describe('the rehearsal (spec 38)', () => {
    const reached = (status: 'draft' | 'live' | 'closed' | 'archived', over: object = {}): Event =>
      Event.restore({ ...anEvent({ status }).toProps(), ...over })

    it.each([
      ['draft', true],
      ['live', true],
      ['closed', false],
      ['archived', false],
    ] as const)('lets the rehearsal in while %s: %s', (status, expected) => {
      expect(reached(status).acceptsTestGuest()).toBe(expected)
      expect(reached(status).acceptsTestUpload()).toBe(expected)
    })

    it('is no way around a suspended client or an event the operator took down', () => {
      for (const over of [{ clientSuspendedAt: new Date(0) }, { takenDownAt: new Date(0) }]) {
        expect(reached('draft', over).acceptsTestGuest()).toBe(false)
        expect(reached('live', over).acceptsTestUpload()).toBe(false)
        expect(reached('draft', over).servesWallPreparation()).toBe(false)
      }
    })

    it('serves the wall in preparation mode for a draft only, and never for a closed one', () => {
      expect(reached('draft').servesWallPreparation()).toBe(true)
      expect(reached('live').servesWallPreparation()).toBe(false)
      expect(reached('closed').servesWallPreparation()).toBe(false)
      expect(reached('archived').servesWallPreparation()).toBe(false)
    })
  })

  it('allows moderation until the event is archived', () => {
    expect(anEvent({ status: 'closed' }).allowsModeration()).toBe(true)
    expect(anEvent({ status: 'archived' }).allowsModeration()).toBe(false)
  })

  it('allows editing until the event is archived, the same rule its own fields follow', () => {
    expect(anEvent({ status: 'draft' }).allowsEditing()).toBe(true)
    expect(anEvent({ status: 'live' }).allowsEditing()).toBe(true)
    expect(anEvent({ status: 'closed' }).allowsEditing()).toBe(true)
    expect(anEvent({ status: 'archived' }).allowsEditing()).toBe(false)
  })

  it('answers allowsEditing exactly as withSettings answers, so the two cannot drift', () => {
    for (const status of EVENT_STATUSES) {
      const event = anEvent({ status })

      expect(event.allowsEditing()).toBe(event.withSettings(event.settings).ok)
    }
  })
})

describe('Event reachability', () => {
  const cases: ReadonlyArray<
    readonly [takenDown: boolean, suspended: boolean, reachable: boolean]
  > = [
    [false, false, true],
    [true, false, false],
    [false, true, false],
    [true, true, false],
  ]
  it.each(cases)(
    'taken down %s, client suspended %s: reachable %s',
    (takenDown, suspended, reachable) => {
      const event = anEvent({
        takenDownAt: takenDown ? new Date(0) : null,
        clientSuspendedAt: suspended ? new Date(0) : null,
      })
      expect(event.isReachable()).toBe(reachable)
    },
  )
})

describe('Event quota', () => {
  it('accepts a photo that fills the quota exactly', () => {
    const event = anEvent()

    expect(event.hasQuotaFor(100, 900)).toBe(true)
  })

  it('refuses a photo one byte past the quota', () => {
    const event = anEvent()

    expect(event.hasQuotaFor(101, 900)).toBe(false)
  })

  it('reports how many bytes are left', () => {
    expect(anEvent().remainingQuota(900)).toBe(100)
  })

  it('clamps a usage that already drifted past the quota at zero', () => {
    expect(anEvent().remainingQuota(1_200)).toBe(0)
  })
})

describe('Event retention', () => {
  it.each<[EventStatus, Date | null]>([
    ['draft', null],
    ['live', null],
    ['closed', PURGE_DUE_AT],
    ['archived', PURGE_DUE_AT],
  ])('gives a %s event the deadline %p', (status, expected) => {
    const event = anEvent({ status, settings: RETAINED_30_DAYS, closedAt: ENDED_AT })

    expect(event.retentionDeadline()).toEqual(expected)
  })

  it('has no deadline when the host asked to keep the album forever', () => {
    const event = anEvent({ status: 'closed', closedAt: ENDED_AT })

    expect(event.retentionDeadline()).toBeNull()
  })

  it('has no deadline when a stored row has no closing time', () => {
    const event = anEvent({ status: 'closed', settings: RETAINED_30_DAYS, closedAt: null })

    expect(event.retentionDeadline()).toBeNull()
  })
})

describe('Event identity', () => {
  it('stays the same event after a rename', () => {
    const event = anEvent()

    const renamed = unwrap(event.rename(OTHER_NAME))

    expect(renamed.equals(event)).toBe(true)
  })

  it('is not equal to another event that happens to share a slug', () => {
    expect(anEvent().equals(anEvent({ id: OTHER_EVENT_ID }))).toBe(false)
  })

  it('hands the repository every stored field', () => {
    const settings = EventSettings.default()

    const props = anEvent({ status: 'closed', settings, closedAt: ENDED_AT }).toProps()

    expect(props).toEqual({
      id: EVENT_ID,
      ownerId: OWNER_ID,
      name: NAME,
      slug: SLUG,
      joinCode: JOIN_CODE,
      status: 'closed',
      settings,
      quotaBytes: QUOTA_BYTES,
      createdAt: CREATED_AT,
      startsAt: null,
      startTimeKnown: false,
      timeZone: null,
      endsAt: null,
      dateSavedAt: null,
      clientId: null,
      closedAt: ENDED_AT,
      openedAt: null,
      scheduledOpenAt: null,
      scheduledCloseAt: null,
      scheduleDiscardedAt: null,
    })
  })
})

describe('Event schedule', () => {
  /** 18:00 at the venue, resolved to an instant long before it reached the domain. */
  const OPEN_AT = WENT_LIVE_AT
  /** 02:00 the following morning. */
  const CLOSE_AT = ENDED_AT
  /** The sweep that should have run at 18:00 and did not, because the box was down. */
  const SEVEN_MINUTES_LATE = new Date('2026-06-20T18:07:00.000Z')

  /** When the host is at the settings form: the morning of, both instants still ahead. */
  const ARMED_AT = CREATED_AT

  const scheduled = (overrides: Partial<EventProps> = {}): Event =>
    anEvent({ scheduledOpenAt: OPEN_AT, scheduledCloseAt: CLOSE_AT, ...overrides })

  describe('reschedule', () => {
    it('is empty on a new event, so nothing moves on its own until a host asks for it', () => {
      const event = unwrap(Event.create(newEvent({ startsAt: STARTS_AT }), EVENT_ID, CREATED_AT))

      expect(event.scheduledOpenAt).toBeNull()
      expect(event.scheduledCloseAt).toBeNull()
    })

    it('keeps the two instants the host chose', () => {
      const event = unwrap(
        anEvent().reschedule({ scheduledOpenAt: OPEN_AT, scheduledCloseAt: CLOSE_AT }, ARMED_AT),
      )

      expect(event.scheduledOpenAt).toBe(OPEN_AT)
      expect(event.scheduledCloseAt).toBe(CLOSE_AT)
    })

    it('accepts an opening with no closing, for a host who will close it themselves', () => {
      const event = unwrap(
        anEvent().reschedule({ scheduledOpenAt: OPEN_AT, scheduledCloseAt: null }, ARMED_AT),
      )

      expect(event.scheduledOpenAt).toBe(OPEN_AT)
      expect(event.scheduledCloseAt).toBeNull()
    })

    it('accepts a closing with no opening, for a host who opens the doors by hand', () => {
      const event = unwrap(
        anEvent().reschedule({ scheduledOpenAt: null, scheduledCloseAt: CLOSE_AT }, ARMED_AT),
      )

      expect(event.scheduledOpenAt).toBeNull()
      expect(event.scheduledCloseAt).toBe(CLOSE_AT)
    })

    it('clears both halves, which is how a host turns the schedule off', () => {
      const event = unwrap(
        scheduled().reschedule({ scheduledOpenAt: null, scheduledCloseAt: null }, ARMED_AT),
      )

      expect(event.scheduledOpenAt).toBeNull()
      expect(event.scheduledCloseAt).toBeNull()
    })

    it('refuses a closing before the opening', () => {
      const result = anEvent().reschedule(
        { scheduledOpenAt: CLOSE_AT, scheduledCloseAt: OPEN_AT },
        ARMED_AT,
      )

      expect(!result.ok && result.error.code).toBe('event.scheduleOutOfOrder')
    })

    it('refuses a closing at the same instant as the opening', () => {
      const result = anEvent().reschedule(
        { scheduledOpenAt: OPEN_AT, scheduledCloseAt: OPEN_AT },
        ARMED_AT,
      )

      expect(!result.ok && result.error.code).toBe('event.scheduleOutOfOrder')
    })

    it('refuses an unreadable opening rather than storing an invalid date', () => {
      const result = anEvent().reschedule(
        { scheduledOpenAt: new Date('pas une date'), scheduledCloseAt: null },
        ARMED_AT,
      )

      expect(!result.ok && result.error.code).toBe('event.scheduleInvalid')
    })

    it('refuses an unreadable closing even when the opening is fine', () => {
      const result = anEvent().reschedule(
        { scheduledOpenAt: OPEN_AT, scheduledCloseAt: new Date('pas une date') },
        ARMED_AT,
      )

      expect(!result.ok && result.error.code).toBe('event.scheduleInvalid')
    })

    it('refuses to arm a timer on an archived event', () => {
      const result = anEvent({ status: 'archived' }).reschedule(
        { scheduledOpenAt: OPEN_AT, scheduledCloseAt: CLOSE_AT },
        ARMED_AT,
      )

      expect(!result.ok && result.error.code).toBe('event.immutable')
    })
  })

  /**
   * The likeliest host error with this feature, and the one every layer used to accept:
   * it is 21:30, the party is running, the host arms the closing and picks 02:00 with
   * today's date still in the field.
   */
  describe('an instant that has already gone by', () => {
    const HALF_PAST_NINE = new Date('2026-06-20T21:30:00.000Z')
    /** 02:00 **today**, which is what the date picker offers before it is advanced. */
    const TWO_AM_TODAY = new Date('2026-06-20T02:00:00.000Z')

    it('refuses a closing the host meant for tomorrow morning', () => {
      const result = anEvent({ status: 'live' }).reschedule(
        { scheduledOpenAt: null, scheduledCloseAt: TWO_AM_TODAY },
        HALF_PAST_NINE,
      )

      expect(!result.ok && result.error.code).toBe('event.scheduleInPast')
    })

    it('refuses an opening in the past, which would let guests in before the host meant to', () => {
      const result = anEvent().reschedule(
        { scheduledOpenAt: TWO_AM_TODAY, scheduledCloseAt: null },
        HALF_PAST_NINE,
      )

      expect(!result.ok && result.error.code).toBe('event.scheduleInPast')
    })

    it('reports it as a parse failure, so the API answers 400', () => {
      const result = anEvent({ status: 'live' }).reschedule(
        { scheduledOpenAt: null, scheduledCloseAt: TWO_AM_TODAY },
        HALF_PAST_NINE,
      )

      expect(!result.ok && result.error.kind).toBe('invalid')
    })

    it('accepts the minute the host is standing in', () => {
      // Judged to the minute: they picked 21:30 at 21:29:55 and the request landed at
      // 21:30:40. Refusing that would be an error message for a correct instruction.
      const result = anEvent({ status: 'live' }).reschedule(
        { scheduledOpenAt: null, scheduledCloseAt: HALF_PAST_NINE },
        new Date('2026-06-20T21:30:40.000Z'),
      )

      expect(result.ok).toBe(true)
    })

    it('refuses the minute before that one', () => {
      const result = anEvent({ status: 'live' }).reschedule(
        { scheduledOpenAt: null, scheduledCloseAt: new Date('2026-06-20T21:29:00.000Z') },
        new Date('2026-06-20T21:30:40.000Z'),
      )

      expect(!result.ok && result.error.code).toBe('event.scheduleInPast')
    })

    it('still lets a stored instant age past, which is what a missed window is', () => {
      // The guard judges once, when the host sets it. Nothing re-validates a stored
      // instant, so an 18:00 opening the server slept through is still due at 18:07.
      const armed = unwrap(
        anEvent().reschedule({ scheduledOpenAt: OPEN_AT, scheduledCloseAt: null }, ARMED_AT),
      )

      expect(armed.applySchedule(SEVEN_MINUTES_LATE).applied).toEqual(['open'])
    })
  })

  describe('what is due', () => {
    it('has nothing due when no schedule was ever set', () => {
      expect(anEvent().hasDueSchedule(CLOSE_AT)).toBe(false)
    })

    it('is not due before the instant', () => {
      expect(scheduled().isDueToOpen(STARTS_AT)).toBe(false)
      expect(scheduled().isDueToClose(OPEN_AT)).toBe(false)
    })

    it('is due at the instant itself', () => {
      expect(scheduled().isDueToOpen(OPEN_AT)).toBe(true)
      expect(scheduled().isDueToClose(CLOSE_AT)).toBe(true)
    })

    it('is still due long after a missed instant, because a deadline does not expire', () => {
      expect(scheduled().isDueToOpen(SEVEN_MINUTES_LATE)).toBe(true)
    })

    it('has something due as soon as either half has passed', () => {
      const openOnly = anEvent({ scheduledOpenAt: OPEN_AT })
      const closeOnly = anEvent({ scheduledCloseAt: CLOSE_AT })

      expect(openOnly.hasDueSchedule(OPEN_AT)).toBe(true)
      expect(closeOnly.hasDueSchedule(CLOSE_AT)).toBe(true)
      expect(closeOnly.hasDueSchedule(OPEN_AT)).toBe(false)
    })
  })

  describe('applySchedule', () => {
    it('changes nothing while both instants are still ahead', () => {
      const outcome = scheduled().applySchedule(STARTS_AT)

      expect(outcome.applied).toEqual([])
      expect(outcome.refused).toEqual([])
      expect(outcome.event.status).toBe('draft')
      expect(outcome.event.scheduledOpenAt).toBe(OPEN_AT)
    })

    it('opens the doors when the opening instant has passed', () => {
      const outcome = scheduled().applySchedule(OPEN_AT)

      expect(outcome.applied).toEqual(['open'])
      expect(outcome.event.status).toBe('live')
    })

    it('opens an event whose instant was missed while the server was down', () => {
      // The reason this is a sweep and not a timer per event: nobody was listening at
      // 18:00, and the party must still be open when something next looks at 18:07.
      const outcome = scheduled().applySchedule(SEVEN_MINUTES_LATE)

      expect(outcome.applied).toEqual(['open'])
      expect(outcome.event.status).toBe('live')
    })

    it('spends the opening instant and leaves the closing one alone', () => {
      const outcome = scheduled().applySchedule(OPEN_AT)

      expect(outcome.event.scheduledOpenAt).toBeNull()
      expect(outcome.event.scheduledCloseAt).toBe(CLOSE_AT)
    })

    it('closes the event when the closing instant has passed', () => {
      const event = anEvent({ status: 'live', scheduledCloseAt: CLOSE_AT })

      const outcome = event.applySchedule(CLOSE_AT)

      expect(outcome.applied).toEqual(['close'])
      expect(outcome.event.status).toBe('closed')
      expect(outcome.event.scheduledCloseAt).toBeNull()
    })

    it('starts the retention clock at the moment the sweep closed it', () => {
      const event = anEvent({ status: 'live', scheduledCloseAt: CLOSE_AT })

      const outcome = event.applySchedule(REALLY_ENDED_AT)

      expect(outcome.event.closedAt).toBe(REALLY_ENDED_AT)
    })

    it('catches up on a whole evening in one pass and lands closed, not open', () => {
      // The box was off from before the party until after it. Opening an event that
      // finished two hours ago and leaving it open is worse than never opening it.
      const outcome = scheduled().applySchedule(REALLY_ENDED_AT)

      expect(outcome.applied).toEqual(['open', 'close'])
      expect(outcome.event.status).toBe('closed')
      expect(outcome.event.scheduledOpenAt).toBeNull()
      expect(outcome.event.scheduledCloseAt).toBeNull()
    })

    it('does not reopen an archived event because a timestamp passed', () => {
      const event = anEvent({ status: 'archived', scheduledOpenAt: OPEN_AT })

      const outcome = event.applySchedule(OPEN_AT)

      expect(outcome.applied).toEqual([])
      expect(outcome.refused).toEqual(['open'])
      expect(outcome.event.status).toBe('archived')
    })

    it('drops a schedule the lifecycle will never accept instead of retrying it forever', () => {
      const event = anEvent({ status: 'archived', scheduledOpenAt: OPEN_AT })

      const outcome = event.applySchedule(OPEN_AT)

      expect(outcome.event.scheduledOpenAt).toBeNull()
    })

    it('refuses to close an event that never opened, because draft has no way there', () => {
      const event = anEvent({ status: 'draft', scheduledCloseAt: CLOSE_AT })

      const outcome = event.applySchedule(CLOSE_AT)

      expect(outcome.refused).toEqual(['close'])
      expect(outcome.event.status).toBe('draft')
    })

    it('reports an already-live event as opened rather than dropping the instant', () => {
      const event = anEvent({ status: 'live', scheduledOpenAt: OPEN_AT })

      const outcome = event.applySchedule(OPEN_AT)

      expect(outcome.applied).toEqual(['open'])
      expect(outcome.event.status).toBe('live')
    })

    it('changes nothing the second time it runs', () => {
      const once = scheduled().applySchedule(REALLY_ENDED_AT)

      const twice = once.event.applySchedule(REALLY_ENDED_AT)

      expect(twice.applied).toEqual([])
      expect(twice.refused).toEqual([])
      expect(twice.event.toProps()).toEqual(once.event.toProps())
    })
  })

  /**
   * Discarding a refused instant is right — retrying an impossible transition every few
   * minutes forever is worse — but it deletes something the host typed while they are
   * not looking, so it has to leave a mark they can read.
   */
  describe('a schedule the lifecycle threw away', () => {
    it('records when it happened, so the host is not left with an unexplained blank', () => {
      const event = anEvent({ status: 'archived', scheduledOpenAt: OPEN_AT })

      const outcome = event.applySchedule(SEVEN_MINUTES_LATE)

      expect(outcome.event.scheduleDiscardedAt).toBe(SEVEN_MINUTES_LATE)
    })

    it('records the close a draft event could never have honoured', () => {
      const event = anEvent({ status: 'draft', scheduledCloseAt: CLOSE_AT })

      const outcome = event.applySchedule(REALLY_ENDED_AT)

      expect(outcome.event.scheduleDiscardedAt).toBe(REALLY_ENDED_AT)
    })

    it('leaves no mark when every due instant was honoured', () => {
      const outcome = scheduled().applySchedule(REALLY_ENDED_AT)

      expect(outcome.event.scheduleDiscardedAt).toBeNull()
    })

    it('is cleared when the host saves a schedule, which is them answering the notice', () => {
      const discarded = anEvent({ status: 'live', scheduleDiscardedAt: SEVEN_MINUTES_LATE })

      const rearmed = unwrap(
        discarded.reschedule({ scheduledOpenAt: null, scheduledCloseAt: CLOSE_AT }, ARMED_AT),
      )

      expect(rearmed.scheduleDiscardedAt).toBeNull()
    })

    it('is cleared by saving an empty schedule, so the notice can be dismissed', () => {
      const discarded = anEvent({ status: 'live', scheduleDiscardedAt: SEVEN_MINUTES_LATE })

      const cleared = unwrap(
        discarded.reschedule({ scheduledOpenAt: null, scheduledCloseAt: null }, ARMED_AT),
      )

      expect(cleared.scheduleDiscardedAt).toBeNull()
    })

    it('survives a refusal, so a rejected save does not swallow the notice', () => {
      const discarded = anEvent({ status: 'live', scheduleDiscardedAt: SEVEN_MINUTES_LATE })

      const refused = discarded.reschedule(
        { scheduledOpenAt: CLOSE_AT, scheduledCloseAt: OPEN_AT },
        ARMED_AT,
      )

      expect(refused.ok).toBe(false)
      expect(discarded.scheduleDiscardedAt).toBe(SEVEN_MINUTES_LATE)
    })
  })
})

/**
 * The live window (roadmap §10.5 / G2-05). `closed → live` is a legal transition and
 * reopening clears `closedAt`, so without a bound on it a host who presses the button once
 * a month keeps a public wall and its media for ever. For an event that belongs to a client
 * the bound is `max_live_days`, counted from the **first** time the event went live.
 */
describe('Event live window', () => {
  const OPENED_AT = new Date('2026-06-20T18:00:00.000Z')
  const MAX_THREE_DAYS = unwrap(ClientCeilings.create({ maxLiveDays: 3 }))
  /** Exactly `OPENED_AT` + 3 days: the deadline itself. */
  const DEADLINE = new Date('2026-06-23T18:00:00.000Z')
  const JUST_BEFORE_DEADLINE = new Date(DEADLINE.getTime() - 1)
  const A_MONTH_ON = new Date('2026-07-20T18:00:00.000Z')
  const CLIENT = asClientId('client-1')

  describe('opened_at', () => {
    it('records when the event first went live', () => {
      const live = unwrap(anEvent({ status: 'draft' }).goLive(OPENED_AT))

      expect(live.openedAt).toBe(OPENED_AT)
    })

    it('records it for an event with no client too, which is the same fact about the same event', () => {
      const live = unwrap(anEvent({ status: 'draft', clientId: null }).goLive(OPENED_AT, null))

      expect(live.openedAt).toBe(OPENED_AT)
    })

    it('keeps it through a close, because closing does not end the window', () => {
      const live = unwrap(anEvent({ status: 'live', openedAt: OPENED_AT }).close(ENDED_AT))

      expect(live.openedAt).toBe(OPENED_AT)
    })

    it('does not restamp it when a closed event reopens: the window counts from the first opening', () => {
      const closed = anEvent({ status: 'closed', openedAt: OPENED_AT, closedAt: ENDED_AT })

      const reopened = unwrap(closed.goLive(new Date('2026-06-21T03:00:00.000Z')))

      expect(reopened.openedAt).toBe(OPENED_AT)
    })

    it('does not move it on a repeated opening of an event that is already live', () => {
      const live = anEvent({ status: 'live', openedAt: OPENED_AT })

      const again = unwrap(live.goLive(new Date('2026-06-21T03:00:00.000Z')))

      expect(again.openedAt).toBe(OPENED_AT)
    })

    it('stamps a closed event that has none, which is one that predates the column', () => {
      const closed = anEvent({ status: 'closed', openedAt: null, closedAt: ENDED_AT })

      const reopened = unwrap(closed.goLive(WENT_LIVE_AT))

      expect(reopened.openedAt).toBe(WENT_LIVE_AT)
    })

    it('stays empty for an event archived without ever opening', () => {
      const archived = unwrap(anEvent({ status: 'draft' }).archive(ENDED_AT))

      expect(archived.openedAt).toBeNull()
    })
  })

  describe('closed → live under a client ceiling', () => {
    const closedEvent = (): Event =>
      anEvent({ status: 'closed', openedAt: OPENED_AT, closedAt: ENDED_AT, clientId: CLIENT })

    it('is allowed one millisecond before opened_at + max_live_days', () => {
      const result = closedEvent().goLive(JUST_BEFORE_DEADLINE, MAX_THREE_DAYS)

      expect(result.ok).toBe(true)
    })

    it('is refused 403 client.liveWindowOver at exactly opened_at + max_live_days', () => {
      const result = closedEvent().goLive(DEADLINE, MAX_THREE_DAYS)

      expect(!result.ok && result.error.code).toBe('client.liveWindowOver')
      expect(!result.ok && result.error.kind).toBe('forbidden')
    })

    it('is refused for ever afterwards, a month on', () => {
      const result = closedEvent().goLive(A_MONTH_ON, MAX_THREE_DAYS)

      expect(!result.ok && result.error.code).toBe('client.liveWindowOver')
    })

    it('does not change the event when it refuses', () => {
      const event = closedEvent()

      event.goLive(DEADLINE, MAX_THREE_DAYS)

      expect(event.status).toBe('closed')
      expect(event.closedAt).toBe(ENDED_AT)
    })

    it('is not refused for an event with no client: reopening a month later works exactly as before', () => {
      const closed = anEvent({ status: 'closed', openedAt: OPENED_AT, closedAt: ENDED_AT })

      const result = closed.goLive(A_MONTH_ON)

      expect(result.ok).toBe(true)
    })

    it('is not refused by a client with no max_live_days, however long ago it opened', () => {
      const result = closedEvent().goLive(
        new Date('2036-06-20T18:00:00.000Z'),
        ClientCeilings.unlimited(),
      )

      expect(result.ok).toBe(true)
    })

    it('still lets the event close, whatever the window says', () => {
      const live = anEvent({ status: 'live', openedAt: OPENED_AT, clientId: CLIENT })

      const result = live.close(A_MONTH_ON, MAX_THREE_DAYS)

      expect(result.ok).toBe(true)
    })

    it('still lets the event be archived, whatever the window says', () => {
      const result = closedEvent().archive(A_MONTH_ON, MAX_THREE_DAYS)

      expect(result.ok).toBe(true)
    })

    it('leaves a repeated opening of an event that is already live alone, since it changes nothing', () => {
      const live = anEvent({ status: 'live', openedAt: OPENED_AT, clientId: CLIENT })

      const result = live.goLive(A_MONTH_ON, MAX_THREE_DAYS)

      expect(result.ok).toBe(true)
    })

    it('says an archived event cannot reopen with the lifecycle error, before any ceiling is asked', () => {
      const archived = anEvent({ status: 'archived', openedAt: OPENED_AT, clientId: CLIENT })

      const result = archived.goLive(DEADLINE, MAX_THREE_DAYS)

      expect(!result.ok && result.error.code).toBe('event.illegalTransition')
    })
  })

  describe('draft → live under live_allowed = 0', () => {
    const QUARANTINED = unwrap(ClientCeilings.create({ liveAllowed: false }))

    it('is refused 403 client.liveNotAllowed', () => {
      const result = anEvent({ status: 'draft', clientId: CLIENT }).goLive(
        WENT_LIVE_AT,
        QUARANTINED,
      )

      expect(!result.ok && result.error.code).toBe('client.liveNotAllowed')
      expect(!result.ok && result.error.kind).toBe('forbidden')
    })

    it('leaves the draft a draft, with no opened_at', () => {
      const draft = anEvent({ status: 'draft', clientId: CLIENT })

      draft.goLive(WENT_LIVE_AT, QUARANTINED)

      expect(draft.status).toBe('draft')
      expect(draft.openedAt).toBeNull()
    })

    it('refuses a reopening too, because a quarantined client may not be live at all', () => {
      const closed = anEvent({ status: 'closed', openedAt: OPENED_AT, closedAt: ENDED_AT })

      const result = closed.goLive(JUST_BEFORE_DEADLINE, QUARANTINED)

      expect(!result.ok && result.error.code).toBe('client.liveNotAllowed')
    })

    it('does not stop an event that is already live from carrying on, nor from closing', () => {
      const live = anEvent({ status: 'live', openedAt: OPENED_AT })

      expect(live.goLive(WENT_LIVE_AT, QUARANTINED).ok).toBe(true)
      expect(live.close(ENDED_AT, QUARANTINED).ok).toBe(true)
    })

    it('does not stop a draft from being archived', () => {
      expect(anEvent({ status: 'draft' }).archive(ENDED_AT, QUARANTINED).ok).toBe(true)
    })
  })

  describe('isLiveWindowOver', () => {
    it('is true for a live event of a client at exactly its deadline', () => {
      const live = anEvent({ status: 'live', openedAt: OPENED_AT, clientId: CLIENT })

      expect(live.isLiveWindowOver(DEADLINE, MAX_THREE_DAYS)).toBe(true)
    })

    it('is false one millisecond before it', () => {
      const live = anEvent({ status: 'live', openedAt: OPENED_AT, clientId: CLIENT })

      expect(live.isLiveWindowOver(JUST_BEFORE_DEADLINE, MAX_THREE_DAYS)).toBe(false)
    })

    it('is false for an event with no client, which has no window', () => {
      const live = anEvent({ status: 'live', openedAt: OPENED_AT })

      expect(live.isLiveWindowOver(new Date('2036-06-20T18:00:00.000Z'), null)).toBe(false)
    })

    it.each<EventStatus>(['draft', 'closed', 'archived'])(
      'is false for a %s event: only a live one has a wall to take down',
      (status) => {
        const event = anEvent({ status, openedAt: OPENED_AT, clientId: CLIENT })

        expect(event.isLiveWindowOver(DEADLINE, MAX_THREE_DAYS)).toBe(false)
      },
    )
  })

  describe('recordOpening', () => {
    it('stamps a live event that has no opening with the moment it is recorded', () => {
      const live = anEvent({ status: 'live', openedAt: null, clientId: CLIENT })

      expect(live.recordOpening(A_MONTH_ON)?.openedAt).toBe(A_MONTH_ON)
    })

    it('has nothing to record for a live event that already has one, and never moves it', () => {
      const live = anEvent({ status: 'live', openedAt: OPENED_AT, clientId: CLIENT })

      expect(live.recordOpening(A_MONTH_ON)).toBeNull()
    })

    it.each<EventStatus>(['draft', 'closed', 'archived'])(
      'has nothing to record for a %s event, which is not running',
      (status) => {
        expect(anEvent({ status, openedAt: null }).recordOpening(A_MONTH_ON)).toBeNull()
      },
    )

    it('leaves the status and everything else alone', () => {
      const live = anEvent({ status: 'live', openedAt: null, clientId: CLIENT })

      const recorded = live.recordOpening(A_MONTH_ON)

      expect(recorded?.status).toBe('live')
      expect(recorded?.closedAt).toBeNull()
    })
  })

  describe('expireLiveWindow', () => {
    const live = (): Event =>
      anEvent({ status: 'live', openedAt: OPENED_AT, closedAt: null, clientId: CLIENT })

    it('closes a live event at exactly opened_at + max_live_days, stamping closedAt with the moment it acted', () => {
      const closed = live().expireLiveWindow(DEADLINE, MAX_THREE_DAYS)

      expect(closed?.status).toBe('closed')
      expect(closed?.closedAt).toBe(DEADLINE)
    })

    it('closes it late as well, and starts the retention clock at the moment it acted, not at the deadline', () => {
      const closed = live().expireLiveWindow(A_MONTH_ON, MAX_THREE_DAYS)

      expect(closed?.closedAt).toBe(A_MONTH_ON)
    })

    it('does nothing one millisecond before the deadline', () => {
      expect(live().expireLiveWindow(JUST_BEFORE_DEADLINE, MAX_THREE_DAYS)).toBeNull()
    })

    it('does nothing for an event with no client or a client with no max_live_days', () => {
      expect(live().expireLiveWindow(A_MONTH_ON, null)).toBeNull()
      expect(live().expireLiveWindow(A_MONTH_ON, ClientCeilings.unlimited())).toBeNull()
    })

    it('does nothing for an event that is not live', () => {
      const closed = anEvent({ status: 'closed', openedAt: OPENED_AT, closedAt: ENDED_AT })

      expect(closed.expireLiveWindow(A_MONTH_ON, MAX_THREE_DAYS)).toBeNull()
    })

    it('leaves opened_at alone, so the latest purge date does not move', () => {
      expect(live().expireLiveWindow(A_MONTH_ON, MAX_THREE_DAYS)?.openedAt).toBe(OPENED_AT)
    })

    it('leaves the original untouched', () => {
      const original = live()

      original.expireLiveWindow(DEADLINE, MAX_THREE_DAYS)

      expect(original.status).toBe('live')
    })
  })

  describe('a scheduled opening', () => {
    const QUARANTINED = unwrap(ClientCeilings.create({ liveAllowed: false }))

    const scheduledOpen = (overrides: Partial<EventProps> = {}): Event =>
      anEvent({ clientId: CLIENT, scheduledOpenAt: DEADLINE, ...overrides })

    it('is refused and reported when the client may not go live, and the draft stays a draft', () => {
      const outcome = scheduledOpen({ status: 'draft' }).applySchedule(DEADLINE, QUARANTINED)

      expect(outcome.applied).toEqual([])
      expect(outcome.refused).toEqual(['open'])
      expect(outcome.event.status).toBe('draft')
      expect(outcome.event.openedAt).toBeNull()
    })

    it('leaves the host a notice that the schedule was thrown away, and spends the instant', () => {
      const outcome = scheduledOpen({ status: 'draft' }).applySchedule(DEADLINE, QUARANTINED)

      expect(outcome.event.scheduleDiscardedAt).toBe(DEADLINE)
      expect(outcome.event.scheduledOpenAt).toBeNull()
    })

    it('is refused and reported when the live window is over, so a schedule cannot reopen a closed event', () => {
      const outcome = scheduledOpen({
        status: 'closed',
        openedAt: OPENED_AT,
        closedAt: ENDED_AT,
      }).applySchedule(DEADLINE, MAX_THREE_DAYS)

      expect(outcome.refused).toEqual(['open'])
      expect(outcome.event.status).toBe('closed')
    })

    it('opens a draft inside the window and records opened_at, as the manual path does', () => {
      const outcome = scheduledOpen({ status: 'draft' }).applySchedule(DEADLINE, MAX_THREE_DAYS)

      expect(outcome.applied).toEqual(['open'])
      expect(outcome.event.openedAt).toBe(DEADLINE)
    })

    it('behaves exactly as before when no ceilings are passed', () => {
      const outcome = anEvent({
        status: 'closed',
        openedAt: OPENED_AT,
        closedAt: ENDED_AT,
        scheduledOpenAt: DEADLINE,
      }).applySchedule(new Date('2036-06-20T18:00:00.000Z'))

      expect(outcome.applied).toEqual(['open'])
    })

    it('still closes on schedule under a ceiling that would refuse an opening', () => {
      const outcome = anEvent({
        status: 'live',
        openedAt: OPENED_AT,
        scheduledCloseAt: DEADLINE,
      }).applySchedule(
        DEADLINE,
        unwrap(ClientCeilings.create({ liveAllowed: false, maxLiveDays: 1 })),
      )

      expect(outcome.applied).toEqual(['close'])
    })
  })
})

describe('Event quota under a client ceiling', () => {
  const LOWERED = unwrap(ClientCeilings.create({ maxEventQuotaBytes: 600 }))

  it('has room for what fits the lowered quota and none for a byte more', () => {
    const event = anEvent({ quotaBytes: 1_000 })

    expect(event.hasQuotaFor(100, 500, LOWERED)).toBe(true)
    expect(event.hasQuotaFor(101, 500, LOWERED)).toBe(false)
  })

  it('judges by the stored quota when no ceilings are passed, as it always did', () => {
    expect(anEvent({ quotaBytes: 1_000 }).hasQuotaFor(500, 500)).toBe(true)
  })

  it('reports what is left of the lowered quota, never negative', () => {
    const event = anEvent({ quotaBytes: 1_000 })

    expect(event.remainingQuota(500, LOWERED)).toBe(100)
    expect(event.remainingQuota(900, LOWERED)).toBe(0)
    expect(event.remainingQuota(500)).toBe(500)
  })
})

describe('Event.effectiveQuotaBytes', () => {
  it('is the event’s own quota for an event with no client', () => {
    expect(anEvent({ quotaBytes: 5_000 }).effectiveQuotaBytes(null)).toBe(5_000)
  })

  it('is the event’s own quota under a client with no max_event_quota_bytes', () => {
    expect(anEvent({ quotaBytes: 5_000 }).effectiveQuotaBytes(ClientCeilings.unlimited())).toBe(
      5_000,
    )
  })

  it('is lowered to the client’s max_event_quota_bytes, which an operator may have lowered since', () => {
    const ceilings = unwrap(ClientCeilings.create({ maxEventQuotaBytes: 2_000 }))

    expect(anEvent({ quotaBytes: 5_000 }).effectiveQuotaBytes(ceilings)).toBe(2_000)
  })

  it('is never raised to the ceiling', () => {
    const ceilings = unwrap(ClientCeilings.create({ maxEventQuotaBytes: 9_000 }))

    expect(anEvent({ quotaBytes: 5_000 }).effectiveQuotaBytes(ceilings)).toBe(5_000)
  })
})

describe('Event.acceptsClips', () => {
  const noClips = unwrap(ClientCeilings.create({ clipsAllowed: false }))
  const withEvents = EventSettings.default()
  const hostAllows = unwrap(withEvents.with({ allowClips: true }))
  const hostForbids = unwrap(withEvents.with({ allowClips: false }))

  it('follows the host’s switch for an event with no client', () => {
    expect(anEvent({ settings: hostAllows }).acceptsClips(null)).toBe(true)
    expect(anEvent({ settings: hostForbids }).acceptsClips(null)).toBe(false)
  })

  it('is refused when the client’s plan has no clips, whatever the host’s switch says', () => {
    // The downgrade case: the event was created with video on and the plan lost it since.
    expect(anEvent({ settings: hostAllows }).acceptsClips(noClips)).toBe(false)
  })

  it('needs the host’s switch even when the client’s plan allows clips', () => {
    expect(anEvent({ settings: hostForbids }).acceptsClips(ClientCeilings.unlimited())).toBe(false)
    expect(anEvent({ settings: hostAllows }).acceptsClips(ClientCeilings.unlimited())).toBe(true)
  })
})

describe('Event.acceptsChannels', () => {
  const noChannels = unwrap(ClientCeilings.create({ channelsAllowed: false }))
  const hostAllows = unwrap(EventSettings.default().with({ allowTelegram: true }))
  const hostForbids = unwrap(EventSettings.default().with({ allowTelegram: false }))

  it('is off by default: a host who never asked has no group connected', () => {
    expect(anEvent({}).acceptsChannels(null)).toBe(false)
    expect(anEvent({}).acceptsChannels(ClientCeilings.unlimited())).toBe(false)
  })

  it('follows the host’s switch for an event with no client', () => {
    expect(anEvent({ settings: hostAllows }).acceptsChannels(null)).toBe(true)
    expect(anEvent({ settings: hostForbids }).acceptsChannels(null)).toBe(false)
  })

  it('is refused when the client’s plan has no channels, whatever the host’s switch says', () => {
    expect(anEvent({ settings: hostAllows }).acceptsChannels(noChannels)).toBe(false)
  })

  it('needs the host’s switch even when the client’s plan allows channels', () => {
    expect(anEvent({ settings: hostForbids }).acceptsChannels(ClientCeilings.unlimited())).toBe(
      false,
    )
    expect(anEvent({ settings: hostAllows }).acceptsChannels(ClientCeilings.unlimited())).toBe(true)
  })
})

describe('Event.liveWindowEnd', () => {
  const threeDays = unwrap(ClientCeilings.create({ maxLiveDays: 3 }))

  it('is the first opening plus max_live_days, the instant the sweep acts on', () => {
    const event = anEvent({ status: 'live', openedAt: WENT_LIVE_AT })

    expect(event.liveWindowEnd(threeDays)).toEqual(new Date('2026-06-23T18:00:00.000Z'))
  })

  it('is nothing for an event with no client', () => {
    expect(anEvent({ status: 'live', openedAt: WENT_LIVE_AT }).liveWindowEnd(null)).toBeNull()
  })

  it('is nothing for a client with no live window', () => {
    const event = anEvent({ status: 'live', openedAt: WENT_LIVE_AT })

    expect(event.liveWindowEnd(ClientCeilings.unlimited())).toBeNull()
  })

  it('is nothing for an event that has never opened, because its window has not started', () => {
    expect(anEvent({ status: 'draft', openedAt: null }).liveWindowEnd(threeDays)).toBeNull()
  })
})
