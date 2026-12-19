import type { PhotoActor } from '../../../domain/photos/photo'
import { DomainError } from '../../../domain/shared/errors'
import type { EventId, PhotoId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import type { Clock } from '../../ports/clock'
import type { EventBus } from '../../ports/eventBus'
import type { EventRepository } from '../../ports/eventRepository'
import type { MediaStore } from '../../ports/mediaStore'
import type { ClipJobRepository } from '../../ports/clipJobRepository'
import type { PhotoRepository } from '../../ports/photoRepository'
import { requireWritable } from '../shared/eventRole'
import type { InvalidateReel } from '../highlights/invalidateReel'
import type { InvalidateBook } from '../book/invalidateAlbumBook'
import type { InvalidateExport } from '../exports/invalidateAlbumExport'
import { isInBook } from '../../../domain/book/isInBook'
import { isInAlbum } from '../../../domain/photos/photoStatus'
import { makeRemovePhotoRecord } from './removePhotoRecord'
import type { ClearFeatured } from '../wallRemote/releaseWallRemote'

/**
 * Remove a photo, for a host at any time or for the guest who regrets it.
 *
 * The permission decision is `Photo.canBeDeletedBy` and is not restated here: hosts
 * always may, a guest may take back their own photo inside the grace window and only
 * while it has not reached the wall. The use case supplies the two things the entity
 * cannot know — the current time and the event's configured window — and owns the two
 * things the entity has no business owning: the event-scoped read, and the order of the
 * two deletions.
 */

export interface DeletePhotoInput {
  readonly eventId: EventId
  readonly photoId: PhotoId
  readonly actor: PhotoActor
}

export interface DeletePhotoDeps {
  readonly events: EventRepository
  readonly photos: PhotoRepository
  /**
   * The transcode queue, because deleting a clip has to retire the job that made it.
   * A photograph's delete never touches it, and a use case is the right place for that:
   * neither repository can see the other.
   */
  readonly clips: ClipJobRepository
  readonly media: MediaStore
  readonly bus: EventBus
  readonly clock: Clock
  /**
   * Retires the highlight reel that holds a photograph about to go (spec 08). Called first: the
   * montage stops being served before the photograph stops existing.
   */
  readonly invalidateReel?: InvalidateReel
  /**
   * Retires the photo book that holds a photograph about to go (spec 04), awaited and before anything goes: a book
   * must never still hold what was removed.
   */
  readonly invalidateBook?: InvalidateBook
  /**
   * Retires the verified archive the box may hold (spec 22), awaited and before the bytes go: an
   * archive must never still hold what was removed.
   */
  readonly invalidateExport?: InvalidateExport
  /**
   * Ends the featuring of the wall remote control when it is deleted (spec 40), awaited
   * before the photograph moves. Absent in a composition with no remote control.
   */
  readonly clearFeatured?: ClearFeatured
}

export type DeletePhoto = (input: DeletePhotoInput) => Promise<Result<void, DomainError>>

export const makeDeletePhoto = ({
  events,
  photos,
  clips,
  media,
  bus,
  clock,
  invalidateReel,
  invalidateBook,
  invalidateExport,
  clearFeatured,
}: DeletePhotoDeps): DeletePhoto => {
  const removePhotoRecord = makeRemovePhotoRecord({ photos, media, clock })

  return async ({ eventId, photoId, actor }) => {
    const event = await events.findById(eventId)
    if (event === null) return err(DomainError.notFound('event.notFound'))

    const writable = requireWritable(event)
    if (!writable.ok) return writable


    // Scoped read: passing `eventId` is what makes a photo of another event a 404
    // rather than a deletion.
    const photo = await photos.findById(eventId, photoId)
    if (photo === null) return err(DomainError.notFound('photo.notFound'))

    // A held event keeps everything it has, a guest's own photograph included (launch review S5).
    // Asked **after** the lookup, so an unknown id is still a 404, and answered with a generic
    // failure instead of a code that exists only under a hold: the host is not told why.
    if (event.isPurgeHeld()) return err(DomainError.unexpected('photo.deleteFailed'))

    // One verdict, which the guest's `canDelete` flag is read from as well (`deletionVerdict`): the
    // host's switch over the whole feature (a wedding where the album is the point, and a guest
    // changing their mind at midnight is the host's decision to make), then the photo's own rule.
    const verdict = photo.deletionVerdict(actor, clock.now(), event.settings)
    if (verdict === 'selfDeleteDisabled') {
      return err(DomainError.forbidden('event.guestSelfDeleteDisabled'))
    }
    if (verdict === 'forbidden') return err(DomainError.forbidden('photo.deleteForbidden'))

    // Bytes first, then the row; `removePhotoRecord` carries the argument and the guards.
    await invalidateReel?.(eventId, [photoId])
    if (isInBook(photo.status)) await invalidateBook?.(eventId, 'photoRemoved', { photoIds: [photoId] })
    // The archive holds published and hidden photographs alike (`isInAlbum`).
    if (isInAlbum(photo.status)) await invalidateExport?.(eventId, 'photoRemoved')
    // The wall stops featuring it before it is gone (spec 40).
    await clearFeatured?.(eventId, [photoId])
    await removePhotoRecord(eventId, photo)

    // **And the clip job that produced it, if there was one.** A `done` job blocks the
    // dedupe, so a guest who deleted their own clip by mistake and sent it again was
    // answered `duplicate: true`, `status: done`, and the id of a row that no longer
    // existed — their video never came back, and nothing in the product could bring it.
    // A no-op for a photograph, so this path does not have to know which it is holding.
    await clips.deleteForPhoto(eventId, photoId)

    bus.publish({ type: 'photo.deleted', eventId, photoId })
    return ok(undefined)
  }
}
