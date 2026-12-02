import { describe, expect, it } from 'vitest'
import {
  EVENT_STATUSES,
  acceptsGuests,
  acceptsTestGuest,
  acceptsTestUpload,
  servesWallPreparation,
  acceptsUploads,
  allowedTransitionsFrom,
  allowsAnnouncementWrites,
  allowsModeration,
  canTransition,
  isEventStatus,
  isMutable,
  retentionApplies,
  servesWall,
  showsAnnouncements,
  type EventStatus,
} from './eventStatus'

const ALLOWED: [EventStatus, EventStatus][] = [
  ['draft', 'live'],
  ['draft', 'archived'],
  ['live', 'closed'],
  ['live', 'archived'],
  ['closed', 'live'],
  ['closed', 'archived'],
]

const REFUSED: [EventStatus, EventStatus][] = [
  ['draft', 'closed'],
  ['live', 'draft'],
  ['closed', 'draft'],
  ['archived', 'draft'],
  ['archived', 'live'],
  ['archived', 'closed'],
]

const ALL_STATUSES: EventStatus[] = [...EVENT_STATUSES]

describe('event lifecycle transitions', () => {
  it.each(ALLOWED)('lets a host move an event from %s to %s', (from, to) => {
    expect(canTransition(from, to)).toBe(true)
  })

  it.each(REFUSED)('refuses to move an event from %s to %s', (from, to) => {
    expect(canTransition(from, to)).toBe(false)
  })

  it.each(ALL_STATUSES)('treats %s to itself as an idempotent no-op', (status) => {
    expect(canTransition(status, status)).toBe(true)
  })

  it.each<[EventStatus, EventStatus[]]>([
    ['draft', ['live', 'archived']],
    ['live', ['closed', 'archived']],
    ['closed', ['live', 'archived']],
    ['archived', []],
  ])('offers exactly one set of next steps from %s', (from, expected) => {
    expect(allowedTransitionsFrom(from)).toEqual(expected)
  })
})

describe('isEventStatus', () => {
  it.each(ALL_STATUSES)('recognises %s', (status) => {
    expect(isEventStatus(status)).toBe(true)
  })

  it.each([['LIVE'], ['pending'], [''], [42], [null], [undefined], [{ status: 'live' }]])(
    'refuses %p, which a stored row or a query string could still contain',
    (value: unknown) => {
      expect(isEventStatus(value)).toBe(false)
    },
  )
})

describe('capabilities by status', () => {
  it.each<[EventStatus, boolean]>([
    ['draft', false],
    ['live', true],
    ['closed', false],
    ['archived', false],
  ])('only a live event accepts a guest upload (%s: %s)', (status, expected) => {
    expect(acceptsUploads(status)).toBe(expected)
  })

  it.each<[EventStatus, boolean]>([
    ['draft', false],
    ['live', true],
    ['closed', false],
    ['archived', false],
  ])('only a live event issues a guest a device token (%s: %s)', (status, expected) => {
    expect(acceptsGuests(status)).toBe(expected)
  })

  it.each<[EventStatus, boolean]>([
    ['draft', true],
    ['live', true],
    ['closed', false],
    ['archived', false],
  ])('lets the rehearsal’s guest in a draft and a live event only (%s: %s)', (status, expected) => {
    expect(acceptsTestGuest(status)).toBe(expected)
  })

  it.each<[EventStatus, boolean]>([
    ['draft', true],
    ['live', true],
    ['closed', false],
    ['archived', false],
  ])(
    'takes the rehearsal’s photograph in a draft and a live event only (%s: %s)',
    (status, expected) => {
      expect(acceptsTestUpload(status)).toBe(expected)
    },
  )

  it.each<[EventStatus, boolean]>([
    ['draft', true],
    ['live', false],
    ['closed', false],
    ['archived', false],
  ])('serves the wall in preparation mode for a draft only (%s: %s)', (status, expected) => {
    expect(servesWallPreparation(status)).toBe(expected)
  })

  it('leaves the real doors as they were: a draft still takes no guest and no upload', () => {
    expect(acceptsGuests('draft')).toBe(false)
    expect(acceptsUploads('draft')).toBe(false)
    expect(servesWall('draft')).toBe(false)
  })

  it.each<[EventStatus, boolean]>([
    ['draft', false],
    ['live', true],
    ['closed', true],
    ['archived', false],
  ])(
    'keeps the wall playing after the party but not once archived (%s: %s)',
    (status, expected) => {
      expect(servesWall(status)).toBe(expected)
    },
  )

  it.each<[EventStatus, boolean]>([
    ['draft', true],
    ['live', true],
    ['closed', false],
    ['archived', false],
  ])(
    'lets announcements be written while the evening is prepared or on (%s: %s)',
    (status, expected) => {
      expect(allowsAnnouncementWrites(status)).toBe(expected)
    },
  )

  it.each<[EventStatus, boolean]>([
    ['draft', false],
    ['live', true],
    ['closed', false],
    ['archived', false],
  ])('shows announcements on a live wall only (%s: %s)', (status, expected) => {
    expect(showsAnnouncements(status)).toBe(expected)
  })

  it.each<[EventStatus, boolean]>([
    ['draft', true],
    ['live', true],
    ['closed', true],
    ['archived', false],
  ])('allows moderation until the event is archived (%s: %s)', (status, expected) => {
    expect(allowsModeration(status)).toBe(expected)
  })

  it.each<[EventStatus, boolean]>([
    ['draft', true],
    ['live', true],
    ['closed', true],
    ['archived', false],
  ])('freezes name, settings and join code once archived (%s: %s)', (status, expected) => {
    expect(isMutable(status)).toBe(expected)
  })

  it.each<[EventStatus, boolean]>([
    ['draft', false],
    ['live', false],
    ['closed', true],
    ['archived', true],
  ])('starts the retention clock only once the event has ended (%s: %s)', (status, expected) => {
    expect(retentionApplies(status)).toBe(expected)
  })
})

/**
 * SEC-05. A known device that replays `POST /api/join` with a display name is renamed by `joinEvent`
 * under `acceptsGuests()`, while `renameGuest` demands `acceptsUploads()`. The join path is therefore
 * exactly as open as the rename path only as long as the two predicates agree: a status that opened
 * one and not the other would let the join form do what the rename route refuses (or the reverse).
 */
describe('a guest may join exactly when a guest may upload (SEC-05)', () => {
  it.each(EVENT_STATUSES)('agrees on %s', (status) => {
    expect(acceptsGuests(status)).toBe(acceptsUploads(status))
  })
})
