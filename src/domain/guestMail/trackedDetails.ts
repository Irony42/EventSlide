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
  /** `YYYY-MM-DDTHH:mm`, the start read in the invitation's own zone; `null` while there is no start. */
  readonly startsLocal: string | null
  readonly venueName: string | null
  readonly address: string | null
}

export type TrackedField = keyof TrackedDetails

const FIELDS: readonly TrackedField[] = ['startsLocal', 'venueName', 'address']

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
 * The tracked details of an invitation's content. **The start is the wall-clock reading in the invitation's zone**: a
 * zone changed so that the displayed hour changes is a change, and the same instant displayed the same way is not.
 */
export const trackedDetails = (
  content: Pick<GuestInviteContent, 'startsAt' | 'timeZone' | 'venueName' | 'address'>,
): TrackedDetails => ({
  startsLocal: content.startsAt === null ? null : localReading(content.startsAt, content.timeZone),
  venueName: content.venueName,
  address: content.address,
})

/**
 * The fields that differ between what was last mailed and what is now, or `null` for nothing (no baseline yet, or
 * nothing differs). An order that is always the same, so a mail and its test read alike.
 */
export const changedFields = (
  mailed: TrackedDetails | null,
  current: TrackedDetails,
): readonly TrackedField[] | null => {
  if (mailed === null) return null
  const changed = FIELDS.filter((field) => mailed[field] !== current[field])
  return changed.length === 0 ? null : changed
}

/**
 * What the sweep does about a change (spec 45, G4):
 *
 * - `none`: nothing changed since the last mail;
 * - `wait`: it changed less than two hours ago, so a second correction can still join the first, **or** the last change
 *   mail left less than a day ago (one G4 a day): the change stays pending and goes in the next mail, it is not lost;
 * - `send`: due;
 * - `advance`: due, but the cap of three per event is reached: **the sent state moves on without one**,
 *   the page alone says it.
 */
export type ChangeMailDecision = 'none' | 'wait' | 'send' | 'advance'

export const changeMailDue = (
  detailsChangedAt: Date | null,
  changeMailsSent: number,
  lastChangeMailAt: Date | null,
  now: Date,
): ChangeMailDecision => {
  if (detailsChangedAt === null) return 'none'
  if (now.getTime() - detailsChangedAt.getTime() < CHANGE_MAIL_DELAY_MS) return 'wait'
  if (changeMailsSent >= CHANGE_MAILS_PER_EVENT) return 'advance'
  if (
    lastChangeMailAt !== null &&
    now.getTime() - lastChangeMailAt.getTime() < CHANGE_MAIL_MIN_GAP_MS
  ) {
    return 'wait'
  }
  return 'send'
}
