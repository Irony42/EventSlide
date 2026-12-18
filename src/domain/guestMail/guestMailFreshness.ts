import { MS_PER_DAY } from '../shared/time'
import type { GuestMailKind } from './guestMailKind'
import { RECOVER_TOKEN_TTL_MS } from './guestMailLimits'

/** A mail sent "at once" (G1, G7) must leave during the request that asked for it, with a margin for a slow relay. */
const IMMEDIATE_VALID_MS = 10 * 60 * 1000

/** G3 stays worth sending three days. */
const PROMOTED_VALID_MS = 3 * MS_PER_DAY

/** G8 and G8b stay worth sending a week. */
const CANCEL_VALID_MS = 7 * MS_PER_DAY

/** G5 stops being worth sending two hours before the start. */
const EVE_STOPS_BEFORE_START_MS = 2 * 60 * 60 * 1000

/**
 * The first instant a guest mail is no longer worth sending (spec 45, section 3.1, column "Valide"). Past it, the mail is
 * **noted without being sent**: a box back after an outage, a relay down for a week or a ceiling reached for days never
 * mails a reminder for a party that is over.
 *
 * `trigger` is the instant the mail is about (the reply, the promotion, the cancellation, the last change). `notAfter` is
 * the instant the party itself puts an end to the mail, for the kinds that have one: the **start** for `changed`, `eve`
 * (two hours before it), `promoted` and `restored`, the **deadline** for `maybeNudge`. A kind that needs it and gets
 * none is stale at once: a mail whose bound is unknown is not sent.
 */
export const guestMailFreshUntil = (
  kind: GuestMailKind,
  trigger: Date,
  notAfter: Date | null,
): Date => {
  const t = trigger.getTime()
  // No bound is the epoch: every kind that reads it is then stale.
  const bound = notAfter === null ? 0 : notAfter.getTime()
  switch (kind) {
    case 'receipt':
    case 'album':
      return new Date(t + IMMEDIATE_VALID_MS)
    case 'recover':
      return new Date(t + RECOVER_TOKEN_TTL_MS)
    case 'promoted':
      return new Date(Math.min(t + PROMOTED_VALID_MS, bound))
    case 'changed':
    case 'maybeNudge':
      return new Date(bound)
    case 'eve':
      return new Date(bound - EVE_STOPS_BEFORE_START_MS)
    case 'cancelled':
      return new Date(t + CANCEL_VALID_MS)
    case 'restored':
      return new Date(Math.min(t + CANCEL_VALID_MS, bound))
  }
}

/** Whether the mail may still go out: strictly before {@link guestMailFreshUntil}. */
export const isFreshGuestMail = (
  kind: GuestMailKind,
  trigger: Date,
  now: Date,
  notAfter: Date | null = null,
): boolean => now.getTime() < guestMailFreshUntil(kind, trigger, notAfter).getTime()
