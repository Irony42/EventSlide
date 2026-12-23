import type { EventId } from '../../../domain/shared/ids'
import type { InterestPointFinder } from '../../ports/interestPointFinder'
import type { MediaStore } from '../../ports/mediaStore'
import type { AwaitingAutoFocal, PhotoRepository } from '../../ports/photoRepository'

/**
 * Finds the point of interest of the photographs that have none (spec 53, P2): the ones that arrived before it existed,
 * and any whose upload could not compute it. **One photograph at a time**, outside every request, and it stands aside
 * while guests' photographs are being processed: nothing here is worth making a guest wait.
 *
 * A photograph that cannot be read is left as it is and passed over, never blocking the ones behind it; it is cropped
 * around its centre meanwhile, and the next pass tries again.
 */
export interface BackfillAutoFocalsDeps {
  readonly photos: Pick<
    PhotoRepository,
    'listEventsAwaitingAutoFocal' | 'listAwaitingAutoFocal' | 'setAutoFocal'
  >
  readonly media: Pick<MediaStore, 'read'>
  readonly finder: InterestPointFinder
  /** Whether the box is busy with guests' photographs: the pass stops and the next one resumes. */
  readonly isBusy: () => boolean
}

export interface BackfillAutoFocalsReport {
  readonly found: number
  readonly unreadable: number
  /** The pass stopped early because the box was busy. */
  readonly interrupted: boolean
}

export type BackfillAutoFocals = () => Promise<BackfillAutoFocalsReport>

export const makeBackfillAutoFocals = ({
  photos,
  media,
  finder,
  isBusy,
}: BackfillAutoFocalsDeps): BackfillAutoFocals => {
  /** One photograph. Scoped by its event, like everything it reads and writes. */
  const findOne = async (eventId: EventId, photo: AwaitingAutoFocal): Promise<boolean> => {
    try {
      const bytes = await media.read(eventId, photo.contentHash, 'thumb')
      const point = bytes === null ? null : await finder.find(bytes)
      if (point === null) return false
      await photos.setAutoFocal(eventId, photo.id, point)
      return true
    } catch {
      return false
    }
  }

  return async () => {
    let found = 0
    let unreadable = 0
    for (const eventId of await photos.listEventsAwaitingAutoFocal()) {
      for (const photo of await photos.listAwaitingAutoFocal(eventId)) {
        if (isBusy()) return { found, unreadable, interrupted: true }
        if (await findOne(eventId, photo)) found += 1
        else unreadable += 1
      }
    }
    return { found, unreadable, interrupted: false }
  }
}
