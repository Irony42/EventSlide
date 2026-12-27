import type { AutoFocal } from '../../../domain/photos/autoFocal'
import type { Photo } from '../../../domain/photos/photo'
import { autoFocalsOf } from './autoFocalsOf'
import type { BookFacts, MessageFact, PhotoFact } from '../../../domain/book/bookDraft'
import type { BookInput, BookMessage, BookPhoto } from '../../../domain/book/bookInput'
import { MAX_ENTRIES_PER_EVENT } from '../../../domain/guestbook/guestbookLimits'
import { Caption } from '../../../domain/photos/caption'
import { totalReactions } from '../../../domain/reactions/reactionTally'
import type { EventId, GuestId, GuestbookEntryId, PhotoId } from '../../../domain/shared/ids'
import { missionFactsOf } from '../../../domain/book/bookDraft'
import { dropsEmoji, dropsLetters, pdfSafeText } from '../../../domain/book/pdfSafeText'
import type { MissionRepository } from '../../ports/missionRepository'
import { readBookMissions } from './readBookMissions'
import { readBookProgramme, type BookProgrammeSource } from './readBookProgramme'
import type { GuestRepository } from '../../ports/guestRepository'
import type { GuestbookRepository } from '../../ports/guestbookRepository'
import type { PhotoPage, PhotoRepository } from '../../ports/photoRepository'
import type { ReactionRepository } from '../../ports/reactionRepository'

const PAGE_SIZE = 200

export interface ReadBookFactsDeps {
  readonly photos: Pick<PhotoRepository, 'list'>
  readonly reactions: Pick<ReactionRepository, 'countsForEvent'>
  /** For the names alone: which of them the book cannot print in full. */
  readonly guests: Pick<GuestRepository, 'findNamesByIds'>
  readonly guestbook: Pick<GuestbookRepository, 'listWrittenForBook' | 'listByStatuses'>
  /** Spec 49: the missions the photographs answer. Absent (a test): none has a chapter. */
  readonly missions?: Pick<MissionRepository, 'findByIds'> | undefined
  /** The invitation's programme, for the words of it the book cannot print. */
  readonly invites: BookProgrammeSource
}

/** What is published now, as a draft is read against it (spec 47, section 5): ids and numbers, plus the guests' captions to measure. */
export interface PublishedBookFacts {
  readonly facts: BookFacts
  /** The same album as `composeBook` takes it (ids and numbers, counts of the evening): for a draft made or recomposed now. */
  readonly input: BookInput
  /** Spec 53, P2: the stored point of interest of the photographs that have one. */
  readonly autoFocals: ReadonlyMap<PhotoId, AutoFocal>
  /** The caption text of each photograph that has one, drawable (never stored, only measured). */
  readonly captions: ReadonlyMap<PhotoId, string>
  /** The words of each message the plan can place, as written: shown to the host in the preview, never stored. */
  readonly messageTexts: ReadonlyMap<
    GuestbookEntryId,
    { readonly text: string; readonly guestId: GuestId }
  >
}

export type ReadBookFacts = (
  eventId: EventId,
  until: Date,
  maxMessages: number,
) => Promise<PublishedBookFacts>

/** Published photographs (clips left out) and written guest-book messages up to `until`, with their hearts. */
export const makeReadBookFacts =
  ({ photos, reactions, guests, guestbook, missions, invites }: ReadBookFactsDeps): ReadBookFacts =>
  async (eventId, until, maxMessages) => {
    const hearts = await reactions.countsForEvent(eventId)
    const photoFacts = new Map<PhotoId, PhotoFact>()
    const captions = new Map<PhotoId, string>()
    const rows: BookPhoto[] = []
    const published: Photo[] = []
    let videos = 0
    let heartsTotal = 0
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
        if (photo.kind === 'clip') {
          videos += 1
          continue
        }
        published.push(photo)
        const counts = hearts.get(photo.id)
        const photoHearts = counts === undefined ? 0 : totalReactions(counts)
        heartsTotal += photoHearts
        rows.push({
          id: photo.id,
          createdAt: photo.createdAt,
          width: photo.dimensions.width,
          height: photo.dimensions.height,
          guestId: photo.author.kind === 'guest' ? photo.author.guestId : null,
          reactions: photoHearts,
          highlighted: photo.highlightedAt !== null,
          missionId: photo.missionId,
          challengeId: photo.challengeId ?? null,
          hasCaption: photo.caption !== null,
          autoFocal: photo.autoFocal,
        })
        photoFacts.set(photo.id, {
          width: photo.dimensions.width,
          height: photo.dimensions.height,
          guestId: photo.author.kind === 'guest' ? photo.author.guestId : null,
          createdAt: photo.createdAt,
          hearts: photoHearts,
          highlighted: photo.highlightedAt !== null,
          hasCaption: photo.caption !== null,
          autoFocal: photo.autoFocal,
          ...(photo.caption !== null && dropsEmoji(photo.caption.toString())
            ? { captionLosesEmoji: true }
            : {}),
          ...(photo.caption !== null && dropsLetters(photo.caption.toString())
            ? { captionLosesLetters: true }
            : {}),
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
      written.slice(0, maxMessages).map((entry) => [
        entry.id,
        {
          length: entry.text.value.length,
          guestId: entry.guestId,
          createdAt: entry.createdAt,
          ...(dropsEmoji(entry.text.value) ? { losesEmoji: true } : {}),
          ...(dropsLetters(entry.text.value) ? { losesLetters: true } : {}),
        },
      ]),
    )
    const kept = written.slice(0, maxMessages)
    const voices =
      maxMessages > 0
        ? (await guestbook.listByStatuses(eventId, ['published'], MAX_ENTRIES_PER_EVENT)).filter(
            (entry) => entry.voice !== null,
          ).length
        : 0
    const bookMessages: BookMessage[] = kept.map((entry) => ({
      id: entry.id,
      guestId: entry.guestId,
      createdAt: entry.createdAt,
      length: entry.text.value.length,
    }))
    const guestIds = [...rows, ...kept].flatMap((row) =>
      row.guestId === null ? [] : [row.guestId],
    )
    const names = await guests.findNamesByIds(eventId, [...new Set(guestIds)])
    const guestsLosingLetters = new Set(
      [...names].flatMap(([id, name]) => (dropsLetters(name) ? [id] : [])),
    )
    const bookMissions = await readBookMissions(missions, eventId, rows)
    const input: BookInput = {
      missions: bookMissions,
      photos: rows,
      messages: bookMessages,
      counts: {
        photos: rows.length,
        photographers: new Set(rows.flatMap((row) => (row.guestId === null ? [] : [row.guestId])))
          .size,
        hearts: heartsTotal,
        messages: written.length,
        voices,
        videos,
      },
    }
    const programme = await readBookProgramme(invites, eventId)
    const messageTexts = new Map(
      kept.map((entry) => [entry.id, { text: entry.text.value, guestId: entry.guestId }] as const),
    )
    return {
      facts: {
        photos: photoFacts,
        messages,
        missions: missionFactsOf(input),
        guestsLosingLetters,
        momentsLosingLetters: programme.losingLetters,
      },
      captions,
      input,
      messageTexts,
      autoFocals: autoFocalsOf(published),
    }
  }
