import { AuditEntry } from '../../../domain/audit/auditEntry'
import { DomainError } from '../../../domain/shared/errors'
import type { EventId, UserId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import type { AuditRecorder } from '../../ports/auditLog'
import type { Clock } from '../../ports/clock'
import type { EventRepository } from '../../ports/eventRepository'
import type { ShareLinkRepository } from '../../ports/shareLinkRepository'
import type { MembershipRepository } from '../../ports/userRepository'
import { requireEventRole, requireWritable } from '../shared/eventRole'

/**
 * The host takes the link back. **Immediately**: every request a gallery makes — the page,
 * each thumbnail, each download, and each entry of an archive already streaming — re-reads
 * the link, so there is no signed URL still valid "until it expires" after this returns.
 *
 * Audited (`event.shareLinkRevoked`) because a co-host may take back a link an owner made.
 *
 * Idempotent. Revoking when there is no current link succeeds, so a host pressing the
 * button twice, or in two tabs, is not shown an error about a link that is already gone.
 */

export interface RevokeShareLinkInput {
  readonly eventId: EventId
  readonly actorId: UserId
}

export interface RevokeShareLinkDeps {
  readonly events: EventRepository
  readonly shareLinks: ShareLinkRepository
  readonly memberships: MembershipRepository
  readonly audit: AuditRecorder
  readonly clock: Clock
}

export type RevokeShareLink = (input: RevokeShareLinkInput) => Promise<Result<void, DomainError>>

export const makeRevokeShareLink =
  ({ events, shareLinks, memberships, audit, clock }: RevokeShareLinkDeps): RevokeShareLink =>
  async ({ eventId, actorId }) => {
    const event = await events.findById(eventId)
    if (event === null) return err(DomainError.notFound('event.notFound'))

    const allowed = await requireEventRole(memberships, eventId, actorId, 'manageEvent')
    if (!allowed.ok) return allowed

    const writable = requireWritable(event)
    if (!writable.ok) return writable

    // Nothing to take back writes nothing, not even an audit line.
    if ((await shareLinks.findCurrent(eventId)) === null) return ok(undefined)

    const now = clock.now()
    const entry = AuditEntry.create({
      at: now,
      actor: { kind: 'member', userId: actorId },
      action: 'event.shareLinkRevoked',
      subject: { type: 'event', id: event.id },
      clientId: event.clientId,
      details: {},
    })
    if (!entry.ok) return entry
    // Write-ahead, like every audited host act: no revocation without the line saying who did it.
    await audit.record(entry.value)

    await shareLinks.revokeCurrent(eventId, now)
    return ok(undefined)
  }
