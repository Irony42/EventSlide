import { DEFAULT_NOTICE_TIME_ZONE } from '../notices/quietHours'
import { DomainError } from '../shared/errors'
import { localDayOf, localHourOf, startOfLocalDay } from '../shared/localDay'
import { err, ok, type Result } from '../shared/result'
import { MS_PER_DAY } from '../shared/time'

/**
 * **The one date of an evening** (spec 54): the day, the hour when the host knows it, where it is read,
 * and when it ends. It lives on the event; the invitation, the wall, the mails and the book read it.
 *
 * - The zone is the **venue's**: every day of the evening is read in it, never in the reader's.
 * - **Without an hour** (`startTimeKnown: false`) `startsAt` is noon of the day in that zone: something to
 *   sort by and to run the rules on, and never shown.
 * - An end needs a known hour, comes after the start and within {@link MAX_DURATION_DAYS}.
 */
export interface EveningDate {
  readonly startsAt: Date | null
  readonly startTimeKnown: boolean
  /** An IANA identifier. Present whenever `startsAt` is. */
  readonly timeZone: string | null
  readonly endsAt: Date | null
}

export const NO_EVENING_DATE: EveningDate = {
  startsAt: null,
  startTimeKnown: false,
  timeZone: null,
  endsAt: null,
}

/** A date describes one occasion: a window longer than a week is a typing mistake. */
export const MAX_DURATION_DAYS = 7
const TIME_ZONE_MAX_CHARS = 64

/** An instant in ISO 8601 **with** an offset (`Z` or `+02:00`): a bare local time is ambiguous. */
const INSTANT =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/

/** The years a date may name: a party, not an archive. Also what a stored row can re-read. */
const MIN_YEAR = 2000
const MAX_YEAR = 2100

const daysInMonth = (year: number, month: number): number =>
  new Date(Date.UTC(year, month, 0)).getUTCDate()

/**
 * An instant that **is** a date: `Date` would roll 31 February over to 3 March and read hour 24 as
 * the next day, so each written field is checked against the calendar first. The year is bounded
 * both as written and once the offset is applied, so what is stored always parses back.
 */
const parseInstant = (raw: unknown, code: string): Result<Date | null, DomainError> => {
  if (raw === null) return ok(null)
  const parts = typeof raw === 'string' ? INSTANT.exec(raw) : null
  if (typeof raw !== 'string' || parts === null) return err(DomainError.invalid(code))

  const [year, month, day, hour, minute] = parts.slice(1, 6).map(Number) as [
    number,
    number,
    number,
    number,
    number,
  ]
  const second = parts[6] === undefined ? 0 : Number(parts[6])
  const real =
    year >= MIN_YEAR &&
    year <= MAX_YEAR &&
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= daysInMonth(year, month) &&
    hour <= 23 &&
    minute <= 59 &&
    second <= 59
  if (!real) return err(DomainError.invalid(code))

  const at = new Date(raw)
  const inRange = at.getUTCFullYear() >= MIN_YEAR && at.getUTCFullYear() <= MAX_YEAR
  return inRange ? ok(at) : err(DomainError.invalid(code))
}

/**
 * The canonical IANA identifier the platform knows `timeZone` by, or `null`.
 * `Intl.DateTimeFormat` rather than `Intl.supportedValuesOf('timeZone')`, which omits `UTC` and
 * aliases that browsers send back; the platform's own spelling is what is kept (`europe/paris` is
 * stored `Europe/Paris`). An offset (`+02:00`) is not a zone, and neither is an abbreviation
 * (`EST`, `CET`, `GMT`) that Intl accepts as a legacy identifier: what is written is `UTC` or an
 * `Area/Location`, so the hour follows a country's rules when they change.
 */
const canonicalTimeZone = (timeZone: string): string | null => {
  // As written: Intl resolves `EST` to a city, which would hide that the host typed an abbreviation.
  if (!(timeZone.toUpperCase() === 'UTC' || timeZone.includes('/'))) return null
  try {
    return new Intl.DateTimeFormat('en', { timeZone }).resolvedOptions().timeZone
  } catch {
    return null
  }
}

export const parseTimeZone = (raw: unknown): Result<string | null, DomainError> => {
  if (raw === null) return ok(null)
  if (typeof raw !== 'string') return err(DomainError.invalid('guestInvite.badTimeZone'))
  const trimmed = raw.trim()
  if (trimmed.length === 0) return ok(null)
  const canonical = trimmed.length > TIME_ZONE_MAX_CHARS ? null : canonicalTimeZone(trimmed)
  return canonical === null ? err(DomainError.invalid('guestInvite.badTimeZone')) : ok(canonical)
}

/** Noon, on the wall clock of `timeZone`, of the day `at` falls in there (a clock change included). */
export const noonOfLocalDay = (at: Date, timeZone: string): Date => {
  const start = startOfLocalDay(localDayOf(at, timeZone), timeZone)
  const guess = new Date(start.getTime() + 12 * 60 * 60 * 1000)
  return new Date(guess.getTime() + (12 - localHourOf(guess, timeZone)) * 60 * 60 * 1000)
}

