import { describe, expect, it } from 'vitest'

import {
  eveningDateEchoed,
  NO_EVENING_DATE,
  parseEveningDate,
  restoreEveningDate,
  sameEveningDate,
  type EveningDate,
  type RawEveningDate,
  noonOfLocalDay,
} from './eveningDate'

const START = '2026-12-13T18:00:00Z'

const raw = (over: Partial<RawEveningDate> = {}): RawEveningDate => ({
  startsAt: START,
  startTimeKnown: true,
  timeZone: 'Europe/Paris',
  endsAt: null,
  ...over,
})

const parsed = (over: Partial<RawEveningDate> = {}): EveningDate => {
  const made = parseEveningDate(raw(over))
  if (!made.ok) throw new Error(made.error.code)
  return made.value
}

const code = (over: Partial<RawEveningDate>): string | null => {
  const made = parseEveningDate(raw(over))
  return made.ok ? null : made.error.code
}

describe('parseEveningDate', () => {
  it('refuses a start or a zone that is not a text', () => {
    expect(code({ startsAt: 12 })).toBe('guestInvite.startsAtInvalid')
    expect(code({ timeZone: 12 })).toBe('guestInvite.badTimeZone')
  })

  it('reads an instant that carries its offset, and refuses a bare local time', () => {
    expect(parsed({ startsAt: '2026-12-13T19:00:00+01:00' }).startsAt?.toISOString()).toBe(
      '2026-12-13T18:00:00.000Z',
    )
    expect(code({ startsAt: '2026-12-13T19:00' })).toBe('guestInvite.startsAtInvalid')
    expect(code({ startsAt: '2026-13-45T10:00:00Z' })).toBe('guestInvite.startsAtInvalid')
  })

  it.each([
    ['31 February, which Date would roll over to 3 March', '2026-02-31T10:00:00Z'],
    ['hour 24, which Date would read as the next day', '2026-12-13T24:00:00Z'],
    ['30 April + 1', '2026-04-31T10:00:00Z'],
    ['29 February of a year that has none', '2027-02-29T10:00:00Z'],
    ['month 13', '2026-13-01T10:00:00Z'],
    ['day 0', '2026-12-00T10:00:00Z'],
    ['minute 60', '2026-12-13T10:60:00Z'],
    ['second 60', '2026-12-13T10:00:60Z'],
    ['year 0000 with an offset that makes it negative', '0000-01-01T00:00:00+14:00'],
    ['year 1999', '1999-12-31T23:59:00Z'],
    ['year 2101', '2101-01-01T00:00:00Z'],
    ['2100 written, 2101 once the offset is applied', '2100-12-31T23:30:00-01:00'],
    ['1999 written, 2000 once the offset is applied', '1999-12-31T23:00:00-14:00'],
    ['2101 written, 2100 once the offset is applied', '2101-01-01T00:00:00+14:00'],
    ['2000 written, 1999 once the offset is applied', '2000-01-01T00:00:00+01:00'],
  ])('refuses %s', (_name, startsAt) => {
    expect(code({ startsAt, timeZone: 'UTC' })).toBe('guestInvite.startsAtInvalid')
  })

  it('accepts a real leap day and the first and last years of the range', () => {
    for (const startsAt of [
      '2028-02-29T10:00:00Z',
      '2000-01-01T00:00:00Z',
      '2100-12-31T23:59:59Z',
      '2026-12-13T23:59:00+01:00',
      '2026-12-13T18:00Z',
    ]) {
      expect(code({ startsAt, timeZone: 'UTC' }), startsAt).toBeNull()
    }
  })

  it('needs the zone a start is read in', () => {
    expect(code({ timeZone: null })).toBe('guestInvite.timeZoneRequired')
    expect(code({ timeZone: '  ' })).toBe('guestInvite.timeZoneRequired')
  })

  it.each([
    '+02:00',
    '-05:00',
    '+0200',
    'EST',
    'CET',
    'GMT',
    'Nowhere',
    'Mars/Olympus',
    'x'.repeat(65),
  ])('refuses %s: an offset or an abbreviation is not a zone', (timeZone) => {
    expect(code({ timeZone })).toBe('guestInvite.badTimeZone')
  })

  it('stores the platform’s own spelling of a zone, so the same zone is one value', () => {
    expect(parsed({ timeZone: 'europe/paris' }).timeZone).toBe('Europe/Paris')
    expect(parsed({ timeZone: 'utc' }).timeZone).toBe('UTC')
    expect(parsed({ timeZone: '  Europe/Paris ' }).timeZone).toBe('Europe/Paris')
  })

  it('keeps the day of a start with no hour, at noon where the party is', () => {
    const paris = parsed({ startsAt: '2026-12-13T22:30:00Z', startTimeKnown: false })
    expect(paris.startsAt?.toISOString()).toBe('2026-12-13T11:00:00.000Z')
    const montreal = parsed({
      startsAt: '2026-12-13T01:00:00Z',
      startTimeKnown: false,
      timeZone: 'America/Montreal',
    })
    // 01:00 UTC on the 13th is still the 12th in Montreal.
    expect(montreal.startsAt?.toISOString()).toBe('2026-12-12T17:00:00.000Z')
    expect(montreal.startTimeKnown).toBe(false)
  })

  it('keeps the zone of an evening with no date, and knows no hour of it', () => {
    expect(parsed({ startsAt: null, timeZone: 'UTC' })).toEqual({
      startsAt: null,
      startTimeKnown: false,
      timeZone: 'UTC',
      endsAt: null,
    })
  })

  it('puts the end strictly after the start', () => {
    expect(code({ endsAt: START })).toBe('guestInvite.endBeforeStart')
    expect(code({ endsAt: '2026-12-13T17:00:00Z' })).toBe('guestInvite.endBeforeStart')
    expect(code({ endsAt: '2026-12-13T18:00:01Z' })).toBeNull()
  })

  it('keeps the end within seven days of the start', () => {
    expect(code({ endsAt: '2026-12-20T18:00:00Z' })).toBeNull()
    expect(code({ endsAt: '2026-12-20T18:00:01Z' })).toBe('guestInvite.tooLong')
  })

  it('refuses an end with no start, with no hour to count from, or badly written', () => {
    expect(code({ startsAt: null, endsAt: START })).toBe('guestInvite.endNeedsStart')
    expect(code({ startTimeKnown: false, endsAt: '2026-12-14T02:00:00Z' })).toBe(
      'event.endNeedsTime',
    )
    expect(code({ endsAt: 'tomorrow' })).toBe('guestInvite.endsAtInvalid')
  })
})

