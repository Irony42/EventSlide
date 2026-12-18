import type { Event } from '../../../domain/events/event'
import { GuestInvite } from '../../../domain/guestInvites/guestInvite'
import { GUEST_MAIL_BATCH_SIZE } from '../../../domain/guestMail/guestMailLimits'
import { guestMailFreshUntil } from '../../../domain/guestMail/guestMailFreshness'
import type { GuestMailKind } from '../../../domain/guestMail/guestMailKind'
import { budgetDayOf } from '../../../domain/notices/mailPreferences'
import type { PendingGuestMail } from '../../ports/guestMailLedger'
import { cancelledKey, restoredKey } from './cancelKeys'
import { groupRecipients, type GroupedMailDeps } from './groupedGuestMail'
import { deliverQueuedMail } from './queuedGuestMail'

/**
 * G8, "the party is cancelled", and G8b, "the party is back" (spec 45, sections 3.1 and 5): what the host's two acts
 * write to the guests who gave an address.
 *
 * Both go through **the queue** (`enqueue`, `due_until`), like G3: noted in the host's request, tried at once in the
 * background (the host's answer never waits for a relay) and replayed by `sweepGuestMails` while valid, so a day's budget
 * that refuses them is only a delay.
 *
 * - **{@link GuestCancelMails.announce}**: one G8 to each reply that is a recipient of `cancelled` (yes, maybe, waitlist),
 *   key `cancelled@<the instant of the cancellation>`, valid a week. A G8b still waiting from an earlier round is settled:
 *   the party is cancelled again, "it is back" must never leave.
 * - **{@link GuestCancelMails.lift}**: a G8b only to the guests **who got G8** of the round being lifted, key
 *   `restored@<the instant of the restoration>`, valid a week and never past the start. A guest whose G8 never left (it is
 *   still queued, or was refused) gets **no** G8b and the pending G8 is settled: they never heard of the cancellation.
 *
 * The mails carry no word of the host (`guestMails.ts`). Nothing here is logged with an address.
 */

export { cancelledKey, restoredKey }

const RESTORED_PREFIX = 'restored@'
/** No key starts with the empty string's exception: this settles every queued mail of the prefix. */
const NO_EXCEPTION = ''

export interface CancelMailsDeps extends GroupedMailDeps {
  /** The configured origin, without a trailing slash. */
  readonly publicUrl: string
}

/**
 * Why a host's act will write to nobody (the confirmation dialog says it, so the host is not promised a mail that will not
 * leave): no guest left an address, the guests' mails are off for this event, the invitation is switched off, the box has
 * no relay, the invitation has no start, the party has begun (nothing is said about a party that is already on), nobody was
 * told of the cancellation, or the count could not be made.
 */
export type NoMailReason =
  'noAddress' | 'mailsOff' | 'inviteOff' | 'noRelay' | 'noStart' | 'begun' | 'noneTold' | 'unknown'

/** How many guests an act will write to, and **why not** when that is nobody. `reason` is `null` when `count` is above zero. */
export interface MailForecast {
  readonly count: number
  readonly reason: NoMailReason | null
}

export interface GuestCancelMails {
  /**
   * How many guests the host's next act would write to: the recipients with an address when the party is not cancelled
   * (G8), those who got the cancellation when it is (G8b), and, when that is nobody, the reason. The dialog says it.
   */
  willMail(event: Event, invite: GuestInvite, now: Date): Promise<MailForecast>

  /** Queues G8 for the cancellation made at `at` and tries them in the background. How many were queued. */
  announce(input: {
    readonly event: Event
    readonly invite: GuestInvite
    readonly at: Date
  }): Promise<number>

  /**
   * Queues G8b for the guests who got the G8 of the cancellation made at `cancelledAt`, and settles the G8 that never
   * left. How many G8b were queued.
   */
  lift(input: {
    readonly event: Event
    readonly invite: GuestInvite
    readonly cancelledAt: Date
    readonly at: Date
  }): Promise<number>

  /** Resolves when every attempt started has finished (tests, shutdown). */
  idle(): Promise<void>
}

