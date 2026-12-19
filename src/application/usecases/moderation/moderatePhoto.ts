import {
  targetStatusFor,
  type ModerationDecision,
} from '../../../domain/moderation/moderationDecision'
import type { PhotoActor, Reviewer } from '../../../domain/photos/photo'
import type { PhotoStatus } from '../../../domain/photos/photoStatus'
import { DomainError } from '../../../domain/shared/errors'
import type { EventId, PhotoId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import type { Clock } from '../../ports/clock'
import type { EventBus } from '../../ports/eventBus'
import type { EventRepository } from '../../ports/eventRepository'
import type { PhotoRepository } from '../../ports/photoRepository'
import type { MembershipRepository } from '../../ports/userRepository'
import { isHighlightable } from '../../../domain/highlights/highlightEligibility'
import type { InvalidateReel } from '../highlights/invalidateReel'
import type { InvalidateBook } from '../book/invalidateAlbumBook'
import type { InvalidateExport } from '../exports/invalidateAlbumExport'
import { isInBook } from '../../../domain/book/isInBook'
import { isInAlbum } from '../../../domain/photos/photoStatus'
import { requireEventRole, requireWritable } from '../shared/eventRole'
import type { ClearFeatured } from '../wallRemote/releaseWallRemote'

/**
 * One decision on one photo — the operation the whole product is built around.
 *
 * Three rules are delegated rather than restated, because 1.0 restated all three in
 * every route handler and they drifted: `targetStatusFor` is the only bridge from the
 * host's verb to a stored status, `Photo.transitionTo` is the only judge of whether the
 * move is legal, and `canModerate` is the only definition of who may ask.
 *
 * Nothing is announced unless something changed. A `photo.moderated` frame makes every
 * projector in the room re-read its playlist, so publishing one for a refused
 * transition would make an illegal keystroke look like a successful one on screen.
 */

export interface ModeratePhotoInput {
  readonly eventId: EventId
  readonly photoId: PhotoId
  readonly decision: ModerationDecision
  /**
   * Apply the decision only if the photograph is in this status now (spec 39). An undo names the
   * status it undoes from: a photograph another moderator rejected or hid in the meantime is left as
   * they left it, and the caller is told (`409 moderation.statusChanged`). A photograph the operator took
   * down, or a guest erased, is not found at all, so an undo cannot bring those back either.
   */
  readonly ifStatus?: PhotoStatus
  /** A guest is a legitimate principal on other routes, so it must be refused here. */
  readonly actor: PhotoActor
}

export interface ModeratePhotoDeps {
  readonly events: EventRepository
  readonly photos: PhotoRepository
  readonly memberships: MembershipRepository
  readonly bus: EventBus
  readonly clock: Clock
  /** Retires the highlight reel when a photograph leaves the wall (spec 08). */
  readonly invalidateReel?: InvalidateReel
  /**
   * Retires the photo book that holds a photograph that leaves the wall (spec 04), awaited and before anything goes: a book
   * must never still hold what was removed.
   */
  readonly invalidateBook?: InvalidateBook
  /**
   * Retires the verified archive the box may hold (spec 22) when a photograph leaves the album, awaited and before anything
   * goes: an archive must never still hold what was removed.
   */
  readonly invalidateExport?: InvalidateExport
  /**
   * Ends the featuring of the wall remote control when the photograph leaves `published` (spec 40), awaited
   * before the photograph moves. Absent in a composition with no remote control.
   */
  readonly clearFeatured?: ClearFeatured
}

export interface ModeratedPhoto {
  readonly photoId: PhotoId
  readonly status: PhotoStatus
}

export type ModeratePhoto = (
  input: ModeratePhotoInput,
) => Promise<Result<ModeratedPhoto, DomainError>>

export const makeModeratePhoto =
  ({
    events,
    photos,
    memberships,
    bus,
    clock,
    invalidateReel,
    invalidateBook,
    invalidateExport,
    clearFeatured,
  }: ModeratePhotoDeps): ModeratePhoto =>
  async ({ eventId, photoId, decision, ifStatus, actor }) => {
    const event = await events.findById(eventId)
    if (event === null) return err(DomainError.notFound('event.notFound'))

    // A guest holds a device token for this event, so its existence is not a secret
    // from them: 403 is honest here and reveals nothing. There is deliberately no role
    // that could grant moderation to a phone — what the room sees is the host's alone.
    if (actor.kind === 'guest') {
      return err(DomainError.forbidden('auth.forbidden', { required: 'moderator' }))
    }

    const allowed = await requireEventRole(memberships, eventId, actor.userId, 'moderate')
    if (!allowed.ok) return allowed

    const writable = requireWritable(event)
    if (!writable.ok) return writable

    // An archived event is a record: its media may already have been tiered off, and a
    // decision recorded now would apply to an album nobody can act on.
    if (!event.allowsModeration()) {
      return err(DomainError.conflict('event.notModeratable', { status: event.status }))
    }

    // Scoped read: passing eventId is what makes another event's photo unreachable.
    // The rehearsal's photograph is decided like any other (spec 38, the gesture of the evening):
    // this reader asks for it.
    const photo = await photos.findById(eventId, photoId, { includeTest: true })
    if (photo === null) return err(DomainError.notFound('photo.notFound'))

    if (ifStatus !== undefined && photo.status !== ifStatus) {
      return err(
        DomainError.conflict('moderation.statusChanged', {
          expected: ifStatus,
          actual: photo.status,
        }),
      )
    }

    const reviewer: Reviewer = { kind: 'host', userId: actor.userId }
    const moved = photo.transitionTo(targetStatusFor(decision), reviewer, clock.now())
    if (!moved.ok) return moved

    // A photograph that leaves the wall leaves every montage that holds it, before it is saved.
    if (!isHighlightable(moved.value.status)) await invalidateReel?.(eventId, [photoId])
    // Only a photograph that was in the book can spoil it: moving a pending one is not a removal.
    if (isInBook(photo.status) && !isInBook(moved.value.status)) {
      await invalidateBook?.(eventId, 'photoRemoved', { photoIds: [photoId] })
    }
    // The archive keeps published and hidden photographs: only leaving the album spoils it.
    if (isInAlbum(photo.status) && !isInAlbum(moved.value.status)) {
      await invalidateExport?.(eventId, 'photoRemoved')
    }
    // A photograph that is no longer `published` stops being featured (spec 40); republished, it does not come back.
    if (moved.value.status !== 'published') await clearFeatured?.(eventId, [photoId])
    await photos.save(moved.value)
    // The rehearsal's photograph is its own fact (spec 38): no subscriber that exists handles it by
    // omission.
    bus.publish(
      photo.isTest
        ? { type: 'preparation.testChanged', eventId }
        : { type: 'photo.moderated', eventId, photoId, status: moved.value.status },
    )

    return ok({ photoId, status: moved.value.status })
  }
