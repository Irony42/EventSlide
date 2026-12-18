import { describe, expect, it } from 'vitest'
import {
  changedFields,
  changeMailDue,
  changeMailKey,
  MAYBE_NUDGE_KEY,
  parseTrackedDetails,
  trackDetailsChange,
  trackedDetails,
  type TrackedDetails,
} from './trackedDetails'

const at = (iso: string): Date => new Date(iso)
const HOUR = 3_600_000

const content = (over: Partial<Parameters<typeof trackedDetails>[0]> = {}) => ({
  startsAt: at('2027-05-14T17:30:00.000Z'),
  timeZone: 'Europe/Paris' as string | null,
  venueName: 'Salle des fêtes' as string | null,
  address: '1 rue du Four, Lyon' as string | null,
  ...over,
})

describe('trackedDetails', () => {
  it('reads the start on the wall clock of the invitation', () => {
    expect(trackedDetails(content()).startsLocal).toBe('2027-05-14T19:30')
    expect(trackedDetails(content({ timeZone: 'America/New_York' })).startsLocal).toBe(
      '2027-05-14T13:30',
    )
  })

  it('follows daylight saving: the same UTC hour reads an hour later in summer', () => {
    expect(trackedDetails(content({ startsAt: at('2027-01-14T17:30:00.000Z') })).startsLocal).toBe(
      '2027-01-14T18:30',
    )
  })

  it('reads midnight as 00:00, never 24:00', () => {
    expect(trackedDetails(content({ startsAt: at('2027-05-13T22:00:00.000Z') })).startsLocal).toBe(
      '2027-05-14T00:00',
    )
  })

  it('has no start to read while the invitation has none', () => {
    expect(trackedDetails(content({ startsAt: null })).startsLocal).toBeNull()
  })

  it('falls back on the notices’ zone when the stored one cannot be read, and never throws', () => {
    expect(trackedDetails(content({ timeZone: 'Not/AZone' })).startsLocal).toBe('2027-05-14T19:30')
    expect(trackedDetails(content({ timeZone: null })).startsLocal).toBe('2027-05-14T19:30')
  })

  it('carries the venue name and the address as typed', () => {
    expect(trackedDetails(content())).toMatchObject({
      venueName: 'Salle des fêtes',
      address: '1 rue du Four, Lyon',
    })
  })
})

describe('changedFields', () => {
  const MAILED: TrackedDetails = trackedDetails(content())

  it('has nothing to say when nothing differs', () => {
    expect(changedFields(MAILED, trackedDetails(content()))).toBeNull()
  })

  it('has nothing to say without a baseline', () => {
    expect(changedFields(null, trackedDetails(content()))).toBeNull()
  })

  it('names the start when the hour shown changes', () => {
    expect(
      changedFields(MAILED, trackedDetails(content({ startsAt: at('2027-05-14T18:30:00.000Z') }))),
    ).toEqual(['startsLocal'])
  })

  it('does not call a change the same instant shown the same way', () => {
    // Another zone, another instant, the same wall clock: not a change.
    expect(
      changedFields(
        MAILED,
        trackedDetails(
          content({ startsAt: at('2027-05-14T18:30:00.000Z'), timeZone: 'Europe/London' }),
        ),
      ),
    ).toBeNull()
  })

  it('calls a change a zone that moves the hour shown', () => {
    expect(
      changedFields(
        MAILED,
        trackedDetails(
          content({ startsAt: at('2027-05-14T17:30:00.000Z'), timeZone: 'Asia/Tokyo' }),
        ),
      ),
    ).toEqual(['startsLocal'])
  })

  it('names the venue and the address, in a fixed order', () => {
    expect(
      changedFields(MAILED, trackedDetails(content({ venueName: 'Le Moulin', address: null }))),
    ).toEqual(['venueName', 'address'])
  })

  it('names all three', () => {
    expect(
      changedFields(
        MAILED,
        trackedDetails(content({ startsAt: null, venueName: null, address: 'ailleurs' })),
      ),
    ).toEqual(['startsLocal', 'venueName', 'address'])
  })
})

