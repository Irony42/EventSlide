import { can } from '../../../domain/events/eventRole'
import { preparationView, type PreparationView } from '../../../domain/preparation/preparationItems'
import type { DomainError } from '../../../domain/shared/errors'
import type { EventId, UserId } from '../../../domain/shared/ids'
import { ok, type Result } from '../../../domain/shared/result'
import type { Clock } from '../../ports/clock'
import type { EventRepository } from '../../ports/eventRepository'
import type { GuestHouseholdRepository } from '../../ports/guestHouseholdRepository'
import type { GuestInviteRepository } from '../../ports/guestInviteRepository'
import type { GuestRsvpRepository } from '../../ports/guestRsvpRepository'
import type { PhotoRepository } from '../../ports/photoRepository'
import type { PreparationRepository } from '../../ports/preparationRepository'
import type { MembershipRepository } from '../../ports/userRepository'
import { readTestState, type TestBlock } from './getTestState'
import { openPreparation } from './preparationAccess'

/**
 * The checklist of an event, as the server sees it at its own clock (spec 38).
 *
 * Every line is derived from a fact: a date the repository kept, or something read from the event
 * (its look, its moderation mode, its members). Nothing is asked of the client, and the web
 * duplicates no rule, `collapsed` included.
 */
export interface GetPreparationInput {
  readonly eventId: EventId
  readonly actorId: UserId
}

export interface GetPreparationDeps {
  readonly events: EventRepository
  readonly memberships: MembershipRepository
  readonly preparation: PreparationRepository
  /** For the rehearsal's own photograph: its status, and nothing else of it. */
  readonly photos: Pick<PhotoRepository, 'findById'>
  /** The invitation of the event, and the two counts that say whether a guest list exists (spec 41). */
  readonly guestInvites: Pick<GuestInviteRepository, 'findByEvent'>
  readonly households: Pick<GuestHouseholdRepository, 'count'>
  readonly rsvps: Pick<GuestRsvpRepository, 'count'>
  readonly clock: Clock
}

/** The checklist and where the rehearsal stands (spec 38). */
export type PreparationOverview = PreparationView & { readonly test: TestBlock }

export type GetPreparation = (
  input: GetPreparationInput,
) => Promise<Result<PreparationOverview, DomainError>>

export const makeGetPreparation =
  ({
    events,
    memberships,
    preparation,
    photos,
    guestInvites,
    households,
    rsvps,
    clock,
  }: GetPreparationDeps): GetPreparation =>
  async ({ eventId, actorId }) => {
    const opened = await openPreparation({ events, memberships }, eventId, actorId, 'read')
    if (!opened.ok) return opened
    const event = opened.value

    const [record, members, invite, householdCount, replyCount] = await Promise.all([
      preparation.find(eventId),
      memberships.listForEvent(eventId),
      guestInvites.findByEvent(eventId),
      households.count(eventId),
      rsvps.count(eventId),
    ])

    const test = await readTestState({ preparation, photos, clock }, eventId)

    return ok({
      ...preparationView({
        status: event.status,
        startsAt: event.startsAt,
        scheduledOpenAt: event.scheduledOpenAt,
        invitationStartsAt: invite?.content.startsAt ?? null,
        createdAt: event.createdAt,
        now: clock.now(),
        moderation: event.settings.moderation,
        theme: event.settings.theme,
        hasLogo: event.settings.logo !== null,
        appearanceAckAt: record.appearanceAckAt,
        moderationAckAt: record.moderationAckAt,
        printOpenedAt: record.printOpenedAt,
        wallSeenAt: record.wallSeenAt,
        testWallServedAt: record.testWallServedAt,
        // Somebody else who can moderate: a moderator, or a co-host (the owner reading is not 'someone else').
        hasOtherModerator: members.some(
          (member) => can(member.role, 'moderate') && member.userId !== actorId,
        ),
        dismissedAt: record.dismissedAt,
        invitationEnabled: invite?.enabled ?? false,
        invitationsDeclinedAt: record.invitationsDeclinedAt,
        hasGuestList: householdCount > 0 || replyCount > 0,
      }),
      test,
    })
  }
