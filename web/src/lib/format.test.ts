import { describe, expect, it } from 'vitest'
import {
  formatBytes,
  formatDateTime,
  formatDay,
  formatDayMonth,
  formatEventStart,
  formatTime,
  formatWhen,
} from './format'

/** What `formatBytes` substitutes for every ordinary space, so a figure never wraps. */
const NBSP = String.fromCodePoint(0x00a0)
/** CLDR's choice: French uses a narrow no-break space for grouping and before the unit. */
const NARROW_NBSP = String.fromCodePoint(0x202f)

/**
 * Two questions, and this file used to answer only the first. The arithmetic — when a
 * count is promoted, when a decimal is dropped — is language-independent and asserted in
 * French. The **conventions** are the second, and the reason it is asked at all: these
 * figures are interpolated into translated sentences, so a module pinned to `fr-FR` put
 * "2,4 Mo" inside a German one. Every case naming a language is about a reader.
 */

describe('formatBytes', () => {
  it('reports a small count in octets, without a decimal', () => {
    // Rounded rather than left alone: a count that arrives computed — an average, a
    // remaining-quota division — must not read "512,4 o".
    expect(formatBytes(512, 'fr')).toBe(`512${NARROW_NBSP}o`)
    expect(formatBytes(512.4, 'fr')).toBe(`512${NARROW_NBSP}o`)
  })

  it('uses the French decimal comma', () => {
    expect(formatBytes(2_400_000, 'fr')).toBe(`2,4${NARROW_NBSP}Mo`)
  })

  it('drops a decimal that would read as zero', () => {
    expect(formatBytes(5_000_000_000, 'fr')).toBe(`5${NARROW_NBSP}Go`)
  })

  it('steps up at a thousand, not at 1024', () => {
    expect(formatBytes(1_000, 'fr')).toBe(`1${NARROW_NBSP}ko`)
    expect(formatBytes(999, 'fr')).toBe(`999${NARROW_NBSP}o`)
  })

  // "1000 ko" is a figure the reader has to convert in their head.
  it('carries to the next unit rather than printing a thousand of the smaller one', () => {
    expect(formatBytes(999_950, 'fr')).toBe(`1${NARROW_NBSP}Mo`)
  })

  it('stops at the largest unit it knows', () => {
    expect(formatBytes(3_000_000_000_000_000, 'fr')).toBe(`3${NARROW_NBSP}000${NARROW_NBSP}To`)
  })

  it('shows an empty album as zero rather than as nothing', () => {
    expect(formatBytes(0, 'fr')).toBe(`0${NARROW_NBSP}o`)
  })

  it('treats a nonsensical count as zero instead of showing negative storage', () => {
    expect(formatBytes(-1, 'fr')).toBe(`0${NARROW_NBSP}o`)
    expect(formatBytes(Number.NaN, 'fr')).toBe(`0${NARROW_NBSP}o`)
  })

  it('writes octets in French and bytes in the other six', () => {
    // The defect this parameter exists for: a moderator reading the console in German
    // was shown "2,4 Mo von 5 Go verwendet".
    expect(formatBytes(2_400_000, 'de')).toBe(`2,4${NBSP}MB`)
    expect(formatBytes(2_400_000, 'en')).toBe(`2.4${NBSP}MB`)
    expect(formatBytes(2_400_000, 'es')).toBe(`2,4${NBSP}MB`)
    expect(formatBytes(2_400_000, 'it')).toBe(`2,4${NBSP}MB`)
  })

  it('separates its thousands the way each language does', () => {
    // A hand-built string cannot get this right — `lib/i18n/formatters.ts`'s argument.
    expect(formatBytes(3_000_000_000_000_000, 'de')).toBe(`3.000${NBSP}TB`)
    expect(formatBytes(3_000_000_000_000_000, 'en')).toBe(`3,000${NBSP}TB`)
  })
})

describe('formatDateTime', () => {
  it('formats an ISO instant as a short date and time', () => {
    // Asserted by shape, not by value: the runner's time zone is not the venue's, and
    // a test that hardcodes an hour fails when CI moves.
    expect(formatDateTime('2026-06-20T21:04:11.031Z', 'fr')).toMatch(
      /^\d{2}\/\d{2}\/\d{4}\s\d{2}:\d{2}$/,
    )
  })

  it('puts the month where the reader expects it', () => {
    // The part that misleads rather than jars: `20/06/26` and `6/20/26` are the same
    // instant and opposite readings, in the line confirming a schedule a host just armed.
    // Compared against each other rather than to a literal, because the exact pattern is
    // ICU's and moves between Node versions.
    const instant = '2026-06-20T12:00:00.000Z'
    const french = formatDateTime(instant, 'fr')
    const english = formatDateTime(instant, 'en')

    expect(french).not.toBeNull()
    expect(english).not.toBeNull()
    expect(english).not.toBe(french)
    // English's short form leads with the month and uses a 12-hour clock.
    expect(english).toMatch(/^\d{1,2}\/\d{1,2}\/\d{2},\s\d{1,2}:\d{2}\s?[AP]M$/u)
  })

  it('reports an unreadable value rather than rendering "Invalid Date"', () => {
    expect(formatDateTime('pas-une-date', 'fr')).toBeNull()
  })
})

