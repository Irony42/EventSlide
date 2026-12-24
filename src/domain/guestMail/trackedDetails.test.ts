import { describe, expect, it } from 'vitest'
import {
  changedFields,
  changeMailDue,
  changeMailKey,
  MAYBE_NUDGE_KEY,
  parseTrackedDetails,
  toldDetails,
  trackDetailsChange,
  trackedDetails,
  type TrackedDetails,
} from './trackedDetails'

const at = (iso: string): Date => new Date(iso)
const HOUR = 3_600_000

const content = (over: Partial<Parameters<typeof trackedDetails>[0]> = {}) => ({
  startsAt: at('2027-05-14T17:30:00.000Z'),
  startTimeKnown: true,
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
    ).toEqual(['startsAt', 'startsLocal'])
  })

  it('does not call a change the same instant shown the same way', () => {
    // Winter: Paris and Tunis are both UTC+1, so the same instant reads the same in both zones.
    const winter = trackedDetails(content({ startsAt: at('2027-01-14T17:30:00.000Z') }))
    expect(
      changedFields(
        winter,
        trackedDetails(
          content({ startsAt: at('2027-01-14T17:30:00.000Z'), timeZone: 'Africa/Tunis' }),
        ),
      ),
    ).toBeNull()
  })

  it('calls a change 20:00 in Paris made 20:00 in Tokyo: the instant moved, the hour shown did not', () => {
    const paris = trackedDetails(content({ startsAt: at('2027-05-14T18:00:00.000Z') }))
    const tokyo = trackedDetails(
      content({ startsAt: at('2027-05-14T11:00:00.000Z'), timeZone: 'Asia/Tokyo' }),
    )
    expect(paris.startsLocal).toBe('2027-05-14T20:00')
    expect(tokyo.startsLocal).toBe('2027-05-14T20:00')
    expect(changedFields(paris, tokyo)).toEqual(['startsAt'])
  })

  it('calls a change a zone fixed so that the hour shown moves, the instant staying', () => {
    expect(
      changedFields(
        MAILED,
        trackedDetails(
          content({ startsAt: at('2027-05-14T17:30:00.000Z'), timeZone: 'Asia/Tokyo' }),
        ),
      ),
    ).toEqual(['startsLocal'])
  })

  it('follows daylight saving: the same instant reads another hour in Tunis in summer only', () => {
    const summer = trackedDetails(content())
    expect(changedFields(summer, trackedDetails(content({ timeZone: 'Africa/Tunis' })))).toEqual([
      'startsLocal',
    ])
  })

  it('names the venue and the address, in a fixed order', () => {
    expect(
      changedFields(MAILED, trackedDetails(content({ venueName: 'Le Moulin', address: null }))),
    ).toEqual(['venueName', 'address'])
  })

  it('names every tracked detail', () => {
    expect(
      changedFields(
        MAILED,
        trackedDetails(content({ startsAt: null, venueName: null, address: 'ailleurs' })),
      ),
    ).toEqual(['startsAt', 'startsLocal', 'venueName', 'address'])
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

  it('continues a round already started without the daily gap nor the cap, after the two hours', () => {
    const last = after(3 * HOUR - 1)
    expect(changeMailDue(CHANGED, 3, last, after(3 * HOUR), true)).toBe('send')
    expect(changeMailDue(CHANGED, 1, last, after(3 * HOUR), true)).toBe('send')
    expect(changeMailDue(CHANGED, 1, last, after(2 * HOUR - 1), true)).toBe('wait')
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
    const stored = {
      startsAt: '2027-05-14T17:30:00.000Z',
      startsLocal: '2027-05-14T19:30',
      venueName: null,
      address: 'Quai 3',
    }
    expect(parseTrackedDetails(stored)).toEqual(stored)
  })

  it.each([
    ['null', null],
    ['a text', 'x'],
    ['a missing field', { startsAt: null, startsLocal: null, venueName: null }],
    ['no instant', { startsLocal: null, venueName: null, address: null }],
    ['a number', { startsAt: null, startsLocal: 3, venueName: null, address: null }],
    ['a bad instant', { startsAt: 3, startsLocal: null, venueName: null, address: null }],
    ['a bad venue', { startsAt: null, startsLocal: null, venueName: 4, address: null }],
    ['a bad address', { startsAt: null, startsLocal: null, venueName: null, address: false }],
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
    ).toEqual({ mailed: base, changedAt: NOW, resetUnsent: true })
  })

  it('seeds the baseline without a change when the save moved no tracked detail', () => {
    expect(
      trackDetailsChange({ mailed: null, before: base, after: base, changedAt: null, now: NOW }),
    ).toEqual({ mailed: base, changedAt: null, resetUnsent: false })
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
    ).toEqual({ mailed: base, changedAt: NOW, resetUnsent: true })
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
    ).toEqual({ mailed: base, changedAt: EARLIER, resetUnsent: false })
  })

  it('dates a pending change that has no date (a hand-edited row) from now', () => {
    expect(
      trackDetailsChange({ mailed: base, before: moved, after: moved, changedAt: null, now: NOW }),
    ).toEqual({ mailed: base, changedAt: NOW, resetUnsent: false })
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
    ).toEqual({ mailed: base, changedAt: null, resetUnsent: true })
  })

  it('resets the count of mails that could not leave only when the day or the hour moved', () => {
    const track = (before: TrackedDetails, after: TrackedDetails) =>
      trackDetailsChange({ mailed: base, before, after, changedAt: null, now: NOW }).resetUnsent
    expect(track(base, venue)).toBe(false)
    expect(track(base, moved)).toBe(true)
    // The same hour shown for another instant (another zone), and the same instant shown another hour.
    expect(
      track(
        base,
        trackedDetails(
          content({ startsAt: at('2027-05-14T10:30:00.000Z'), timeZone: 'Asia/Tokyo' }),
        ),
      ),
    ).toBe(true)
    expect(track(base, trackedDetails(content({ timeZone: 'Asia/Tokyo' })))).toBe(true)
  })
})

