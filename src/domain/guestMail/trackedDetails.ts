import type { GuestInviteContent } from '../guestInvites/guestInviteContent'
import { DEFAULT_NOTICE_TIME_ZONE, usableTimeZone } from '../notices/quietHours'
import {
  CHANGE_MAIL_DELAY_MS,
  CHANGE_MAIL_MIN_GAP_MS,
  CHANGE_MAILS_PER_EVENT,
} from './guestMailLimits'

/**
 * What a guest is told changed (spec 45, G4): the day and hour of the start **as the invitation displays them**, the
 * venue's name and the postal address. Nothing else (the programme, the host's word, the practical information) is
 * mailed: it changes on the page and nobody is written to.
 */
export interface TrackedDetails {
  /**
   * The instant of the start (ISO, to the millisecond), or the day alone (`YYYY-MM-DD`) while no hour is
   * known; `null` while there is no start.
   */
  readonly startsAt: string | null
  /** The start read in the invitation's own zone: `YYYY-MM-DDTHH:mm`, or the day alone without an hour. */
  readonly startsLocal: string | null
  readonly venueName: string | null
  readonly address: string | null
}

export type TrackedField = keyof TrackedDetails

const FIELDS: readonly TrackedField[] = ['startsAt', 'startsLocal', 'venueName', 'address']

const formatterOf = new Map<string, Intl.DateTimeFormat>()

/** `YYYY-MM-DDTHH:mm` on the wall clock of `timeZone` (an unreadable zone falls back to the notices' own). */
const localReading = (at: Date, timeZone: string | null): string => {
  const zone = usableTimeZone(timeZone, DEFAULT_NOTICE_TIME_ZONE)
  let formatter = formatterOf.get(zone)
  if (formatter === undefined) {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
    formatterOf.set(zone, formatter)
  }
  const parts: Record<string, string> = {}
  for (const p of formatter.formatToParts(at)) parts[p.type] = p.value
  return `${parts['year']}-${parts['month']}-${parts['day']}T${parts['hour']}:${parts['minute']}`
}

/**
 * The tracked details of an invitation's content. **The start is tracked twice**: the instant, and the wall-clock reading in
 * the invitation's zone. Either moving is a change: 20:00 in Paris made 20:00 in Tokyo is another instant that reads the same,
 * and a zone fixed so that the displayed hour changes is the same instant that reads differently. The same instant read the
 * same way is no change. **Without an hour both are the day alone** (spec 54): noon is no news to anybody, and
 * neither is another zone for the same day.
 */
export const trackedDetails = (
  content: Pick<
    GuestInviteContent,
    'startsAt' | 'startTimeKnown' | 'timeZone' | 'venueName' | 'address'
  >,
): TrackedDetails => {
  const { startsAt, startTimeKnown, timeZone, venueName, address } = content
  if (startsAt === null) return { startsAt: null, startsLocal: null, venueName, address }
  const local = localReading(startsAt, timeZone)
  const day = local.slice(0, 10)
  return startTimeKnown
    ? { startsAt: startsAt.toISOString(), startsLocal: local, venueName, address }
    : { startsAt: day, startsLocal: day, venueName, address }
}

const DAY_ONLY_LENGTH = 10

/**
 * `previous` as it stands beside `after`: **taking the hour away without moving the day tells nobody
 * anything** (spec 54), so what was known of the start before is then read as that day alone.
 */
const hourForgotten = (previous: TrackedDetails, after: TrackedDetails): TrackedDetails =>
  after.startsLocal?.length === DAY_ONLY_LENGTH &&
  previous.startsLocal !== after.startsLocal &&
  previous.startsLocal?.slice(0, DAY_ONLY_LENGTH) === after.startsLocal
    ? { ...previous, startsAt: after.startsAt, startsLocal: after.startsLocal }
    : previous

/**
 * The details the guests hold once `current` has been dealt with, `mailed` being what they were last told:
 * the baseline to keep. It is `current`, except that **an hour they were told is not forgotten** when the host
 * takes it away without moving the day: putting the same hour back is then no news to them, and another one is.
 */
export const toldDetails = (
  mailed: TrackedDetails | null,
  current: TrackedDetails,
): TrackedDetails =>
  mailed !== null && hourForgotten(mailed, current) !== mailed
    ? { ...current, startsAt: mailed.startsAt, startsLocal: mailed.startsLocal }
    : current

/**
 * The fields that differ between what was last mailed and what is now, or `null` for nothing (no baseline yet, or
 * nothing differs). An order that is always the same, so a mail and its test read alike.
 */
