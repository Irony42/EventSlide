import { MS_PER_DAY } from '../shared/time'

/**
 * The ceilings that keep a public form from being used to write to strangers (spec 45, section 7). They are
 * **counted outside the replies** (`guest_mail_throttle`): erasing a reply and giving it again must not reset them.
 */

/** Mails of **every kind** one address can be sent in a UTC day, across the whole box (the 5 and 3 below sit inside it). */
export const GUEST_MAILS_PER_ADDRESS_PER_DAY = 10

/** G1 mails one address can be sent in a UTC day, across the whole box. */
export const RECEIPTS_PER_ADDRESS_PER_DAY = 5

/** G2 mails one address can be sent in a UTC day, across the whole box. */
export const RECOVERS_PER_ADDRESS_PER_DAY = 3

/** Mails to guests one event can send in a UTC day, every kind together. */
export const GUEST_MAILS_PER_EVENT_PER_DAY = 200

/** Times a reply's address may be added or changed in a UTC day. */
export const ADDRESS_CHANGES_PER_REPLY_PER_DAY = 3

/** How long a recovery link works: one hour, once. */
export const RECOVER_TOKEN_TTL_MS = 60 * 60 * 1000

/** A grouped send takes the budget by batches of this many mails. */
export const GUEST_MAIL_BATCH_SIZE = 10

/** G4 waits this long after the last change, so three corrections make one mail. */
export const CHANGE_MAIL_DELAY_MS = 2 * 60 * 60 * 1000

/** At most one G4 in this time. */
export const CHANGE_MAIL_MIN_GAP_MS = MS_PER_DAY

/** At most this many G4 per event. */
export const CHANGE_MAILS_PER_EVENT = 3

/** At most this many H1 per event (the host's "a place was freed"). */
export const FREED_NOTICES_PER_EVENT = 3

/** A recovery mail names at most this many replies. */
export const RECOVER_LINKS_MAX = 5

/** A reply holds at most this many live recovery links; arming another drops the oldest. */
export const RECOVER_LINKS_PER_REPLY_MAX = 3

/** The longest line of the host's own words a guest mail repeats. */
export const SAFE_LINE_MAX_CHARS = 80

/**
 * How long a guest who reached a per-day limit is asked to wait (`Retry-After`): until the UTC day the counters are
 * kept by ends, which is when they start again. At least one second.
 */
export const secondsUntilNextUtcDay = (now: Date): number => {
  const startOfDay = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  return Math.max(1, Math.ceil((startOfDay + 86_400_000 - now.getTime()) / 1000))
}

/** The throttle counters are kept this many days: the day's and yesterday's, no more. */
export const GUEST_THROTTLE_KEPT_DAYS = 2

/** The throttle's two scopes and its kinds (`guest_mail_throttle`). */
export const throttleScopeOfAddress = (key: string): string => `addr:${key}`
export const throttleScopeOfEvent = (eventId: string): string => `event:${eventId}`
