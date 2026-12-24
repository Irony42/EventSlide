import type { Locale } from './i18n/locale'
import { withFrenchFirst } from './invite/inviteTexts'

/**
 * Human-readable numbers and dates, in the conventions of the language on screen.
 *
 * A quota is the one figure a host acts on — "the album is nearly full" is a decision,
 * `4831838208` is not. 1.0 printed raw byte counts in the admin page and nobody ever
 * read them.
 *
 * **Both functions were hard-wired to `fr-FR`**, which was right for exactly as long as
 * the console they print on was French. `admin.storageUsed` is translated, so a moderator
 * reading it in German got "2,4 Mo von 5 Go verwendet" — `Mo` and `Go` are French for
 * octets — and `20/06/26` in front of a host reading English is read as 6 June, in the
 * line confirming a schedule they just armed. `format.test.ts` pins both.
 *
 * So the locale is a parameter, and the hand-written `['o', 'ko', 'Mo', 'Go', 'To']` is
 * gone: `Intl` knows the abbreviation in all five. `lib/i18n/formatters.ts` argues why a
 * number must not be assembled by hand; this was the module still doing it.
 */

/**
 * A no-break space, so "2,4 Mo" never wraps between the number and its unit. Written as a
 * code point rather than as a literal: an invisible character in a source file is
 * indistinguishable from an ordinary space in every review tool.
 */
const NO_BREAK_SPACE = String.fromCodePoint(0x00a0)

/** Decimal prefixes, not binary: a host compares this to what their phone reports. */
const STEP = 1000

/**
 * The units a count can be promoted through, as `Intl` names them. Destructured rather
 * than indexed so the promotion binds the unit by iteration, leaving no index for
 * `noUncheckedIndexedAccess` to type as possibly-undefined.
 */
const UNITS = ['byte', 'kilobyte', 'megabyte', 'gigabyte', 'terabyte'] as const
const [BYTES, ...LARGER_UNITS] = UNITS

export const formatBytes = (bytes: number, locale: Locale): string => {
  // A negative or non-finite count is a server bug, and "-2 Mo" would send a host
  // hunting for a storage problem that does not exist.
  const safe = Number.isFinite(bytes) && bytes > 0 ? bytes : 0

  let value = safe
  let unit: (typeof UNITS)[number] = BYTES
  let promoted = false

  for (const larger of LARGER_UNITS) {
    // Rounded before comparing, so the figure that will be *printed* decides: 999 950
    // octets is 999,95 ko, which prints as "1000 ko" — a figure the reader has to
    // convert in their head — and carries to "1 Mo" instead.
    if (Number(value.toFixed(promoted ? 1 : 0)) < STEP) break
    value /= STEP
    unit = larger
    promoted = true
  }

  // `style: 'unit'` rather than a number and a string joined by hand: French counts
  // octets (`o`, `ko`, `Mo`) and the other six count bytes, and this module holds no
  // table of five vocabularies it would have to keep true.
  const formatted = new Intl.NumberFormat(locale, {
    style: 'unit',
    unit,
    unitDisplay: 'short',
    // Octets are whole things; a fraction of one is noise.
    maximumFractionDigits: promoted ? 1 : 0,
  }).format(value)

  /**
   * The one thing `Intl` will not promise. CLDR puts an ordinary, breakable space before
   * the unit in six of the seven, so "2,4 MB" in a narrow meter can wrap away from its
   * figure — the defect the hand-built `NO_BREAK_SPACE` existed to prevent.
   *
   * Safe as a blanket substitution because a plain space is the only place one can appear:
   * these languages group thousands with U+202F, a full stop, a comma or nothing, never
   * with U+0020.
   */
  return formatted.replace(/ /gu, NO_BREAK_SPACE)
}

/**
 * A date and time for the reader's own screen: short, local, unambiguous — and
 * "unambiguous" is the word that needed the locale, since `20/06/26` and `6/20/26` are
 * the same instant and opposite readings.
 *
 * `null` rather than a placeholder when the value cannot be read, so the caller chooses
 * the wording instead of this module inventing one in a language it does not know.
 */