export const changedFields = (
  mailed: TrackedDetails | null,
  current: TrackedDetails,
): readonly TrackedField[] | null => {
  if (mailed === null) return null
  const told = hourForgotten(mailed, current)
  const changed = FIELDS.filter((field) => told[field] !== current[field])
  return changed.length === 0 ? null : changed
}

/**
 * What the sweep does about a change (spec 45, G4):
 *
 * - `none`: nothing changed since the last mail;
 * - `wait`: it changed less than two hours ago, so a second correction can still join the first, **or** the last change
 *   mail left less than a day ago (one G4 a day): the change stays pending and goes in the next mail, it is not lost;
 * - `send`: due, or the follow-up of a round already started (counted once, so neither the day's gap nor the cap apply to it);
 * - `advance`: due, but the cap of three per event is reached: **the sent state moves on without one**,
 *   the page alone says it.
 */
export type ChangeMailDecision = 'none' | 'wait' | 'send' | 'advance'

export const changeMailDue = (
  detailsChangedAt: Date | null,
  changeMailsSent: number,
  lastChangeMailAt: Date | null,
  now: Date,
  /** A round whose first mail already left (and was counted): its remaining guests are not a new round. */
  continuing = false,
): ChangeMailDecision => {
  if (detailsChangedAt === null) return 'none'
  if (now.getTime() - detailsChangedAt.getTime() < CHANGE_MAIL_DELAY_MS) return 'wait'
  if (continuing) return 'send'
  if (changeMailsSent >= CHANGE_MAILS_PER_EVENT) return 'advance'
  if (
    lastChangeMailAt !== null &&
    now.getTime() - lastChangeMailAt.getTime() < CHANGE_MAIL_MIN_GAP_MS
  ) {
    return 'wait'
  }
  return 'send'
}

/** The ledger key of the G4 of one round of changes: the instant of the last change, so a later round owes its own mail. */
export const changeMailKey = (changedAt: Date): string => `changed@${changedAt.toISOString()}`

/** G6's ledger key: **one nudge per reply**, whatever happens to the deadline afterwards. */
export const MAYBE_NUDGE_KEY = 'nudge'

const textOrNull = (raw: unknown): string | null | undefined =>
  raw === null || typeof raw === 'string' ? raw : undefined

/**
 * The details last mailed, read back from the column (JSON): `null` for anything that is not three texts-or-nulls, so
 * a damaged cell is the same as "no baseline yet" and never a false change.
 */
export const parseTrackedDetails = (raw: unknown): TrackedDetails | null => {
  if (typeof raw !== 'object' || raw === null) return null
  const record = raw as Record<string, unknown>
  const startsAt = textOrNull(record['startsAt'])
  const startsLocal = textOrNull(record['startsLocal'])
  const venueName = textOrNull(record['venueName'])
  const address = textOrNull(record['address'])
  if (
    startsAt === undefined ||
    startsLocal === undefined ||
    venueName === undefined ||
    address === undefined
  )
    return null
  return { startsAt, startsLocal, venueName, address }
}

/** What the invitation keeps between two sweeps: the details last mailed and the last moment they changed since. */
export interface ChangeTracking {
  readonly mailed: TrackedDetails
  readonly changedAt: Date | null
  /** The day or the hour moved: what was counted as "could not leave in time" was about the old date. */
  readonly resetUnsent?: boolean
}

/**
 * The change tracking after the host saved the invitation (spec 45, G4).
 *
 * - **No baseline yet** (an invitation from before the feature, or the first save): the baseline is the content **as it
 *   was before this save**, which is what the guests were told; the migration cannot fill it (it needs the IANA zones);
 * - the details are back to the baseline: nothing to say, `changedAt` is cleared (a change reverted before the mail left);
 * - this save only took the hour away: nobody is written to, and the baseline **keeps the hour they were told**
 *   ({@link toldDetails}), so that putting it back says nothing either;
 * - this save moved a tracked detail: `changedAt` is `now` (**the last change**, the mail waits two hours after it);
 * - this save touched none of them (the programme, the host's word): the moment of the earlier change stands.
 */
export const trackDetailsChange = (input: {
  readonly mailed: TrackedDetails | null
  readonly before: TrackedDetails
  readonly after: TrackedDetails
  readonly changedAt: Date | null
  readonly now: Date
}): ChangeTracking => {
  const before = hourForgotten(input.before, input.after)
  const mailed = input.mailed ?? input.before
  const resetUnsent =
    before.startsAt !== input.after.startsAt || before.startsLocal !== input.after.startsLocal
  if (changedFields(mailed, input.after) === null) return { mailed, changedAt: null, resetUnsent }
  const movedNow = changedFields(before, input.after) !== null
  return {
    mailed,
    changedAt: movedNow ? input.now : (input.changedAt ?? input.now),
    resetUnsent,
  }
}
