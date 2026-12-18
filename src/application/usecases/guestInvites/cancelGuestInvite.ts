import { DomainError } from '../../../domain/shared/errors'
import type { EventId, UserId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import type { AuditRecorder } from '../../ports/auditLog'
import type { Clock } from '../../ports/clock'
import type { EventRepository } from '../../ports/eventRepository'
import type { GuestInviteRepository } from '../../ports/guestInviteRepository'
import type { MembershipRepository } from '../../ports/userRepository'
import type { GuestCancelMails, NoMailReason } from '../guestMail/cancelGuestMails'
import { openGuestInvite, recordGuestInviteAct } from './guestInviteAccess'

/**
 * "Annuler la fête" and "Rétablir" (spec 45, section 5): the host's two acts (owner or co-host, `manageEvent`) on the invitation's state.
 *
 * - **Cancel** sets `cancelled_at` **and closes the replies** (one statement), then queues G8 to the guests who gave an
 *   address. The page stays online and says the party is cancelled.
 * - **Restore** clears `cancelled_at` (the replies stay closed: the host reopens them if they want) and queues G8b to the
 *   guests who got G8; the G8 that never left is settled instead.
 *
 * Cancelling a **closed** event (the party is over) is `409 guestInvite.eventClosed`; restoring one is allowed.
 *
 * Each is audited once, **before** the change, without content or address (`event.guestInviteCancelled`,
 * `event.guestInviteRestored`). Cancelling what is cancelled, or restoring what is not, is `ok` with no write, no audit
 * line and no mail. No invitation yet is `404 guestInvite.notFound`. Both answer how many mails were queued.
 */

export interface GuestInviteCancellationDeps {
  readonly events: EventRepository
  readonly memberships: MembershipRepository
  readonly invites: GuestInviteRepository
  readonly audit: AuditRecorder
  readonly clock: Clock
  readonly mails: Pick<GuestCancelMails, 'announce' | 'lift' | 'willMail'>
}

export interface GuestInviteCancellationInput {
  readonly eventId: EventId
  readonly actorId: UserId
}

/** How many guests were written to (queued): the host's answer says "N guests will be told". */
export interface GuestInviteCancellation {
  readonly mailed: number
}

export type CancelGuestInvite = (
  input: GuestInviteCancellationInput,
) => Promise<Result<GuestInviteCancellation, DomainError>>

export type RestoreGuestInvite = CancelGuestInvite

export const makeCancelGuestInvite =
  ({
    events,
    memberships,
    invites,
    audit,
    clock,
    mails,
  }: GuestInviteCancellationDeps): CancelGuestInvite =>
  async ({ eventId, actorId }) => {
    const opened = await openGuestInvite({ events, memberships }, eventId, actorId, 'write')
    if (!opened.ok) return opened
    const event = opened.value
    const invite = await invites.findByEvent(eventId)
    if (invite === null) return err(DomainError.notFound('guestInvite.notFound'))
    if (invite.cancelledAt !== null) return ok({ mailed: 0 })
    // The party is over: there is nothing left to cancel, and a mail saying so would only confuse the guests.
    if (event.status === 'closed') return err(DomainError.conflict('guestInvite.eventClosed'))

    const now = clock.now()
    const recorded = await recordGuestInviteAct(
      audit,
      event,
      actorId,
      'event.guestInviteCancelled',
      now,
    )
    if (!recorded.ok) return recorded
    // Two hosts pressing at once: the second finds it cancelled and writes to nobody.
    if (!(await invites.cancel(eventId, now))) return ok({ mailed: 0 })
    return ok({ mailed: await mails.announce({ event, invite, at: now }) })
  }

export const makeRestoreGuestInvite =
  ({
    events,
    memberships,
    invites,
    audit,
    clock,
    mails,
  }: GuestInviteCancellationDeps): RestoreGuestInvite =>
  async ({ eventId, actorId }) => {
    const opened = await openGuestInvite({ events, memberships }, eventId, actorId, 'write')
    if (!opened.ok) return opened
    const event = opened.value
    const invite = await invites.findByEvent(eventId)
    if (invite === null) return err(DomainError.notFound('guestInvite.notFound'))
    if (invite.cancelledAt === null) return ok({ mailed: 0 })

    const now = clock.now()
    const recorded = await recordGuestInviteAct(
      audit,
      event,
      actorId,
      'event.guestInviteRestored',
      now,
    )
    if (!recorded.ok) return recorded
    const cancelledAt = await invites.restore(eventId)
    if (cancelledAt === null) return ok({ mailed: 0 })
    return ok({ mailed: await mails.lift({ event, invite, cancelledAt, at: now }) })
  }

/** What the confirmation dialog says before the host acts: whether the party is cancelled, and how many guests the act writes to. */
export interface GuestInviteCancellationPreview {
  readonly cancelled: boolean
  /** Whether the party can still be cancelled: a closed event (the party is over) cannot. */
  readonly cancellable: boolean
  readonly willMail: number
  /** Why nobody will be written to, when `willMail` is 0. */
  readonly reason: NoMailReason | null
}

export type PreviewGuestInviteCancellation = (
  input: GuestInviteCancellationInput,
) => Promise<Result<GuestInviteCancellationPreview, DomainError>>

export const makePreviewGuestInviteCancellation =
  ({
    events,
    memberships,
    invites,
    mails,
    clock,
  }: Omit<GuestInviteCancellationDeps, 'audit'>): PreviewGuestInviteCancellation =>
  async ({ eventId, actorId }) => {
    const opened = await openGuestInvite({ events, memberships }, eventId, actorId, 'read')
    if (!opened.ok) return opened
    const invite = await invites.findByEvent(eventId)
    if (invite === null) return err(DomainError.notFound('guestInvite.notFound'))
    const forecast = await mails.willMail(opened.value, invite, clock.now())
    return ok({
      cancelled: invite.cancelledAt !== null,
      cancellable: opened.value.status !== 'closed',
      willMail: forecast.count,
      reason: forecast.reason,
    })
  }
