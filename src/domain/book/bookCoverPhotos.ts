import type { PhotoId } from '../shared/ids'
import { backCoverLayoutOf, frontCoverLayoutOf, ROLL_FRAMES } from './bookCoverDesign'
import type { BookPlan } from './bookPlan'
import type { BookStyleDef } from './bookStyles'

/**
 * Spec 53, P11: the photographs the covers show beside the cover photograph. Both come from the plan, so a photograph the host
 * took out of the book has left the covers too.
 */
export interface CoverPhotos {
  /** The frames of the roll of film, in order of arrival; empty on a cover that is not the roll. */
  readonly roll: readonly PhotoId[]
  /** The photograph of the back cover, `null` when the back shows none. */
  readonly back: PhotoId | null
}

/** A photograph's place in order of arrival (`bookNumbers().selectionNumbers`). */
export type ArrivalRank = Readonly<Record<string, number>>

/** The photographs of the book once each, grouped by the chapter (or the mission) they appear in. */
const byChapter = (plan: BookPlan): PhotoId[][] => {
  const groups = new Map<string, PhotoId[]>()
  const seen = new Set<PhotoId>()
  let chapter = 0
  for (const page of plan.pages) {
    chapter = page.chapter ?? chapter
    // The page of favourites only repeats photographs.
    if (page.template === 'favourites') continue
    const key = page.missionId ?? `chapter:${chapter}`
    for (const { photoId } of page.slots) {
      if (seen.has(photoId)) continue
      seen.add(photoId)
      const group = groups.get(key)
      if (group === undefined) groups.set(key, [photoId])
      else group.push(photoId)
    }
  }
  return [...groups.values()]
}

/**
 * Twelve photographs for the roll: the cover photograph first, then the most loved of each chapter in turn, so that the sheet
 * tells the whole day and not one crowded hour. Answered in order of arrival. A tie goes to the earlier photograph.
 */
export const pickRollPhotos = (
  plan: BookPlan,
  coverId: PhotoId | null,
  rank: ArrivalRank,
): PhotoId[] => {
  const hearts = (id: PhotoId): number => plan.hearts[id] ?? 0
  const arrival = (id: PhotoId): number => rank[id] ?? Number.MAX_SAFE_INTEGER
  const best = (a: PhotoId, b: PhotoId): number => hearts(b) - hearts(a) || arrival(a) - arrival(b)
  const groups = byChapter(plan).map((group) => group.filter((id) => id !== coverId).sort(best))
  const chosen: PhotoId[] = coverId === null ? [] : [coverId]
  while (chosen.length < ROLL_FRAMES) {
    // One from each chapter a turn; when the frames run out, the most loved candidates of the turn get them.
    const turn = groups.flatMap((group) => group.splice(0, 1)).sort(best)
    if (turn.length === 0) break
    chosen.push(...turn.slice(0, ROLL_FRAMES - chosen.length))
  }
  return chosen.sort((a, b) => arrival(a) - arrival(b))
}

/**
 * The last photograph of the evening that is neither the cover's nor the closing page's, so that no picture shows twice a few
 * leaves apart; `null` when the book has no other.
 */
export const pickBackPhoto = (
  plan: BookPlan,
  coverId: PhotoId | null,
  rank: ArrivalRank,
  closingId: PhotoId | null,
): PhotoId | null => {
  let last: PhotoId | null = null
  for (const id of byChapter(plan).flat()) {
    if (
      id !== coverId &&
      id !== closingId &&
      (last === null || (rank[id] ?? 0) > (rank[last] ?? 0))
    )
      last = id
  }
  return last
}

export const coverPhotosOf = (
  plan: BookPlan,
  style: Pick<BookStyleDef, 'id' | 'cover'>,
  coverId: PhotoId | null,
  rank: ArrivalRank,
  closingId: PhotoId | null,
): CoverPhotos => ({
  roll: frontCoverLayoutOf(style)?.kind === 'planche' ? pickRollPhotos(plan, coverId, rank) : [],
  back: backCoverLayoutOf(style) === null ? null : pickBackPhoto(plan, coverId, rank, closingId),
})
