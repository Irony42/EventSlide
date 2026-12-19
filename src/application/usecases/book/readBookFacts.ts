import type { BookFacts, MessageFact, PhotoFact } from '../../../domain/book/bookDraft'
import { MAX_ENTRIES_PER_EVENT } from '../../../domain/guestbook/guestbookLimits'
import { Caption } from '../../../domain/photos/caption'
import { totalReactions } from '../../../domain/reactions/reactionTally'
import type { EventId, GuestbookEntryId, PhotoId } from '../../../domain/shared/ids'
import { pdfSafeText } from '../../../domain/book/pdfSafeText'
import type { GuestbookRepository } from '../../ports/guestbookRepository'
import type { PhotoPage, PhotoRepository } from '../../ports/photoRepository'
import type { ReactionRepository } from '../../ports/reactionRepository'

const PAGE_SIZE = 200

export interface ReadBookFactsDeps {
  readonly photos: Pick<PhotoRepository, 'list'>
  readonly reactions: Pick<ReactionRepository, 'countsForEvent'>
  readonly guestbook: Pick<GuestbookRepository, 'listWrittenForBook'>
}

/** What is published now, as a draft is read against it (spec 47, section 5): ids and numbers, plus the guests' captions to measure. */
export interface PublishedBookFacts {
  readonly facts: BookFacts
  /** The caption text of each photograph that has one, drawable (never stored, only measured). */
  readonly captions: ReadonlyMap<PhotoId, string>
}

export type ReadBookFacts = (
  eventId: EventId,
  until: Date,
  maxMessages: number,
) => Promise<PublishedBookFacts>

/** Published photographs (clips left out) and written guest-book messages up to `until`, with their hearts. */
export const makeReadBookFacts =
  ({ photos, reactions, guestbook }: ReadBookFactsDeps): ReadBookFacts =>
  async (eventId, until, maxMessages) => {
    const hearts = await reactions.countsForEvent(eventId)
    const photoFacts = new Map<PhotoId, PhotoFact>()
    const captions = new Map<PhotoId, string>()
    let cursor: string | null = null
    do {
      const page: PhotoPage = await photos.list(eventId, {
        statuses: ['published'],
        order: 'asc',
        until,
        limit: PAGE_SIZE,
        ...(cursor === null ? {} : { cursor }),
      })
      for (const photo of page.items) {
        if (photo.kind === 'clip') continue
        const counts = hearts.get(photo.id)
        photoFacts.set(photo.id, {
          width: photo.dimensions.width,
          height: photo.dimensions.height,
          guestId: photo.author.kind === 'guest' ? photo.author.guestId : null,
          createdAt: photo.createdAt,
          hearts: counts === undefined ? 0 : totalReactions(counts),
          highlighted: photo.highlightedAt !== null,
          hasCaption: photo.caption !== null,
        })
        if (photo.caption !== null) {
          // May be empty once made drawable: the measure leaves an empty text out.
          captions.set(photo.id, pdfSafeText(photo.caption.toString(), Caption.maxLength))
        }
      }
      cursor = page.nextCursor
    } while (cursor !== null)

    const written = await guestbook.listWrittenForBook(eventId, until, MAX_ENTRIES_PER_EVENT)
    const messages = new Map<GuestbookEntryId, MessageFact>(
      written
        .slice(0, maxMessages)
        .map((entry) => [
          entry.id,
          { length: entry.text.value.length, guestId: entry.guestId, createdAt: entry.createdAt },
        ]),
    )
    return { facts: { photos: photoFacts, messages }, captions }
  }