describe('changeMailDue', () => {
  const CHANGED = at('2027-05-01T10:00:00.000Z')
  const after = (ms: number): Date => new Date(CHANGED.getTime() + ms)

  it('is none when nothing changed since the last mail', () => {
    expect(changeMailDue(null, 0, null, after(HOUR * 100))).toBe('none')
  })

  it('waits two hours after the last change, so three corrections make one mail', () => {
    expect(changeMailDue(CHANGED, 0, null, after(2 * HOUR - 1))).toBe('wait')
    expect(changeMailDue(CHANGED, 0, null, after(2 * HOUR))).toBe('send')
  })

  it('sends at most three per event: the fourth moves the state on without a mail', () => {
    expect(changeMailDue(CHANGED, 2, null, after(3 * HOUR))).toBe('send')
    expect(changeMailDue(CHANGED, 3, null, after(3 * HOUR))).toBe('advance')
  })

  it('still advances without a mail once three were sent, even inside the day', () => {
    expect(changeMailDue(CHANGED, 3, after(3 * HOUR - 1), after(3 * HOUR))).toBe('advance')
  })

  it('sends at most one a day: inside the day the change waits, it is not dropped', () => {
    const last = new Date(after(3 * HOUR).getTime() - 24 * HOUR + 1)

    expect(changeMailDue(CHANGED, 1, last, after(3 * HOUR))).toBe('wait')
    expect(changeMailDue(CHANGED, 1, new Date(last.getTime() - 1), after(3 * HOUR))).toBe('send')
  })
})

describe('changeMailKey and MAYBE_NUDGE_KEY', () => {
  it('keys a round of changes by the instant of its last change, a nudge once per reply', () => {
    expect(changeMailKey(at('2027-05-01T10:00:00.000Z'))).toBe('changed@2027-05-01T10:00:00.000Z')
    expect(changeMailKey(at('2027-05-01T11:00:00.000Z'))).not.toBe(
      changeMailKey(at('2027-05-01T10:00:00.000Z')),
    )
    expect(MAYBE_NUDGE_KEY).toBe('nudge')
  })
})

describe('parseTrackedDetails', () => {
  it('reads back what was stored', () => {
    const stored = { startsLocal: '2027-05-14T19:30', venueName: null, address: 'Quai 3' }
    expect(parseTrackedDetails(stored)).toEqual(stored)
  })

  it.each([
    ['null', null],
    ['a text', 'x'],
    ['a missing field', { startsLocal: null, venueName: null }],
    ['a number', { startsLocal: 3, venueName: null, address: null }],
    ['a bad venue', { startsLocal: null, venueName: 4, address: null }],
    ['a bad address', { startsLocal: null, venueName: null, address: false }],
  ])('takes %s for "no baseline"', (_name, raw) => {
    expect(parseTrackedDetails(raw)).toBeNull()
  })
})

describe('trackDetailsChange', () => {
  const NOW = at('2027-05-01T10:00:00.000Z')
  const EARLIER = at('2027-04-30T10:00:00.000Z')
  const base = trackedDetails(content())
  const moved = trackedDetails(content({ startsAt: at('2027-05-14T18:30:00.000Z') }))
  const venue = trackedDetails(content({ venueName: 'Le Moulin' }))

  it('seeds the baseline from the content before the save when none exists, and dates the change', () => {
    expect(
      trackDetailsChange({ mailed: null, before: base, after: moved, changedAt: null, now: NOW }),
    ).toEqual({ mailed: base, changedAt: NOW })
  })

  it('seeds the baseline without a change when the save moved no tracked detail', () => {
    expect(
      trackDetailsChange({ mailed: null, before: base, after: base, changedAt: null, now: NOW }),
    ).toEqual({ mailed: base, changedAt: null })
  })

  it('dates every save that moves a detail: the mail waits after the LAST change', () => {
    expect(
      trackDetailsChange({
        mailed: base,
        before: moved,
        after: venue,
        changedAt: EARLIER,
        now: NOW,
      }),
    ).toEqual({ mailed: base, changedAt: NOW })
  })

  it('keeps the earlier date when the save touched no tracked detail', () => {
    expect(
      trackDetailsChange({
        mailed: base,
        before: moved,
        after: moved,
        changedAt: EARLIER,
        now: NOW,
      }),
    ).toEqual({ mailed: base, changedAt: EARLIER })
  })

  it('dates a pending change that has no date (a hand-edited row) from now', () => {
    expect(
      trackDetailsChange({ mailed: base, before: moved, after: moved, changedAt: null, now: NOW }),
    ).toEqual({ mailed: base, changedAt: NOW })
  })

  it('clears the change when the details are back to what was mailed', () => {
    expect(
      trackDetailsChange({
        mailed: base,
        before: moved,
        after: base,
        changedAt: EARLIER,
        now: NOW,
      }),
    ).toEqual({ mailed: base, changedAt: null })
  })
})