describe('restoreEveningDate (the read path never fails)', () => {
  it('reads a lost or missing zone as Europe/Paris', () => {
    for (const timeZone of [null, 'Mars/Olympus']) {
      expect(restoreEveningDate({ ...raw({ timeZone }) }).timeZone).toBe('Europe/Paris')
    }
  })

  it('drops an end with no known hour, and a start that does not parse', () => {
    const noHour = restoreEveningDate(
      raw({ startTimeKnown: false, endsAt: '2026-12-14T02:00:00Z' }),
    )
    expect(noHour.endsAt).toBeNull()
    expect(restoreEveningDate(raw({ startsAt: 'later' })).startsAt).toBeNull()
  })
})

describe('sameEveningDate', () => {
  it('tells every field apart', () => {
    const date = parsed()
    expect(sameEveningDate(date, parsed())).toBe(true)
    for (const other of [
      parsed({ startsAt: '2026-12-13T18:01:00Z' }),
      parsed({ startTimeKnown: false }),
      parsed({ timeZone: 'Europe/London' }),
      parsed({ endsAt: '2026-12-13T23:00:00Z' }),
    ]) {
      expect(sameEveningDate(date, other)).toBe(false)
    }
  })
})

describe('eveningDateEchoed (a tab older than spec 54)', () => {
  const current = parsed({ endsAt: '2026-12-13T23:00:00Z' })

  it('takes an absent field as saying nothing, and compares to the minute', () => {
    expect(eveningDateEchoed(current, {})).toBe(true)
    expect(
      eveningDateEchoed(current, {
        startsAt: '2026-12-13T18:00:42Z',
        endsAt: '2026-12-13T23:00:00Z',
        timeZone: 'europe/paris',
      }),
    ).toBe(true)
    expect(
      eveningDateEchoed(NO_EVENING_DATE, { startsAt: null, endsAt: null, timeZone: 'UTC' }),
    ).toBe(true)
  })

  it.each([
    { startsAt: '2026-12-13T18:01:00Z' },
    { startsAt: null },
    { startsAt: 'soon' },
    { endsAt: null },
    { timeZone: 'Europe/London' },
  ])('refuses %o', (sent) => {
    expect(eveningDateEchoed(current, sent)).toBe(false)
  })
})

describe('noonOfLocalDay, on a day the clocks change (spec 54)', () => {
  it.each([
    ['spring forward', '2027-03-28T08:00:00.000Z', '2027-03-28T10:00:00.000Z'],
    ['fall back', '2026-10-25T08:00:00.000Z', '2026-10-25T11:00:00.000Z'],
  ])('keeps noon on the wall clock: %s', (_name, at, noon) => {
    expect(noonOfLocalDay(new Date(at), 'Europe/Paris').toISOString()).toBe(noon)
  })
})
