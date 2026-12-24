import { describe, expect, it } from 'vitest'
import type { InviteSchedule } from '../guestInvites/inviteStateOf'
import { DEFAULT_RSVP_SETTINGS, type RsvpSettings } from '../guestRsvps/rsvpSettings'
import {
  eveDue,
  eveHeldKey,
  eveKey,
  eveSkippedAfterChange,
  eveWindowEnd,
  eveReferenceDay,
  maybeNudgeDue,
  startsInTheEvening,
} from './guestMailCalendar'

const at = (iso: string): Date => new Date(iso)
const PARIS = 'Europe/Paris'

describe('eveReferenceDay', () => {
  it('is the day the party starts', () => {
    expect(eveReferenceDay(at('2027-05-14T17:30:00.000Z'), PARIS)).toBe('2027-05-14')
  })

  it('counts a party at 00:30 for the evening before', () => {
    // 00:30 local on the 15th is 22:30 UTC on the 14th.
    expect(eveReferenceDay(at('2027-05-14T22:30:00.000Z'), PARIS)).toBe('2027-05-14')
  })

  it('counts a party at 05:59 for the evening before and one at 06:00 for its own day', () => {
    expect(eveReferenceDay(at('2027-05-15T03:59:00.000Z'), PARIS)).toBe('2027-05-14')
    expect(eveReferenceDay(at('2027-05-15T04:00:00.000Z'), PARIS)).toBe('2027-05-15')
  })

  it('crosses a month', () => {
    expect(eveReferenceDay(at('2027-06-01T01:00:00.000Z'), PARIS)).toBe('2027-05-31')
  })
})

describe('eveKey', () => {
  it('is one key per reference day, so a start moved by an hour owes no second mail', () => {
    expect(eveKey(at('2027-05-14T17:30:00.000Z'), PARIS)).toBe('eve@2027-05-14')
    expect(eveKey(at('2027-05-14T18:30:00.000Z'), PARIS)).toBe('eve@2027-05-14')
  })
})

describe('eveHeldKey', () => {
  it('is one marker per reference day, and not the key of the mail itself', () => {
    expect(eveHeldKey(at('2027-05-14T17:30:00.000Z'), PARIS)).toBe('held@2027-05-14')
    expect(eveHeldKey(at('2027-05-14T22:30:00.000Z'), PARIS)).toBe('held@2027-05-14')
    expect(eveHeldKey(at('2027-05-14T17:30:00.000Z'), PARIS)).not.toBe(
      eveKey(at('2027-05-14T17:30:00.000Z'), PARIS),
    )
  })
})

describe('eveDue', () => {
  const START = at('2027-05-14T17:30:00.000Z')

  it('is due the day before, from 10:00 to 21:00 where the party is', () => {
    // 10:00 on the 13th in Paris (UTC+2) is 08:00 UTC.
    expect(eveDue(START, PARIS, at('2027-05-13T07:59:00.000Z'))).toBe(false)
    expect(eveDue(START, PARIS, at('2027-05-13T08:00:00.000Z'))).toBe(true)
    expect(eveDue(START, PARIS, at('2027-05-13T18:59:00.000Z'))).toBe(true)
    expect(eveDue(START, PARIS, at('2027-05-13T19:00:00.000Z'))).toBe(false)
  })

  it('is not due two days before, nor on the day', () => {
    expect(eveDue(START, PARIS, at('2027-05-12T12:00:00.000Z'))).toBe(false)
    expect(eveDue(START, PARIS, at('2027-05-14T08:00:00.000Z'))).toBe(false)
  })

  it('waits for the evening before a party that starts at 00:30', () => {
    const night = at('2027-05-14T22:30:00.000Z')

    expect(eveDue(night, PARIS, at('2027-05-13T12:00:00.000Z'))).toBe(true)
    expect(eveDue(night, PARIS, at('2027-05-14T12:00:00.000Z'))).toBe(false)
  })

  it('reads the clock where the party is across the spring change', () => {
    // The clocks of Paris went forward on 28 March 2027: the 27th at 10:00 is UTC+1.
    const start = at('2027-03-28T18:00:00.000Z')

    expect(eveDue(start, PARIS, at('2027-03-27T08:59:00.000Z'))).toBe(false)
    expect(eveDue(start, PARIS, at('2027-03-27T09:00:00.000Z'))).toBe(true)
  })

  it('reads the clock where the party is across the autumn change', () => {
    // 31 October 2027: back to UTC+1. The 30th is still UTC+2: 20:59 is 18:59 UTC.
    const start = at('2027-10-31T18:00:00.000Z')

    expect(eveDue(start, PARIS, at('2027-10-30T18:59:00.000Z'))).toBe(true)
    expect(eveDue(start, PARIS, at('2027-10-30T19:00:00.000Z'))).toBe(false)
  })
})

