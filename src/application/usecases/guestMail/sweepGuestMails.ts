import { DEFAULT_NOTICE_TIME_ZONE, inQuietHours } from '../../../domain/notices/quietHours'
import { localDayOf } from '../../../domain/shared/localDay'
import { addDays } from '../../../domain/shared/time'
import type { EventId } from '../../../domain/shared/ids'
import type { Clock } from '../../ports/clock'
import type { EventRepository } from '../../ports/eventRepository'
import type { GuestInviteRepository } from '../../ports/guestInviteRepository'
import type { ExpiredGuestMail, UnsentGuestMail } from '../../ports/guestMailLedger'
import { deliverQueuedMail } from './queuedGuestMail'
import { EVE_CANDIDATES_AHEAD_MS, sweepEveGuestMail } from './sweepEveGuestMails'
import {
  sweepChangedGuestMail,
  type PartTally,
  type SweepFlow,
  type SweepSubject,
} from './sweepChangedGuestMails'
import { sweepMaybeGuestMail, type SweepMaybeDeps } from './sweepMaybeGuestMails'

/**
 * The guests' mails that the retention sweep and `npm run purge` send (spec 45, section 5), in the order of the budget:
 *
 * 1. **the queue**: the mails noted "to send" in a request (G3 today, G8 and G8b later) and not yet sent are replayed while
 *    they are valid, in the order of their deadline. The queued mails past their deadline are settled without being sent,
 *    and counted for the host when they never left (`unsentGuestMails`);
 * 2. **G4**, the invitation changed (`sweepChangedGuestMail`);
 * 3. **G6**, the nudge to the `maybe` replies (`sweepMaybeGuestMail`).
 *
 * 4. **G5**, the eve of the party (`sweepEveGuestMail`), **last** in the day's budget.
 *
 * Everything leaves **from 08:00 to 21:00** in the invitation's zone, and a part
 * that meets the day's budget spent stops the next ones. Run **before** `purgeExpiredRsvps` in the same pass.
 *
 * Without a relay **nothing is sent and nothing is noted**. A mail the day's budget or a ceiling refuses stays queued, or
 * stays to do (the next pass takes it again while it is valid). It never throws: a mail that cannot be examined is `failed`.
 */

/** How many queued mails one pass looks at. */
export const SWEEP_GUEST_MAILS_BATCH = 100

/** How many expired queued mails one pass settles at most (the rest comes next pass). */
export const SWEEP_GUEST_MAILS_EXPIRED = 500

/** How many pages one pass reads at most: a bound, so a queue of rows that cannot go now is not read for ever. */
export const SWEEP_GUEST_MAILS_PAGES = 20

/** G6's candidates: the events whose deadline is this close, either side of today (UTC days, the zone is judged after). */
const NUDGE_BACK_DAYS = 2
const NUDGE_AHEAD_DAYS = 4

export interface SweepGuestMailsReport {
  /** Mails this pass looked at and settled one way or the other. */
  readonly noticed: number
  /** Messages the relay accepted. */
  readonly sent: number
  /** Messages the relay refused or that failed: not retried, the page remains. */
  readonly unsent: number
  /** Mails held back by the day's budget or a ceiling: they stay to do. */
  readonly skippedBudget: number
  /** Mails settled without being sent because they were no longer worth sending. */
  readonly stale: number
  /** Mails that could not be examined. */
  readonly failed: number
}

export interface SweepGuestMailsDeps extends SweepMaybeDeps {
  readonly events: Pick<EventRepository, 'findById'>
  readonly invites: SweepMaybeDeps['invites'] &
    Pick<
      GuestInviteRepository,
      | 'findByEvent'
      | 'eventsWithPendingChange'
      | 'eventsWithRsvpDeadlineBetween'
      | 'eventsStartingBetween'
    >
  readonly clock: Clock
}

export type SweepGuestMails = () => Promise<SweepGuestMailsReport>

const NOTHING: SweepGuestMailsReport = {
  noticed: 0,
  sent: 0,
  unsent: 0,
  skippedBudget: 0,
  stale: 0,
  failed: 0,
}

