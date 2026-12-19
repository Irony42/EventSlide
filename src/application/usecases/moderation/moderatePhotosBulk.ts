import {
  targetStatusFor,
  type ModerationDecision,
} from '../../../domain/moderation/moderationDecision'
import { partitionForBulk, type QueueItem } from '../../../domain/moderation/moderationQueue'
import type { Photo, PhotoActor, PhotoReview } from '../../../domain/photos/photo'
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
 * One decision over a shift-clicked screenful.
 *
 * A batch must never fail as a whole. The host selects forty rows and presses reject;
 * two of them being unreachable from their current status is no reason to lose the
 * other thirty-eight, so `partitionForBulk` splits the selection and only the
 * applicable half is written. The skipped ids come back so the console can say how
 * many were left alone instead of dropping them silently.
 */

export interface ModeratePhotosBulkInput {
  readonly eventId: EventId
  readonly photoIds: readonly PhotoId[]
  readonly decision: ModerationDecision
  readonly actor: PhotoActor
}

export interface ModeratePhotosBulkDeps {
  readonly events: EventRepository
  readonly photos: PhotoRepository
  readonly memberships: MembershipRepository
  readonly bus: EventBus
  readonly clock: Clock
  /** Retires the highlight reel when photographs leave the wall, once for the batch (spec 08). */
  readonly invalidateReel?: InvalidateReel
  /**
   * Retires the photo book that holds photographs that leave the wall, once for the batch (spec 04), awaited and before anything goes: a book
   * must never still hold what was removed.
   */
  readonly invalidateBook?: InvalidateBook
  /**
   * Retires the verified archive the box may hold (spec 22) when photographs leave the album, once for the batch, awaited and before anything
   * goes: an archive must never still hold what was removed.
   */
  readonly invalidateExport?: InvalidateExport
  /**
   * Ends the featuring of the wall remote control when photographs leave `published` (spec 40), awaited
   * before the photograph moves. Absent in a composition with no remote control.
   */
  readonly clearFeatured?: ClearFeatured
}

export interface BulkModerationOutcome {
  /**
   * What the decision could legally do. A photo already in the target status counts as
   * applied — re-publishing something already on the wall is exactly what the host
   * asked for — even though nothing changed and nothing is therefore announced.
   */
  readonly applied: readonly PhotoId[]
  readonly skipped: readonly PhotoId[]
}

export type ModeratePhotosBulk = (
  input: ModeratePhotosBulkInput,
) => Promise<Result<BulkModerationOutcome, DomainError>>

/**
 * The four columns the bulk rules need. Projecting here rather than passing the
 * aggregate keeps `partitionForBulk` testable with literals.
 */
const toQueueItem = (photo: Photo): QueueItem => ({
  id: photo.id,
  status: photo.status,
  createdAt: photo.createdAt,
})

export const makeModeratePhotosBulk =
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
  }: ModeratePhotosBulkDeps): ModeratePhotosBulk =>
  async ({ eventId, photoIds, decision, actor }) => {
    const event = await events.findById(eventId)
    if (event === null) return err(DomainError.notFound('event.notFound'))

    if (actor.kind === 'guest') {
      return err(DomainError.forbidden('auth.forbidden', { required: 'moderator' }))
    }

    const allowed = await requireEventRole(memberships, eventId, actor.userId, 'moderate')
    if (!allowed.ok) return allowed

    const writable = requireWritable(event)
    if (!writable.ok) return writable

    if (!event.allowsModeration()) {
      return err(DomainError.conflict('event.notModeratable', { status: event.status }))
    }

    // The rehearsal's photograph is decided like any other (spec 38): this reader asks for it.
    const found = await Promise.all(
      photoIds.map((photoId) => photos.findById(eventId, photoId, { includeTest: true })),
    )
    // An id from another event misses the scoped read and is reported in neither list.
    // Calling it "skipped" would confirm to the caller that a photo they may not see
    // exists, which is the enumeration oracle the scoping exists to close.
    const items = found.flatMap((photo) => (photo === null ? [] : [toQueueItem(photo)]))

    const partition = partitionForBulk(items, decision)
    const status = targetStatusFor(decision)
    const review: PhotoReview = { kind: 'host', userId: actor.userId, at: clock.now() }

    // One statement, one transaction. 1.0 fired an update per row through `Promise.all`
    // and a failure part-way left the selection half decided.
    if (!isHighlightable(status)) await invalidateReel?.(eventId, partition.applicable)

    // Only a photograph that was in the book can spoil it: moving a pending one is not a removal.
    const leavingBook = found.flatMap((photo) =>
      photo !== null && partition.applicable.includes(photo.id) && isInBook(photo.status)
        ? [photo.id]
        : [],
    )
    if (leavingBook.length > 0 && !isInBook(status)) {
      await invalidateBook?.(eventId, 'photoRemoved', { photoIds: leavingBook })
    }

    // The archive keeps published and hidden photographs: only leaving the album spoils it.
    const leavingAlbum = found.some(
      (photo) =>
        photo !== null && partition.applicable.includes(photo.id) && isInAlbum(photo.status),
    )
    if (leavingAlbum && !isInAlbum(status)) await invalidateExport?.(eventId, 'photoRemoved')

    // Once for the batch: if the featured photograph is one of them and leaves `published`, it stops (spec 40).
    if (status !== 'published') await clearFeatured?.(eventId, partition.applicable)

    const changed = await photos.updateStatuses(eventId, partition.applicable, status, review)

    // Exactly what moved. A frame for a photo that was already in the target status
    // would make every projector in the room re-read its playlist for nothing.
    const rehearsalIds = new Set(
      found.flatMap((photo) => (photo !== null && photo.isTest ? [photo.id] : [])),
    )
    for (const photoId of changed) {
      // The rehearsal's photograph is its own fact (spec 38), not a `photo.moderated`.
      bus.publish(
        rehearsalIds.has(photoId)
          ? { type: 'preparation.testChanged', eventId }
          : { type: 'photo.moderated', eventId, photoId, status },
      )
    }

    return ok({ applied: partition.applicable, skipped: partition.skipped })
  }