export const formatDateTime = (iso: string, locale: Locale): string | null => {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null

  return date.toLocaleString(locale, {
    dateStyle: 'short',
    timeStyle: 'short',
  })
}

/** A time of day for the reader's own screen (`23:02` in French, `11:02 PM` in English), or `null`. */
export const formatTime = (iso: string | number, locale: Locale): string | null => {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null

  return date.toLocaleTimeString(locale, { timeStyle: 'short' })
}

/**
 * A calendar day written out, "12 décembre 2026": for a date a host must not misread (the day an
 * album is deleted), where the short form's `12/12/26` is read as a month in the wrong language.
 * `timeZone`: the zone the day is read in (the evening's own, spec 54), the reader's when absent.
 * `null` when the instant cannot be read, like {@link formatDateTime}.
 */
export const formatDay = (iso: string, locale: Locale, timeZone?: string): string | null => {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null

  return withFrenchFirst(
    date.toLocaleDateString(locale, {
      dateStyle: 'long',
      ...(timeZone === undefined ? {} : { timeZone }),
    }),
    locale,
  )
}

/** `0:07`, `1:00`: a recording's length, from its milliseconds. Never from `audio.duration` (a WebM recording reports `Infinity`). */
export const formatClock = (ms: number): string => {
  const seconds = Math.max(0, Math.floor(ms / 1_000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

/**
 * The day and the time of an evening for a heading: "sam. 14 juin, 18:00", in the evening's own zone;
 * the day alone while no hour is known (spec 54). `null` when the instant cannot be read.
 */
export const formatEventStart = (
  iso: string,
  locale: Locale,
  timeZone?: string,
  timeKnown = true,
): string | null => {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null

  return withFrenchFirst(
    date.toLocaleString(locale, {
      weekday: 'short',
      day: 'numeric',
      month: 'long',
      ...(timeKnown ? { hour: '2-digit', minute: '2-digit' } : {}),
      ...(timeZone === undefined ? {} : { timeZone }),
    }),
    locale,
  )
}

/** A day without its year, for a block advised "from" a date: "7 juin", "Jun 7" (a month named, never numerals that read backwards in English). `null` when the instant cannot be read. */
export const formatDayMonth = (iso: string, locale: Locale): string | null => {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null

  return withFrenchFirst(
    date.toLocaleDateString(locale, { day: 'numeric', month: 'short' }),
    locale,
  )
}

/** The time of day on a clock: `10 h 14` in French (a French reader writes no colon), the locale's short time in the others. */
export const formatClockTime = (date: Date, locale: Locale): string =>
  locale === 'fr'
    ? `${date.getHours()}${NO_BREAK_SPACE}h${NO_BREAK_SPACE}${String(date.getMinutes()).padStart(2, '0')}`
    : date.toLocaleTimeString(locale, { timeStyle: 'short' })

/** When something happened, for a sentence: today and yesterday by name, any other day written out. */
export interface WhenParts {
  readonly kind: 'today' | 'yesterday' | 'on'
  /** The day written out (`20 décembre 2026`), what `on` says. */
  readonly day: string
  readonly time: string
}

const sameDay = (a: Date, b: Date): boolean =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate()

/**
 * « aujourd’hui à 10 h 14 », « hier à 9 h 02 », « le 18 décembre 2026 à 17 h 40 »: the parts a sentence is built from,
 * in the reader's own day (`now` is injected so a test owns the clock). `null` when the instant cannot be read.
 */
export const formatWhen = (
  iso: string,
  locale: Locale,
  now: Date = new Date(),
): WhenParts | null => {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
  return {
    kind: sameDay(date, now) ? 'today' : sameDay(date, yesterday) ? 'yesterday' : 'on',
    day: withFrenchFirst(date.toLocaleDateString(locale, { dateStyle: 'long' }), locale),
    time: formatClockTime(date, locale),
  }
}