/** What a host (or a client) says the date is, as it arrives. */
export interface RawEveningDate {
  readonly startsAt: unknown
  readonly startTimeKnown: boolean
  readonly timeZone: unknown
  readonly endsAt: unknown
}

/**
 * A date judged: the instants and the zone, then the rules that tie them together. Without an hour the
 * instant received only names the day, and noon of that day is kept.
 */
export const parseEveningDate = (raw: RawEveningDate): Result<EveningDate, DomainError> => {
  const startsAt = parseInstant(raw.startsAt, 'guestInvite.startsAtInvalid')
  if (!startsAt.ok) return startsAt
  const endsAt = parseInstant(raw.endsAt, 'guestInvite.endsAtInvalid')
  if (!endsAt.ok) return endsAt
  const timeZone = parseTimeZone(raw.timeZone)
  if (!timeZone.ok) return timeZone

  if (startsAt.value === null) {
    if (endsAt.value !== null) return err(DomainError.invalid('guestInvite.endNeedsStart'))
    return ok({ ...NO_EVENING_DATE, timeZone: timeZone.value })
  }
  if (timeZone.value === null) {
    return err(DomainError.invalid('guestInvite.timeZoneRequired'))
  }
  if (!raw.startTimeKnown) {
    if (endsAt.value !== null) return err(DomainError.invalid('event.endNeedsTime'))
    return ok({
      startsAt: noonOfLocalDay(startsAt.value, timeZone.value),
      startTimeKnown: false,
      timeZone: timeZone.value,
      endsAt: null,
    })
  }
  if (endsAt.value !== null) {
    const span = endsAt.value.getTime() - startsAt.value.getTime()
    if (span <= 0) return err(DomainError.invalid('guestInvite.endBeforeStart'))
    if (span > MAX_DURATION_DAYS * MS_PER_DAY) {
      return err(DomainError.invalid('guestInvite.tooLong', { maxDays: MAX_DURATION_DAYS }))
    }
  }
  return ok({
    startsAt: startsAt.value,
    startTimeKnown: true,
    timeZone: timeZone.value,
    endsAt: endsAt.value,
  })
}

/** What a stored row holds: text or `null`, and the flag as SQLite keeps it. */
export interface StoredEveningDate {
  readonly startsAt: unknown
  readonly startTimeKnown: unknown
  readonly timeZone: unknown
  readonly endsAt: unknown
}

const valueOr = <T>(result: Result<T, DomainError>, fallback: T): T =>
  result.ok ? result.value : fallback

/**
 * A stored date read back, **never failing** and never losing its start: a zone that is missing or
 * unreadable is read as {@link DEFAULT_NOTICE_TIME_ZONE} (a date from before there was one), and an end
 * the rules refuse is dropped.
 */
export const restoreEveningDate = (raw: StoredEveningDate): EveningDate => {
  const startsAt = valueOr(parseInstant(raw.startsAt, 'x'), null)
  if (startsAt === null) return NO_EVENING_DATE
  const timeZone = valueOr(parseTimeZone(raw.timeZone), null) ?? DEFAULT_NOTICE_TIME_ZONE
  const startTimeKnown = raw.startTimeKnown === true || raw.startTimeKnown === 1
  const end = startTimeKnown ? valueOr(parseInstant(raw.endsAt, 'x'), null) : null
  const span = end === null ? 0 : end.getTime() - startsAt.getTime()
  const endsAt = span > 0 && span <= MAX_DURATION_DAYS * MS_PER_DAY ? end : null
  return { startsAt, startTimeKnown, timeZone, endsAt }
}

const sameInstant = (a: Date | null, b: Date | null): boolean =>
  a === null || b === null ? a === b : a.getTime() === b.getTime()

/** Whether two dates say the same thing (saving one over the other changes nothing). */
export const sameEveningDate = (a: EveningDate, b: EveningDate): boolean =>
  sameInstant(a.startsAt, b.startsAt) &&
  sameInstant(a.endsAt, b.endsAt) &&
  a.startTimeKnown === b.startTimeKnown &&
  a.timeZone === b.timeZone

const MS_PER_MINUTE = 60_000

const minuteOf = (at: Date | null): number | null =>
  at === null ? null : Math.floor(at.getTime() / MS_PER_MINUTE)

/**
 * Whether the date fields a tab loaded before spec 54 still sends with the invitation's text say what the
 * evening already says, to the minute. An absent field says nothing; a zone says nothing while there is no
 * date to read in it. Anything unreadable does not match.
 */
export const eveningDateEchoed = (
  current: EveningDate,
  sent: {
    readonly startsAt?: unknown
    readonly endsAt?: unknown
    readonly timeZone?: unknown
  },
): boolean => {
  const instantMatches = (raw: unknown, held: Date | null): boolean => {
    if (raw === undefined) return true
    const read = parseInstant(raw, 'x')
    return read.ok && minuteOf(read.value) === minuteOf(held)
  }
  if (!instantMatches(sent.startsAt, current.startsAt)) return false
  if (!instantMatches(sent.endsAt, current.endsAt)) return false
  if (sent.timeZone === undefined || current.startsAt === null) return true
  const zone = parseTimeZone(sent.timeZone)
  return zone.ok && zone.value === current.timeZone
}
