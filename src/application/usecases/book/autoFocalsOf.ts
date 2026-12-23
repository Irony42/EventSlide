import type { AutoFocal } from '../../../domain/photos/autoFocal'
import type { Photo } from '../../../domain/photos/photo'
import type { PhotoId } from '../../../domain/shared/ids'

/** The points of interest of the photographs that have one (spec 53, P2). */
export const autoFocalsOf = (photos: Iterable<Photo>): ReadonlyMap<PhotoId, AutoFocal> => {
  const points = new Map<PhotoId, AutoFocal>()
  for (const photo of photos) if (photo.autoFocal !== null) points.set(photo.id, photo.autoFocal)
  return points
}