export const makeSweepGuestMails = (deps: SweepGuestMailsDeps): SweepGuestMails => {
  return async () => {
    if (!deps.mailer.canDeliver) return NOTHING
    const now = deps.clock.now()
    const tally: PartTally = { sent: 0, unsent: 0, skippedBudget: 0, stale: 0, noticed: 0 }
    let failed = 0
    const flow: SweepFlow = { budgetOut: false }

    const seen = new Map<EventId, SweepSubject | null>()
    const load = async (eventId: EventId): Promise<SweepSubject | null> => {
      if (!seen.has(eventId)) {
        const event = await deps.events.findById(eventId)
        const invite = event === null ? null : await deps.invites.findByEvent(eventId)
        seen.set(eventId, event === null || invite === null ? null : { event, invite })
      }
      return seen.get(eventId) ?? null
    }

    // 1. The queue.
    try {
      // The queued mails past their deadline are settled, and counted for the host when they were still wanted (the gate
      // open, an address still there): the settling and the count are one transaction. One event at a time, so one that
      // cannot be settled costs the replay of the others nothing.
      const expired = new Map<EventId, ExpiredGuestMail[]>()
      for (const mail of await deps.ledger.expired(now, SWEEP_GUEST_MAILS_EXPIRED)) {
        expired.set(mail.eventId, [...(expired.get(mail.eventId) ?? []), mail])
      }
      for (const [eventId, mails] of expired) {
        try {
          const counted: UnsentGuestMail[] = []
          for (const mail of mails) {
            counted.push({
              ...mail,
              counted:
                (await deps.gate(eventId, mail.kind)) &&
                (await deps.contacts.findByRsvp(eventId, mail.rsvpId)) !== null,
            })
          }
          tally.stale += await deps.ledger.settleSkipped(counted, now)
        } catch {
          failed += 1
        }
      }
      // What this pass leaves queued (quiet hours, an unknown kind, a missing event, a refusal) would come back at the head of
      // every page: the next page starts after those, so a hundred rows that wait never hold back the ones behind them.
      let offset = 0
      for (let page = 0; page < SWEEP_GUEST_MAILS_PAGES && !flow.budgetOut; page += 1) {
        const rows = await deps.ledger.pending(now, SWEEP_GUEST_MAILS_BATCH, offset)
        for (const row of rows) {
          try {
            const found = await load(row.eventId)
            if (found === null) {
              offset += 1
              continue
            }
            const quiet = inQuietHours(
              now,
              found.invite.content.timeZone ?? DEFAULT_NOTICE_TIME_ZONE,
            )
            const outcome = await deliverQueuedMail(
              deps,
              found.event,
              found.invite,
              row,
              now,
              quiet,
            )
            if (outcome === null || outcome === 'quiet') {
              offset += 1
              continue
            }
            if (outcome === 'budget' || outcome === 'throttled' || outcome === 'unclaimed') {
              offset += 1
              if (outcome === 'unclaimed') failed += 1
              else tally.skippedBudget += 1
              // The day's budget is the box's: the next mails would meet the same refusal.
              if (outcome === 'budget') {
                flow.budgetOut = true
                break
              }
              continue
            }
            tally.noticed += 1
            if (outcome === 'sent') tally.sent += 1
            else if (outcome === 'refused' || outcome === 'failed') tally.unsent += 1
            else if (outcome === 'stale') tally.stale += 1
          } catch {
            offset += 1
            failed += 1
          }
        }
        if (rows.length < SWEEP_GUEST_MAILS_BATCH) break
      }
    } catch {
      failed += 1
    }

    // 2. G4, 3. G6 and 4. G5: one event at a time, so an event that cannot be read costs the others nothing.
    const grouped = async (
      eventIds: () => Promise<readonly EventId[]>,
      part: typeof sweepChangedGuestMail | typeof sweepMaybeGuestMail | typeof sweepEveGuestMail,
    ): Promise<void> => {
      try {
        for (const eventId of await eventIds()) {
          try {
            const subject = await load(eventId)
            if (subject !== null) await part(deps, subject, now, tally, flow)
          } catch {
            failed += 1
          }
        }
      } catch {
        failed += 1
      }
    }
    await grouped(() => deps.invites.eventsWithPendingChange(), sweepChangedGuestMail)
    await grouped(
      () =>
        deps.invites.eventsWithRsvpDeadlineBetween(
          localDayOf(addDays(now, -NUDGE_BACK_DAYS), 'UTC'),
          localDayOf(addDays(now, NUDGE_AHEAD_DAYS), 'UTC'),
        ),
      sweepMaybeGuestMail,
    )
    await grouped(
      () =>
        deps.invites.eventsStartingBetween(now, new Date(now.getTime() + EVE_CANDIDATES_AHEAD_MS)),
      sweepEveGuestMail,
    )

    return { ...tally, failed }
  }
}
