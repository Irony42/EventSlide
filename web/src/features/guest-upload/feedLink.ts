import type { GuestPhotoDto } from '../../lib/api/dto'

/**
 * Whether the page offers "Voir les photos de la soirée".
 *
 * An evening that takes photos always does: the feed is where the guest sees them arrive. Once the
 * host has closed it, the link is a promise of something to look at, and the page can only keep it
 * for a guest who has a photograph on the feed themselves (published, so not awaiting a decision, not refused and not held back by the reveal gate): for the others it leads to a page that says nothing is there yet, and the
 * closing card already says where the album will come from.
 */
export const offersFeedLink = (
  acceptingUploads: boolean,
  photos: readonly Pick<GuestPhotoDto, 'status' | 'awaitsReveal'>[],
): boolean =>
  acceptingUploads ||
  photos.some((photo) => photo.status === 'published' && photo.awaitsReveal !== true)
