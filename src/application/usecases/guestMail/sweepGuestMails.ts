import { DEFAULT_NOTICE_TIME_ZONE, inQuietHours } from '../../../domain/notices/quietHours'
import type { EventId } from '../../../domain/shared/ids'
import type { GuestInvite } from '../../../domain/guestInvites/guestInvite'
import type { Event } from '../../../domain/events/event'
import type { Clock } from '../../ports/clock'
import type { EventRepository } from '../../ports/eventRepository'
import type { GuestInviteRepository } from '../../ports/guestInviteRepository'
import { deliverQueuedMail, type QueuedMailDeps } from './queuedGuestMail'

/**
 * The guests' mails that the retention sweep and `npm run purge` send (spec 45, section 5). **Queue part only for now**: the
 * mails noted "to send" in a request (G3 today, G8 and G8b later) and not yet sent are replayed while they are valid, in the
 * order of their deadline, **from 08:00 to 21:00** in the invitation's zone. The queued mails past their deadline are settled
 * without being sent. Run **before** `purgeExpiredRsvps` in the same pass.
 *
 * Without a relay **nothing is sent and nothing is noted**. A mail the day's budget or a ceiling refuses stays queued; the pass
 * stops asking the budget at its first refusal. It never throws: a mail that cannot be examined is `failed`.
 */

/** How many queued mails one pass looks at. */
export const SWEEP_GUEST_MAILS_BATCH = 100

/** How many pages one pass reads at most: a bound, so a queue of rows that cannot go now is not read for ever. */
export const SWEEP_GUEST_MAILS_PAGES = 20

export interface SweepGuestMailsReport {
  /** Queued mails this pass looked at and settled one way or the other. */
  readonly noticed: number
  /** Messages the relay accepted. */
  readonly sent: number
  /** Messages the relay refused or that failed: not retried, the page remains. */
  readonly unsent: number
  /** Mails held back by the day's budget or a ceiling: they stay queued. */
  readonly skippedBudget: number
  /** Mails settled without being sent because they were no longer worth sending. */
  readonly stale: number
  /** Mails that could not be examined. */
  readonly failed: number
}

export interface SweepGuestMailsDeps extends QueuedMailDeps {
  readonly events: Pick<EventRepository, 'findById'>
  readonly invites: Pick<GuestInviteRepository, 'findByEvent'>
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
    let noticed = 0
    let sent = 0
    let unsent = 0
    let skippedBudget = 0
    let failed = 0
    let stale = 0
    try {
      stale += await deps.ledger.closeExpired(now)
      const seen = new Map<EventId, { event: Event; invite: GuestInvite } | null>()
      // What this pass leaves queued (quiet hours, an unknown kind, a missing event, a refusal) would come back at the head of
      // every page: the next page starts after those, so a hundred rows that wait never hold back the ones behind them.
      let offset = 0
      let stopped = false
      for (let page = 0; page < SWEEP_GUEST_MAILS_PAGES && !stopped; page += 1) {
        const rows = await deps.ledger.pending(now, SWEEP_GUEST_MAILS_BATCH, offset)
        for (const row of rows) {
          try {
            if (!seen.has(row.eventId)) {
              const event = await deps.events.findById(row.eventId)
              const invite = event === null ? null : await deps.invites.findByEvent(row.eventId)
              seen.set(row.eventId, event === null || invite === null ? null : { event, invite })
            }
            const found = seen.get(row.eventId) ?? null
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
              else skippedBudget += 1
              // The day's budget is the box's: the next mails would meet the same refusal.
              if (outcome === 'budget') {
                stopped = true
                break
              }
              continue
            }
            noticed += 1
            if (outcome === 'sent') sent += 1
            else if (outcome === 'refused' || outcome === 'failed') unsent += 1
            else if (outcome === 'stale') stale += 1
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
    return { noticed, sent, unsent, skippedBudget, stale, failed }
  }
}