describe('formatTime', () => {
  it('reads a time of day in the reader’s own conventions', () => {
    expect(formatTime('2026-06-20T21:04:11.031Z', 'en')).toMatch(/\d{1,2}:04\s?(AM|PM)/u)
    expect(formatTime('2026-06-20T21:04:11.031Z', 'fr')).toMatch(/^\d{2}:04$/u)
  })

  it('takes an instant in milliseconds as well', () => {
    expect(formatTime(Date.parse('2026-06-20T21:04:11.031Z'), 'fr')).toBe(
      formatTime('2026-06-20T21:04:11.031Z', 'fr'),
    )
  })

  it('answers null, not "Invalid Date", for a value it cannot read', () => {
    expect(formatTime('not a time', 'fr')).toBeNull()
  })
})

describe('formatDay', () => {
  it('writes the month out, so a day is not read as a month in the wrong language', () => {
    expect(formatDay('2026-12-12T12:00:00.000Z', 'fr')).toBe('12 décembre 2026')
    expect(formatDay('2026-12-12T12:00:00.000Z', 'en')).toMatch(/December 12, 2026/)
  })

  it('says nothing for an instant it cannot read, so the caller words the gap', () => {
    expect(formatDay('not a date', 'fr')).toBeNull()
  })
})

describe('the first of the month in French', () => {
  it('is « 1er » in a written-out day, a heading and a day without its year', () => {
    expect(formatDay('2026-12-01T12:00:00.000Z', 'fr')).toBe('1er décembre 2026')
    expect(formatEventStart('2026-12-01T12:00:00.000Z', 'fr')).toMatch(/1er\sdécembre/u)
    expect(formatDayMonth('2026-12-01T12:00:00.000Z', 'fr')).toBe('1er déc.')
  })

  it('is left alone in the other languages and for the other days', () => {
    expect(formatDay('2026-12-01T12:00:00.000Z', 'en')).toBe('December 1, 2026')
    expect(formatDayMonth('2026-12-11T12:00:00.000Z', 'fr')).toBe('11 déc.')
  })
})

describe('formatEventStart', () => {
  it('writes the weekday, the day and the month out', () => {
    expect(formatEventStart('2027-06-14T12:00:00.000Z', 'fr')).toMatch(/lun.? 14 juin/)
    expect(formatEventStart('2027-06-14T12:00:00.000Z', 'en')).toMatch(/Mon,? June 14/)
  })

  it('says nothing for an instant it cannot read', () => {
    expect(formatEventStart('not a date', 'fr')).toBeNull()
  })
})

describe('formatDayMonth', () => {
  it('writes the day and the month without the year, in the reader order', () => {
    expect(formatDayMonth('2027-06-07T12:00:00.000Z', 'fr')).toBe('7 juin')
    expect(formatDayMonth('2027-06-07T12:00:00.000Z', 'en')).toBe('Jun 7')
  })

  it('says nothing for an instant it cannot read', () => {
    expect(formatDayMonth('not a date', 'fr')).toBeNull()
  })
})

describe('formatWhen', () => {
  const at = (day: number, hour: number, minute: number): Date =>
    new Date(2026, 11, day, hour, minute)

  it('names today and yesterday, and writes any other day out', () => {
    const now = at(20, 15, 0)
    expect(formatWhen(at(20, 10, 14).toISOString(), 'fr', now)?.kind).toBe('today')
    expect(formatWhen(at(19, 23, 50).toISOString(), 'fr', now)?.kind).toBe('yesterday')
    expect(formatWhen(at(18, 9, 2).toISOString(), 'fr', now)).toMatchObject({
      kind: 'on',
      day: '18 décembre 2026',
    })
  })

  it('writes a French hour the French way, with a non-breaking space either side of the « h »', () => {
    expect(formatWhen(at(20, 10, 14).toISOString(), 'fr', at(20, 12, 0))?.time).toBe(
      '10\u00a0h\u00a014',
    )
    expect(formatWhen(at(20, 9, 2).toISOString(), 'fr', at(20, 12, 0))?.time).toBe(
      '9\u00a0h\u00a002',
    )
  })

  it('writes the hour of the other six languages with Intl, not a French « h »', () => {
    for (const locale of ['en', 'de', 'es', 'it', 'nl', 'pt'] as const) {
      const time = formatWhen(at(20, 10, 14).toISOString(), locale, at(20, 12, 0))?.time
      expect(time).toMatch(/10[:.]14/)
      expect(time).not.toContain(' h ')
    }
  })

  it('is null for an instant it cannot read', () => {
    expect(formatWhen('not a date', 'fr')).toBeNull()
  })
})
