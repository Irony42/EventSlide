import type { BookPhoto } from './bookInput'
import type { BookPlan } from './bookPlan'
import type { GuestId, PhotoId } from '../shared/ids'

/**
 * Spec 53, P7: the photograph set under a message that has its page to itself: the most loved one of the **same guest**, among
 * the published photographs (`photos`) the book places and the host did not take out. None for a guest the book does not know,
 * or when the names are hidden (the photograph would tell who wrote). Equal hearts: the earliest.
 */
export const messagePhotoOf = (
  guestId: GuestId | null,
  book: {
    readonly plan: Pick<BookPlan, 'pages' | 'hearts'>
    readonly photos: readonly BookPhoto[]
    readonly removed: ReadonlySet<PhotoId>
    readonly showAuthors: boolean
  },
): BookPhoto | null => {
  if (guestId === null || !book.showAuthors) return null
  const placed = new Set(book.plan.pages.flatMap((page) => page.slots.map((slot) => slot.photoId)))
  const hearts = (photo: BookPhoto): number => book.plan.hearts[photo.id] ?? 0
  const theirs = book.photos.filter(
    (photo) => photo.guestId === guestId && placed.has(photo.id) && !book.removed.has(photo.id),
  )
  theirs.sort(
    (a, b) =>
      hearts(b) - hearts(a) ||
      a.createdAt.getTime() - b.createdAt.getTime() ||
      a.id.localeCompare(b.id),
  )
  return theirs[0] ?? null
}