describe('startsInTheEvening', () => {
  it('says tomorrow evening from 17:00', () => {
    expect(startsInTheEvening(at('2027-05-14T14:59:00.000Z'), PARIS)).toBe(false)
    expect(startsInTheEvening(at('2027-05-14T15:00:00.000Z'), PARIS)).toBe(true)
  })

  it('says it too for a party in the small hours, which belongs to the evening before', () => {
    // 00:30 and 05:59 on the 15th, 06:00 is the morning.
    expect(startsInTheEvening(at('2027-05-14T22:30:00.000Z'), PARIS)).toBe(true)
    expect(startsInTheEvening(at('2027-05-15T03:59:00.000Z'), PARIS)).toBe(true)
    expect(startsInTheEvening(at('2027-05-15T04:00:00.000Z'), PARIS)).toBe(false)
  })
})

describe('maybeNudgeDue', () => {
  const SCHEDULE: InviteSchedule = {
    startsAt: at('2026-12-13T18:00:00.000Z'),
    startTimeKnown: true,
    endsAt: null,
    timeZone: PARIS,
  }
  const settings = (patch: Partial<RsvpSettings> = {}): RsvpSettings => ({
    ...DEFAULT_RSVP_SETTINGS,
    enabled: true,
    deadline: '2026-12-05',
    ...patch,
  })

  it('is the deadline day once the third day before it begins, where the party is', () => {
    expect(maybeNudgeDue(settings(), SCHEDULE, 'open', at('2026-12-01T22:59:00.000Z'))).toBeNull()
    expect(maybeNudgeDue(settings(), SCHEDULE, 'open', at('2026-12-01T23:00:00.000Z'))).toBe(
      '2026-12-05',
    )
  })

  it('has no condition on households: it is due with every household answered', () => {
    expect(maybeNudgeDue(settings(), SCHEDULE, 'open', at('2026-12-04T10:00:00.000Z'))).toBe(
      '2026-12-05',
    )
  })

  it.each(['closed', 'full', 'off'] as const)('is not due while the replies are %s', (state) => {
    expect(maybeNudgeDue(settings(), SCHEDULE, state, at('2026-12-04T10:00:00.000Z'))).toBeNull()
  })

  it('is not due without a deadline', () => {
    expect(
      maybeNudgeDue(settings({ deadline: null }), SCHEDULE, 'open', at('2026-12-04T10:00:00.000Z')),
    ).toBeNull()
  })
})

describe('eveWindowEnd', () => {
  it('is 21:00 on the day before the reference day, where the party is', () => {
    // The party on the 14th: the window closes on the 13th at 21:00 in Paris (UTC+2), 19:00 UTC.
    expect(eveWindowEnd(at('2027-05-14T17:30:00.000Z'), PARIS)).toEqual(
      at('2027-05-13T19:00:00.000Z'),
    )
  })

  it('closes the evening before a party that starts at 00:30', () => {
    // 00:30 on the 15th counts for the 14th: the window is the 13th's.
    expect(eveWindowEnd(at('2027-05-14T22:30:00.000Z'), PARIS)).toEqual(
      at('2027-05-13T19:00:00.000Z'),
    )
  })

  it('still closes at 21:00 on the day the clocks go forward and on the day they go back', () => {
    // Paris, 28 March 2027 (23 hours long, 21:00 is UTC+2) and 31 October 2027 (25 hours, 21:00 is UTC+1).
    expect(eveWindowEnd(at('2027-03-29T17:00:00.000Z'), PARIS)).toEqual(
      at('2027-03-28T19:00:00.000Z'),
    )
    expect(eveWindowEnd(at('2027-11-01T17:00:00.000Z'), PARIS)).toEqual(
      at('2027-10-31T20:00:00.000Z'),
    )
  })
})

describe('eveSkippedAfterChange', () => {
  const NOW = at('2027-05-13T10:00:00.000Z')

  it('is false when no change mail ever left', () => {
    expect(eveSkippedAfterChange(null, NOW)).toBe(false)
  })

  it('is true for a change mail of the last 24 hours and false from the 24th hour on', () => {
    expect(eveSkippedAfterChange(at('2027-05-12T10:00:01.000Z'), NOW)).toBe(true)
    expect(eveSkippedAfterChange(at('2027-05-12T10:00:00.000Z'), NOW)).toBe(false)
  })
})
