import type { EventId } from '../../../domain/shared/ids'
import type { Clock } from '../../ports/clock'
import type { EventBus } from '../../ports/eventBus'
import type { GuestRepository } from '../../ports/guestRepository'
import type { MediaStore } from '../../ports/mediaStore'
import type { PhotoRepository } from '../../ports/photoRepository'
import type { PreparationRepository } from '../../ports/preparationRepository'
import { makeRemovePhotoRecord } from '../photos/removePhotoRecord'

/**
 * Erases the rehearsal of an event, whatever made it end (spec 38, ADR 0022, section 4.4): the host
 * confirms or abandons, the session expires, the doors open or the evening ends, a new session
 * begins, or the sweep finds what a crash left.
 *
 * It leaves **zero** row in `photos`, `guests` and (by cascade) `reactions`, and zero file: the
 * photograph's media goes first (a row is the only record of a file's address, so removing it first
 * would strand the bytes), then the row, then the rehearsal's guest, then the session. The dated fact
 * that the wall served the photograph is kept: the checklist's line stays ticked.
 *
 * **`guardPosterOnly`** because the age check that spares a file written in the last minute is
 * for a clip's shared poster; the rehearsal's original is nobody else's and must go at once, even
 * when the host confirms seconds after sending it.
 *
 * Idempotent: erasing what is not there is success. A change is announced once, as
 * `preparation.testChanged`, so the wall and the queue read again.
 */
export interface EraseTestSessionDeps {
  readonly photos: PhotoRepository
  readonly guests: GuestRepository
  readonly media: MediaStore
  readonly preparation: Pick<PreparationRepository, 'findTestSession' | 'clearTestSession'>
  readonly bus: EventBus
  readonly clock: Clock
}

export interface ErasedTestSession {
  readonly photos: number
  readonly guests: number
}

export type EraseTestSession = (eventId: EventId) => Promise<ErasedTestSession>

export const makeEraseTestSession = ({
  photos,
  guests,
  media,
  preparation,
  bus,
  clock,
}: EraseTestSessionDeps): EraseTestSession => {
  const removePhotoRecord = makeRemovePhotoRecord({ photos, media, clock })

  return async (eventId) => {
    let erasedPhotos = 0
    // Every photograph of the rehearsal, whoever sent it and whatever became of it (the operator may
    // have taken it down): there is one per session, but a crash can leave several, and the next
    // session must start from nothing.
    for (const photo of await photos.listTestPhotos(eventId)) {
      await removePhotoRecord(eventId, photo, { guardPosterOnly: true })
      erasedPhotos += 1
    }

    let erasedGuests = 0
    for (let guest = await guests.findTest(eventId); guest !== null;) {
      await guests.delete(eventId, guest.id)
      erasedGuests += 1
      guest = await guests.findTest(eventId)
    }

    const session = await preparation.findTestSession(eventId)
    await preparation.clearTestSession(eventId)

    if (erasedPhotos > 0 || erasedGuests > 0 || session !== null) {
      bus.publish({ type: 'preparation.testChanged', eventId })
    }
    return { photos: erasedPhotos, guests: erasedGuests }
  }
}