export const makeGuestCancelMails = (deps: CancelMailsDeps): GuestCancelMails => {
  const inFlight = new Set<Promise<void>>()

  /**
   * Tries the rows in the order they were queued, the day's budget taken **by batches of ten** like `sendGroup`'s: ten places
   * at once when they fit, otherwise one by one, so what fits goes. The budget spent stops the rest, which stays queued
   * (the sweep replays it); a row held is **not** an unsent mail until its week is over.
   */
  const attempt = (
    event: Event,
    invite: GuestInvite,
    rows: readonly PendingGuestMail[],
    now: Date,
  ): void => {
    const run = async (): Promise<void> => {
      const day = budgetDayOf(now)
      for (let from = 0; from < rows.length; from += GUEST_MAIL_BATCH_SIZE) {
        const batch = rows.slice(from, from + GUEST_MAIL_BATCH_SIZE)
        const placesTaken = await deps.budget
          .take(day, batch.length, { guest: true })
          .catch(() => false)
        for (const row of batch) {
          // The host's own act: the quiet hours are for what the sweep sends on its own. `deliverQueuedMail` never throws (a
          // store or the relay failing is an outcome, and the row stays queued for the sweep).
          const outcome = await deliverQueuedMail(
            deps,
            event,
            invite,
            row,
            now,
            false,
            placesTaken ? 'held' : 'take',
          )
          if (outcome === 'budget') return
        }
      }
    }
    const started = run().finally(() => inFlight.delete(started))
    inFlight.add(started)
  }

  /** The party's start when this box may write a mail of this kind for the invitation, else null (the page is served with a start only). */
  const writableStart = async (event: Event, invite: GuestInvite, kind: GuestMailKind) =>
    deps.mailer.canDeliver && invite.enabled && (await deps.gate(event.id, kind))
      ? invite.content.startsAt
      : null
  const canWrite = async (event: Event, invite: GuestInvite, kind: GuestMailKind) =>
    (await writableStart(event, invite, kind)) !== null

  return {
    async willMail(event, invite, now) {
      const nobody = (reason: NoMailReason): MailForecast => ({ count: 0, reason })
      try {
        if (!deps.mailer.canDeliver) return nobody('noRelay')
        if (!invite.enabled) return nobody('inviteOff')
        const { startsAt } = invite.content
        if (startsAt === null) return nobody('noStart')
        if (!(await deps.gate(event.id, 'cancelled'))) return nobody('mailsOff')
        const cancelledAt = invite.cancelledAt
        if (cancelledAt === null) {
          const count = (await groupRecipients(deps, event.id, 'cancelled')).length
          return count === 0 ? nobody('noAddress') : { count, reason: null }
        }
        // A party that has begun gets no "it is back" (`lift` writes none): the dialog must not promise it.
        if (now >= startsAt) return nobody('begun')
        const key = cancelledKey(cancelledAt)
        let told = 0
        for (const { rsvp } of await groupRecipients(deps, event.id, 'restored')) {
          if (await deps.ledger.hasSent(rsvp.id, 'cancelled', key)) told += 1
        }
        return told === 0 ? nobody('noneTold') : { count: told, reason: null }
      } catch {
        return nobody('unknown')
      }
    },

    async announce({ event, invite: before, at }) {
      // The invitation as the host's act leaves it: the queue judges each row against the state it finds.
      const invite = GuestInvite.restore({ ...before.toProps(), cancelledAt: at })
      // Whatever happens next, "it is back" must not leave while the party is cancelled (even with the gate closed now).
      for (const rsvp of await deps.rsvps.listByEvent(event.id)) {
        await deps.ledger.settleQueued(rsvp.id, 'restored', RESTORED_PREFIX, NO_EXCEPTION, at)
      }
      if (!(await canWrite(event, invite, 'cancelled'))) return 0
      const key = cancelledKey(at)
      const dueUntil = guestMailFreshUntil('cancelled', at, null)
      const queued: PendingGuestMail[] = []
      for (const { rsvp } of await groupRecipients(deps, event.id, 'cancelled')) {
        if (await deps.ledger.enqueue(rsvp.id, event.id, 'cancelled', key, dueUntil)) {
          queued.push({ rsvpId: rsvp.id, eventId: event.id, kind: 'cancelled', key, dueUntil })
        }
      }
      attempt(event, invite, queued, at)
      return queued.length
    },

    async lift({ event, invite: before, cancelledAt, at }) {
      const invite = GuestInvite.restore({ ...before.toProps(), cancelledAt: null })
      const wasKey = cancelledKey(cancelledAt)
      // **This round's** G8 still waiting (the key is its own prefix: no other round's row starts with it) must not leave now that the party is back, **whether or not** a G8b can be written (the
      // gate, the switch or the relay may be closed this minute and open again before the sweep comes).
      for (const rsvp of await deps.rsvps.listByEvent(event.id)) {
        await deps.ledger.settleQueued(rsvp.id, 'cancelled', wasKey, NO_EXCEPTION, at)
      }
      const startsAt = await writableStart(event, invite, 'restored')
      if (startsAt === null) return 0
      const key = restoredKey(at)
      const dueUntil = guestMailFreshUntil('restored', at, startsAt)
      const queued: PendingGuestMail[] = []
      // G8 and G8b are written to the same replies (yes, maybe, waitlist) that gave an address.
      for (const { rsvp } of await groupRecipients(deps, event.id, 'restored')) {
        if (await deps.ledger.hasSent(rsvp.id, 'cancelled', wasKey)) {
          if (
            at < dueUntil &&
            (await deps.ledger.enqueue(rsvp.id, event.id, 'restored', key, dueUntil))
          ) {
            queued.push({ rsvpId: rsvp.id, eventId: event.id, kind: 'restored', key, dueUntil })
          }
        }
      }
      attempt(event, invite, queued, at)
      return queued.length
    },

    async idle() {
      await Promise.all([...inFlight])
    },
  }
}
