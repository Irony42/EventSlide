import { addDays } from '../shared/time'

/**
 * When replies are erased (spec 30, section 7). They hold names and, sometimes, health data, so
 * they do not outlive the party by much:
 *
 * - **30 days after the event closed.** Archiving stamps `closedAt` too, so it is covered by this
 *   one; reopening clears it, and nothing erased comes back;
 * - **60 days after the evening's start, or after the last change of its date if that is later** (spec 54),
 *   which bounds an event that was never closed (a draft never opened, a party nobody closed) and keeps a
 *   mistyped year, or the upgrade itself, from erasing anything at once;
 * - the event's own purge takes them sooner, as everything of the event, and the purge **hold does
 *   not keep them**.
 *
 * The earlier of the two dates wins.
 *
 * The dates compared in SQL are stored as ISO text from `toISOString()` (`events.closed_at`,
 * `events.starts_at`, `events.date_saved_at`): the sweep's TEXT comparison is correct only because every one of
 * them has the same fixed-width UTC form.
 */
export const RSVP_KEPT_AFTER_CLOSE_DAYS = 30
export const RSVP_KEPT_AFTER_START_DAYS = 60

/** The facts the two clocks run on. */
export interface RsvpExpiryDates {
  readonly closedAt: Date | null
  readonly startsAt: Date | null
  /** When the date was last saved; it only ever postpones the start's clock. */
  readonly dateSavedAt?: Date | null
}

/** The moment a reply must be gone, or `null` when neither clock runs. */
export const rsvpExpiryOf = (dates: RsvpExpiryDates): Date | null => {
  const afterClose =
    dates.closedAt === null ? null : addDays(dates.closedAt, RSVP_KEPT_AFTER_CLOSE_DAYS)
  const saved = dates.dateSavedAt ?? null
  const from =
    dates.startsAt !== null && saved !== null && saved.getTime() > dates.startsAt.getTime()
      ? saved
      : dates.startsAt
  const afterStart = from === null ? null : addDays(from, RSVP_KEPT_AFTER_START_DAYS)
  if (afterClose === null) return afterStart
  if (afterStart === null) return afterClose
  return afterClose.getTime() <= afterStart.getTime() ? afterClose : afterStart
}

/** Expired from the very instant of its date (day 30 is gone, day 29 is kept). */
export const isRsvpExpired = (dates: RsvpExpiryDates, now: Date): boolean => {
  const expiry = rsvpExpiryOf(dates)
  return expiry !== null && expiry.getTime() <= now.getTime()
}

/**
 * The same rule turned into two cutoffs a query can compare with the columns: an event whose
 * `closedAt` is at or before `closedBy`, or whose `startsAt` **and** `dateSavedAt` (when there is one) are
 * at or before `startedBy`, has expired. The adapter uses these so the SQL cannot disagree with {@link isRsvpExpired}.
 */
export const rsvpCutoffs = (now: Date): { readonly closedBy: Date; readonly startedBy: Date } => ({
  closedBy: addDays(now, -RSVP_KEPT_AFTER_CLOSE_DAYS),
  startedBy: addDays(now, -RSVP_KEPT_AFTER_START_DAYS),
})
