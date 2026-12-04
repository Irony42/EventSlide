import { DomainError } from '../../../domain/shared/errors'
import type { AnnouncementId, EventId, UserId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import type { AnnouncementRepository } from '../../ports/announcementRepository'
import type { Clock } from '../../ports/clock'
import type { EventBus } from '../../ports/eventBus'
import type { EventRepository } from '../../ports/eventRepository'
import type { MembershipRepository } from '../../ports/userRepository'
import { hostAnnouncementAt, openAnnouncements, type HostAnnouncement } from './announcementAccess'

/**
 * "Couper l'annonce" (spec 40): a card launched by mistake, or a bar that has said what it had to
 * say, ends **now** on every projector instead of running to the end of its duration.
 *
 * The cut is a stored instant (`endedAt`), never a deletion and never a shortened duration: the
 * announcement stays in the list as `over`, and "Lancer maintenant" runs it again for its original
 * duration. The phase is derived from the server's clock, so every wall ends it on the same second.
 * Refused outside `counting` and `showing` (`409 announcement.notShowing`): there is nothing to cut.
 *
 * Any moderator, like every announcement use case (`openAnnouncements`).
 */

export interface EndAnnouncementInput {
  readonly eventId: EventId
  readonly actorId: UserId
  readonly announcementId: AnnouncementId
}

export interface EndAnnouncementDeps {
  readonly events: EventRepository
  readonly announcements: AnnouncementRepository
  readonly memberships: MembershipRepository
  readonly bus: EventBus
  readonly clock: Clock
}

export type EndAnnouncement = (
  input: EndAnnouncementInput,
) => Promise<Result<HostAnnouncement, DomainError>>

export const makeEndAnnouncement =
  ({ events, announcements, memberships, bus, clock }: EndAnnouncementDeps): EndAnnouncement =>
  async ({ eventId, actorId, announcementId }) => {
    const opened = await openAnnouncements({ events, memberships }, eventId, actorId, 'write')
    if (!opened.ok) return opened

    const current = await announcements.findById(eventId, announcementId)
    if (current === null) return err(DomainError.notFound('announcement.notFound'))

    const now = clock.now()
    const ended = current.end(now)
    if (!ended.ok) return ended

    const outcome = await announcements.trySave(ended.value)
    // Deleted between the read and the write: the same answer as if it had never been there.
    if (outcome === 'notFound') return err(DomainError.notFound('announcement.notFound'))

    bus.publish({ type: 'announcement.changed', eventId })
    return ok(hostAnnouncementAt(ended.value, now))
  }