describe('the start of an evening with no hour (spec 54)', () => {
  const dayOnly = (over: Parameters<typeof content>[0] = {}) =>
    trackedDetails(content({ startTimeKnown: false, ...over }))

  it('keeps the day alone, in the zone of the party', () => {
    const late = dayOnly({ startsAt: at('2027-05-14T22:30:00.000Z') })

    expect(late.startsAt).toBe('2027-05-15')
    expect(late.startsLocal).toBe('2027-05-15')
  })

  it('tells nobody when the hour alone is removed, and keeps the hour the guests were told', () => {
    const before = trackedDetails(content())
    const made = trackDetailsChange({
      mailed: before,
      before,
      after: dayOnly(),
      changedAt: null,
      now: at('2027-01-01T00:00:00Z'),
    })

    expect(made.changedAt).toBeNull()
    expect(made.mailed).toEqual(before)
  })

  const save = (mailed: TrackedDetails, before: TrackedDetails, after: TrackedDetails) =>
    trackDetailsChange({ mailed, before, after, changedAt: null, now: at('2027-01-01T00:00:00Z') })

  it('tells nobody when the hour they were told is put back', () => {
    const told = trackedDetails(content())

    expect(save(told, dayOnly(), told).changedAt).toBeNull()
  })

  it('tells when another hour than the one last told is given', () => {
    const other = trackedDetails(content({ startsAt: at('2027-05-14T18:30:00.000Z') }))

    expect(save(trackedDetails(content()), dayOnly(), other).changedAt).not.toBeNull()
  })

  it('tells of another day chosen while no hour is known', () => {
    const next = dayOnly({ startsAt: at('2027-05-15T10:00:00.000Z') })

    expect(save(trackedDetails(content()), dayOnly(), next).changedAt).not.toBeNull()
  })

  it('keeps the hour told in the baseline after a mail about something else', () => {
    const told = trackedDetails(content())
    const current = dayOnly({ venueName: 'Le Moulin' })

    expect(changedFields(told, current)).toEqual(['venueName'])
    expect(toldDetails(told, current)).toEqual({ ...told, venueName: 'Le Moulin' })
  })

  it('takes the current details once the day moved, or with no baseline', () => {
    const next = dayOnly({ startsAt: at('2027-05-15T10:00:00.000Z') })

    expect(toldDetails(trackedDetails(content()), next)).toEqual(next)
    expect(toldDetails(null, next)).toEqual(next)
  })

  it('tells when an hour is added, and when the day moves', () => {
    for (const after of [
      trackedDetails(content()),
      dayOnly({ startsAt: at('2027-05-15T10:00:00.000Z') }),
    ]) {
      const before = dayOnly()
      const made = trackDetailsChange({
        mailed: before,
        before,
        after,
        changedAt: null,
        now: at('2027-01-01T00:00:00Z'),
      })

      expect(made.changedAt).toEqual(at('2027-01-01T00:00:00Z'))
    }
  })
})
