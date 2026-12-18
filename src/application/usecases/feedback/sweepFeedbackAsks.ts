import { DEFAULT_CLIENT_LOCALE } from '../../../domain/clients/clientLocale'
import { chooseAsk } from '../../../domain/feedback/feedbackAsk'
import { feedbackAskMail, feedbackFormLink } from '../../../domain/mail/feedbackMails'
import { isFresh } from '../../../domain/notices/noticeFreshness'
import {
  DEFAULT_NOTICE_TIME_ZONE,
  inQuietHours,
  usableTimeZone,
} from '../../../domain/notices/quietHours'
import type { EventId, UserId } from '../../../domain/shared/ids'
import type { ClientRepository } from '../../ports/clientRepository'
import type { Clock } from '../../ports/clock'
import type { EventMailNoticeLedger } from '../../ports/eventMailNoticeLedger'
import type { GuestInviteRepository } from '../../ports/guestInviteRepository'
import type { HostFeedbackRepository } from '../../ports/hostFeedbackRepository'
import type { Logger } from '../../ports/logger'
import type { MailBudget } from '../../ports/mailBudget'
import type { MailPreferenceRepository } from '../../ports/mailPreferenceRepository'
import type { Mailer } from '../../ports/mailer'
import type { UserRepository } from '../../ports/userRepository'
import { candidatesNotBefore, offeredEvenings } from './currentAsk'
import { deliverNotice } from '../notices/noticeDelivery'

/**
 * The one mail that asks a host for their opinion (spec 43, section 3.3, ADR 0025), sent by the retention sweep.
 *
 * **Once per account, ever**: the box writes to an account about it a single time, for the evening the account is then
 * asked about (`chooseAsk`: nothing for an account that gave a feedback, said "never", or said "later" with nothing
 * finished since). "Later" sends no second mail. It is a notice of the `event` family, so it follows
 * `deliverNotice`'s order (stale, quiet hours in the invitation's zone, the account's switch, the day's budget, noted in
 * `event_mail_notices` **before** it is sent), and `HOST_MAIL_NOTICES=off` or a box with no relay sends and notes nothing.
 * The language is the client's. A notice that is held back (quiet hours, the budget) comes back on the next pass; one
 * that is stale or that nobody receives is noted without being sent, and the account is not written to again either.
 *
 * Bounded read: the evenings that finished within the offer window (one query). Never throws: an account that cannot be
 * examined is `failed`.
 */

export interface SweepFeedbackAsksReport {
  /** The accounts written to (or whose notice was noted without a mail) this run. */
  readonly noticed: number
  /** Messages the relay accepted. */
  readonly sent: number
  /** Messages that could not be sent: not retried. */
  readonly unsent: number
  /** Notices held back by the day's budget: they come back while they are fresh. */
  readonly skippedBudget: number
  readonly failed: readonly UserId[]
}

export interface SweepFeedbackAsksDeps {
  readonly feedback: Pick<
    HostFeedbackRepository,
    'listCandidates' | 'findByUser' | 'decisionOf' | 'wasMailed' | 'markMailed'
  >
  readonly users: Pick<UserRepository, 'findById'>
  readonly preferences: Pick<MailPreferenceRepository, 'forUser'>
  readonly clients: Pick<ClientRepository, 'findById'>
  readonly invites: Pick<GuestInviteRepository, 'findByEvent'>
  readonly notices: Pick<EventMailNoticeLedger, 'note' | 'has'>
  readonly budget: Pick<MailBudget, 'take' | 'count'>
  readonly mailer: Mailer
  readonly clock: Clock
  readonly logger: Logger
  /** `PUBLIC_URL` without a trailing slash. */
  readonly publicUrl: string
  /** `HOST_MAIL_NOTICES` is not `off`. */
  readonly hostMailNotices: boolean
  /** `HOST_FEEDBACK=on`. */
  readonly enabled: boolean
}

export type SweepFeedbackAsks = () => Promise<SweepFeedbackAsksReport>

const NOTHING: SweepFeedbackAsksReport = {
  noticed: 0,
  sent: 0,
  unsent: 0,
  skippedBudget: 0,
  failed: [],
}

/** The key of the notice: one per account, on the event it was written about. */
export const feedbackAskKey = (userId: UserId): string => `ask:${userId}`

export const makeSweepFeedbackAsks = (deps: SweepFeedbackAsksDeps): SweepFeedbackAsks => {
  const { feedback, users, preferences, clients, invites, notices, mailer, clock, logger } = deps

  return async () => {
    if (!deps.enabled || !deps.hostMailNotices || !mailer.canDeliver) return NOTHING

    const now = clock.now()
    let candidates
    try {
      candidates = await feedback.listCandidates({ notBefore: candidatesNotBefore(now) })
    } catch (error) {
      logger.error('feedback asks could not list the evenings', {
        error: error instanceof Error ? error.name : 'unknown',
      })
      return NOTHING
    }

    const byUser = new Map<UserId, typeof candidates>()
    for (const candidate of candidates) {
      byUser.set(candidate.userId, [...(byUser.get(candidate.userId) ?? []), candidate])
    }

    let noticed = 0
    let sent = 0
    let unsent = 0
    let skippedBudget = 0
    const failed: UserId[] = []

    for (const [userId, rows] of byUser) {
      try {
        if (await feedback.wasMailed(userId)) continue
        const asked = chooseAsk(offeredEvenings(rows, now), {
          gaveFeedback: (await feedback.findByUser(userId)) !== null,
          decision: await feedback.decisionOf(userId),
        })
        if (asked === null) continue

        const { candidate } = asked
        const key = feedbackAskKey(userId)
        if (await notices.has(candidate.eventId, 'feedbackAsk', key)) {
          // Written about already (another pass, another process): only the account's own note is missing.
          await feedback.markMailed(userId, now)
          continue
        }
        const user = await users.findById(userId)
        if (user === null || user.disabledAt !== null) continue
        const client = await clients.findById(candidate.clientId)
        const invite = await invites.findByEvent(candidate.eventId as EventId)
        const zone = invite?.content.timeZone
        const locale = client?.locale ?? DEFAULT_CLIENT_LOCALE

        const result = await deliverNotice(deps, {
          eventId: candidate.eventId,
          kind: 'feedbackAsk',
          key,
          family: 'event',
          owners: [
            {
              userId,
              email: user.email.value,
              mail: await preferences.forUser(userId),
              rsvpDigest: false,
              rsvpDigestAt: null,
            },
          ],
          fresh: isFresh('feedbackAsk', asked.finishedAt, now),
          quiet: inQuietHours(now, usableTimeZone(zone, DEFAULT_NOTICE_TIME_ZONE)),
          now,
          build: (to) =>
            feedbackAskMail({
              to,
              locale,
              eventName: candidate.eventName,
              photos: candidate.guestPhotoCount,
              link: feedbackFormLink(deps.publicUrl),
            }),
        })
        sent += result.sent
        unsent += result.unsent
        if (result.outcome === 'budget') skippedBudget += 1
        if (
          result.outcome === 'served' ||
          result.outcome === 'nobody' ||
          result.outcome === 'stale'
        ) {
          await feedback.markMailed(userId, now)
          noticed += 1
        }
      } catch (error) {
        failed.push(userId)
        logger.error('a feedback ask could not be examined', {
          error: error instanceof Error ? error.name : 'unknown',
        })
      }
    }

    return { noticed, sent, unsent, skippedBudget, failed }
  }
}
