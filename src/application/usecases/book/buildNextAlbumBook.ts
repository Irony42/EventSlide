import { closingPhotoOf } from '../../../domain/book/bookClosing'
import { readBookProgramme, type BookProgrammeSource } from './readBookProgramme'
import { autoRetouchOf } from '../../../domain/book/bookOptionsV2'
import { leadAspect, leadSources } from '../../../domain/book/bookGazetteLead'
import { creditedPairs, openingCredit } from '../../../domain/book/bookOpening'
import { keepPunctuationWithWord } from '../../../domain/book/bookPunctuation'
import { isHeroTemplate } from '../../../domain/book/bookHeroPage'
import { lostItsCopy, type AlbumBook, type BookResult } from '../../../domain/book/albumBook'
import type { AutoFocal } from '../../../domain/photos/autoFocal'
import type { BookFailureCode, BookPrintSkipped } from '../../../domain/book/albumBookStatus'
import { checkBookBytes, checkBookSize } from '../../../domain/book/bookCaps'
import { guestbookObjectOf } from '../../../domain/book/bookGuestbook'
import { pickCoverPhoto } from '../../../domain/book/bookCover'
import { coverPhotosOf } from '../../../domain/book/bookCoverPhotos'
import { messagePhotoOf } from '../../../domain/book/bookMessagePhoto'
import {
  BOOK_PRINT_DPI,
  BOOK_SCREEN_DPI,
  estimatePlanBytes,
} from '../../../domain/book/bookEstimate'
import { bookExpiresAt } from '../../../domain/book/bookExpiry'
import type { BookInput, BookMessage, BookPhoto } from '../../../domain/book/bookInput'
import { factsOf } from '../../../domain/book/bookDraft'
import { hostTextsOf } from '../../../domain/book/bookHostTexts'
import { recomputePlanSummary, repairDraft } from '../../../domain/book/bookEditPlan'
import {
  bookNumbers,
  composeBook,
  type BookPlan,
  type PlanPage,
} from '../../../domain/book/bookPlan'
import { planForPrint } from '../../../domain/book/bookPrint'
import { printPresetOf } from '../../../domain/book/bookPrintPresets'
import { resolveStyleDef } from '../../../domain/book/bookStyleResolve'
import { resolveBookColours } from '../../../domain/book/bookStyles'
import { resolveEndpapers } from '../../../domain/book/bookEndpapers'
import { pageCountOf } from '../../../domain/book/bookTemplates'
import { BOOK_TEXTS, videosNoteFor } from '../../../domain/book/bookTexts'
import { bookZoneOf, formatClock, formatLongDate, localParts } from '../../../domain/book/bookTime'
import { pdfSafeText } from '../../../domain/book/pdfSafeText'
import { purgeDeadline } from '../../../domain/clients/purgeDeadline'
import type { Event } from '../../../domain/events/event'
import { MAX_ENTRIES_PER_EVENT } from '../../../domain/guestbook/guestbookLimits'
import { DisplayName } from '../../../domain/guests/displayName'
import { Caption } from '../../../domain/photos/caption'
import type { ContentHash } from '../../../domain/photos/contentHash'
import { EVENT_LOGO } from '../../../domain/photos/mediaVariant'
import type { Photo } from '../../../domain/photos/photo'
import { totalReactions } from '../../../domain/reactions/reactionTally'
import { DomainError } from '../../../domain/shared/errors'
import type { EventId, GuestId, MissionId, PhotoId } from '../../../domain/shared/ids'
import type { JobFinishedHook } from '../notices/notifyJobDone'
import type { AlbumBookRepository } from '../../ports/albumBookRepository'
import type { BookChunk, BookFileSetResult, BookFileStore } from '../../ports/bookFileStore'
import type { BookRenderer, ClosingPhoto, PageTexts } from '../../ports/bookRenderer'
import type { ClientRepository } from '../../ports/clientRepository'
import type { ClipJobRepository } from '../../ports/clipJobRepository'
import type { Clock } from '../../ports/clock'
import type { EventBus } from '../../ports/eventBus'
import type { EventRepository } from '../../ports/eventRepository'
import type { GuestRepository } from '../../ports/guestRepository'
import type { GuestbookRepository } from '../../ports/guestbookRepository'
import type { Logger } from '../../ports/logger'
import type { MediaStore } from '../../ports/mediaStore'
import { readBookMissions } from './readBookMissions'
import type { MissionRepository } from '../../ports/missionRepository'
import type { PhotoPage, PhotoRepository } from '../../ports/photoRepository'
import type { ReactionRepository } from '../../ports/reactionRepository'
import { clientContextOf } from '../clients/clientContextOf'

/**
 * One pass of the photo book queue: claims the oldest asked-for book and makes it.
 *
 * It follows `transcodeNextClip`: a use case, so that every decision (does the book wait behind
 * a transcode, is the event still readable, is the book small enough, did a photo leave while
 * it rendered) is tested at 100 %, and `src/main/albumBookWorker.ts` owns only a timer.
 *
 * **What it re-checks, because the request may be old.** A book is queued, not made, when the
 * host asks. By the time it is claimed the client may have been suspended, the event taken down
 * by the operator or the function switched off for the client: the book then ends `failed` with
 * `unavailable` instead of blocking the queue (concurrency 1) or producing a file nobody may
 * read. The same question is asked again **before the closing page**, after the long part.
 *
 * **A photograph that left during the render must not be in the book.** The file is written to
 * a temporary name and renamed, and only then is `invalidated_at` read again: a fact stamped
 * after the render started makes the book `stale` and the file is deleted, never `done`.
 *
 * Captions and first names are read again here and never stored; only published photographs
 * created up to the book's `snapshotAt` go in, oldest first.
 */

/** Rows per read of the album. Each is one statement run to completion (see `albumEntries`). */
const PAGE_SIZE = 200
const DISPLAY = 'display' as const
const THUMB = 'thumb' as const
const ORIGINAL = 'original' as const

export interface BuildAlbumBookPolicy {
  readonly maxPhotos: number
  readonly maxBytes: number
  /** What the printer version (interior and cover together) may weigh before it is abandoned. */
  readonly maxPrintBytes: number
  /** Most guest-book messages in one book: the first ones in order. */
  readonly maxMessages: number
  readonly ttlDays: number
  /** Bytes of finished books the box keeps at once. */
  readonly maxTotalBytes: number
  /** How long a book waits behind video transcodes before it starts anyway. */
  readonly maxWaitMs: number
  /** The notice a lowered retention ceiling gives (for the purge date the book must not outlive). */
  readonly capNoticeDays: number
}

export interface BuildNextAlbumBookDeps {
  readonly events: EventRepository
  readonly clients: ClientRepository
  readonly guests: GuestRepository
  readonly photos: PhotoRepository
  /** Only the hearts, read once at the first pass and frozen in the plan. */
  readonly reactions: Pick<ReactionRepository, 'countsForEvent'>
  /** The messages a book may print, and one message by id (its words are read again at render time). */
  readonly guestbook: Pick<
    GuestbookRepository,
    'listWrittenForBook' | 'listByStatuses' | 'findById'
  >
  /** The prompts of the missions the photographs answer. */
  readonly missions: Pick<MissionRepository, 'findByIds'>
  /** The invitation's programme (spec 47, PR 6): read only. */
  readonly invites: BookProgrammeSource
  readonly media: MediaStore
  readonly books: AlbumBookRepository
  readonly bookFiles: BookFileStore
  readonly renderer: BookRenderer
  /** Only `countActive`: the book and the transcoder share one core. */
  readonly clips: Pick<ClipJobRepository, 'countActive'>
  readonly bus: EventBus
  readonly clock: Clock
  readonly logger: Logger
  readonly policy: BuildAlbumBookPolicy
  /** Whether the disk has room (the box's free-space guard); `false` fails the book `unavailable`. */
  readonly diskHasRoom: () => Promise<boolean>
  /**
   * Told **after the final transition** that a build ended done or failed (spec 32, A2): the owners may be mailed. Never awaited,
   * never throws. Optional: absent in a composition that sends none.
   */
  readonly onFinished?: JobFinishedHook
}

export type BuildNextAlbumBookOutcome =
  | { readonly kind: 'idle' }
  /** A transcode is running and the oldest request has not waited long enough yet. */
  | { readonly kind: 'waiting' }
  | {
      readonly kind: 'built'
      readonly eventId: EventId
      readonly photoCount: number
      readonly pageCount: number
      readonly byteSize: number
    }
  /** A fact voided the book while it rendered: the file is gone, the host must ask again. */
  | { readonly kind: 'stale'; readonly eventId: EventId }
  | { readonly kind: 'failed'; readonly eventId: EventId; readonly code: BookFailureCode }
  /** The row was deleted or replaced while it rendered: the file is gone, nothing else happened. */
  | { readonly kind: 'superseded'; readonly eventId: EventId }
  /** Shutdown interrupted the render: the row stays `running`, boot recovery re-queues it. */
  | { readonly kind: 'aborted'; readonly eventId: EventId }

export type BuildNextAlbumBook = (signal?: AbortSignal) => Promise<BuildNextAlbumBookOutcome>

const failureCodeOf = (error: unknown): BookFailureCode => {
  if (DomainError.is(error)) {
    if (error.code === 'book.empty') return 'empty'
    if (error.code === 'book.tooLarge') return 'tooLarge'
    if (error.code === 'book.unavailable') return 'unavailable'
  }
  return 'unexpected'
}

const bookUnavailable = (): DomainError => DomainError.unexpected('book.unavailable')

/** The next free page id number of a draft's plan (`p<n>`): the repair may mint pages, never reusing one. */
const nextPageSeq = (plan: BookPlan): number =>
  plan.pages.reduce((next, page) => {
    const match = /^p(\d{1,9})$/.exec(page.id ?? '')
    return match === null ? next : Math.max(next, Number(match[1]) + 1)
  }, 1)

/** What the render pass needs of a photograph beyond its place in the plan: kept per selected row. */
interface PhotoMeta {
  /** The `display` rendition: what `stat` proves and what a screen book draws. */
  readonly hash: ContentHash
  readonly thumbHash: ContentHash
  /** The `original` rendition: what the printer version draws (spec 48, A1). */
  readonly originalHash: ContentHash
  readonly guestId: GuestId | null
  readonly missionId: MissionId | null
  readonly autoFocal: AutoFocal | null
}

/** A result that carries nothing: finishing a voided book with it is how the domain makes it `stale`. */
const emptyResult: BookResult = {
  photoCount: 0,
  skippedCount: 0,
  pageCount: 0,
  byteSize: 0,
  selectedCount: 0,
  printByteSize: null,
  printSkipped: null,
  expiresAt: new Date(0),
}

export const makeBuildNextAlbumBook = ({
  events,
  clients,
  guests,
  photos,
  reactions,
  guestbook,
  missions,
  invites,
  media,
  books,
  bookFiles,
  renderer,
  clips,
  bus,
  clock,
  logger,
  policy,
  diskHasRoom,
  onFinished,
}: BuildNextAlbumBookDeps): BuildNextAlbumBook => {
  /** The event and its purge date, or `null` when nobody may be given a book of it now. */
  const readable = async (
    eventId: EventId,
  ): Promise<{ readonly event: Event; readonly purgeDate: Date | null } | null> => {
    const event = await events.findById(eventId)
    if (event === null || !event.isReachable()) return null
    const context = await clientContextOf(clients, event)
    if (context !== null && !context.ceilings.booksAllowed) return null
    const client = event.clientId === null ? null : await clients.findById(event.clientId)
    return { event, purgeDate: purgeDeadline(event, client, policy.capNoticeDays) }
  }

  /** The album, oldest first, frozen at the snapshot: pages, each a statement run to completion. */
  const albumOf = async function* (book: AlbumBook): AsyncIterable<readonly Photo[]> {
    let cursor: string | null = null
    do {
      const page: PhotoPage = await photos.list(book.eventId, {
        statuses: ['published'],
        order: 'asc',
        until: book.snapshotAt,
        limit: PAGE_SIZE,
        ...(cursor === null ? {} : { cursor }),
      })
      yield page.items
      cursor = page.nextCursor
    } while (cursor !== null)
  }

  /** A fact that voided the book at or after the instant its render started. */
  const isVoided = async (eventId: EventId): Promise<boolean> => {
    const current = await books.find(eventId)
    return (
      current !== null &&
      current.status === 'running' &&
      current.invalidatedAt !== null &&
      current.startedAt !== null &&
      current.invalidatedAt.getTime() >= current.startedAt.getTime()
    )
  }

  const announce = (eventId: EventId): void => bus.publish({ type: 'book.changed', eventId })

  const giveUp = async (
    book: AlbumBook,
    code: BookFailureCode,
  ): Promise<BuildNextAlbumBookOutcome> => {
    // Atomic in the repository: a row the host deleted or replaced during the render has no
    // failure to record, and nothing is written.
    const finishedAt = clock.now()
    const finished = await books.finish(book.eventId, { kind: 'failed', code }, finishedAt)
    logger.warn('photo book failed', { eventId: book.eventId, code })
    announce(book.eventId)
    if (finished !== 'superseded') {
      onFinished?.({
        job: 'book',
        eventId: book.eventId,
        requestedAt: book.requestedAt,
        requestedBy: null,
        outcome: 'failed',
        finishedAt,
      })
    }
    return { kind: 'failed', eventId: book.eventId, code }
  }

  /** Everything after the claim. */
  const buildClaimed = async (
    claimed: AlbumBook,
    signal: AbortSignal | undefined,
  ): Promise<BuildNextAlbumBookOutcome> => {
    const { eventId } = claimed
    const startedAt = clock.now()
    announce(eventId)

    // A book validated from a draft whose copy a fact voided before this pass cannot be rendered, and is never
    // recomposed in silence: finishing it is how the domain makes it `stale`, with the reason that voided it.
    if (lostItsCopy(claimed)) {
      const settled = await books.finish(
        eventId,
        { kind: 'finished', result: emptyResult },
        clock.now(),
      )
      announce(eventId)
      return settled === 'superseded' ? { kind: 'superseded', eventId } : { kind: 'stale', eventId }
    }

    const context = await readable(eventId)
    if (context === null) return giveUp(claimed, 'unavailable')
    if (!(await diskHasRoom())) return giveUp(claimed, 'unavailable')

    // ------------------------------------------------------------ the first pass --
    // Rows, `stat` and one read of the hearts, no photograph byte: what is in, who took it, how loved
    // it is. The hearts are read **once** here and frozen in the plan (spec 26): everything later
    // (the score, the favourites, the badge, the evening in numbers) depends on them, never on the
    // values the next read would give.
    // The evening may have had its date set, or moved, since the book was asked for.
    const options = {
      ...claimed.options,
      timeZone: bookZoneOf(context.event.timeZone, claimed.options.timeZone),
    }
    const heartsByPhoto = await reactions.countsForEvent(eventId)
    const rows: BookPhoto[] = []
    const rowMeta = new Map<PhotoId, PhotoMeta>()
    let videos = 0
    let skipped = 0
    let hearts = 0
    for await (const page of albumOf(claimed)) {
      for (const photo of page) {
        if (photo.kind === 'clip') {
          videos += 1
          continue
        }
        const stored = await media.stat(eventId, photo.hashFor(DISPLAY), DISPLAY)
        // A row whose file is gone is left out of the plan, and counted.
        if (stored === null) {
          skipped += 1
          continue
        }
        const counts = heartsByPhoto.get(photo.id)
        const photoHearts = counts === undefined ? 0 : totalReactions(counts)
        hearts += photoHearts
        const guestId = photo.author.kind === 'guest' ? photo.author.guestId : null
        rows.push({
          id: photo.id,
          createdAt: photo.createdAt,
          width: photo.dimensions.width,
          height: photo.dimensions.height,
          guestId,
          reactions: photoHearts,
          highlighted: photo.highlightedAt !== null,
          missionId: photo.missionId,
          challengeId: photo.challengeId ?? null,
          hasCaption: photo.caption !== null,
          autoFocal: photo.autoFocal,
        })
        rowMeta.set(photo.id, {
          hash: photo.hashFor(DISPLAY),
          thumbHash: photo.hashFor(THUMB),
          originalHash: photo.hashFor(ORIGINAL),
          guestId,
          missionId: photo.missionId,
          autoFocal: photo.autoFocal,
        })
      }
    }

    const written = options.includeGuestbook
      ? await guestbook.listWrittenForBook(eventId, claimed.snapshotAt, MAX_ENTRIES_PER_EVENT)
      : []
    const messages: BookMessage[] = written.slice(0, policy.maxMessages).map((entry) => ({
      id: entry.id,
      guestId: entry.guestId,
      createdAt: entry.createdAt,
      length: entry.text.value.length,
    }))
    const voices = options.includeGuestbook
      ? (await guestbook.listByStatuses(eventId, ['published'], MAX_ENTRIES_PER_EVENT)).filter(
          (entry) => entry.voice !== null,
        ).length
      : 0

    const input: BookInput = {
      missions: await readBookMissions(missions, eventId, rows),
      programme: (await readBookProgramme(invites, eventId)).slots,
      photos: rows,
      messages,
      counts: {
        photos: rows.length,
        photographers: new Set(rows.flatMap((row) => (row.guestId === null ? [] : [row.guestId])))
          .size,
        hearts,
        // The count of the snapshot, uncapped: the plan says how many are left in the export.
        messages: written.length,
        voices,
        videos,
      },
    }
    // A book validated from a draft is not composed: its validated plan is read against what this pass found
    // (a photograph unpublished, missing its file or beyond the ceiling is out; fail closed), then summed again.
    // Everything after is the same render as an automatic book's.
    const repaired =
      claimed.validatedPlan !== null && claimed.validatedEdits !== null
        ? repairDraft(
            {
              options,
              plan: claimed.validatedPlan,
              edits: claimed.validatedEdits,
              acks: [],
              notices: [],
              revision: claimed.fromDraftRevision ?? 0,
              pageSeq: nextPageSeq(claimed.validatedPlan),
              composedAt: null,
            },
            factsOf(input),
          )
        : null
    const plan =
      repaired !== null
        ? {
            // The numbers of the evening are this pass's, not the draft's: a removed photograph is not in them.
            ...recomputePlanSummary(
              repaired.plan,
              factsOf(input),
              options.includeGuestbook,
              repaired.edits.removedPhotos,
            ),
            counts: input.counts,
          }
        : composeBook(input, options)
    // What the host wrote (spec 47): the repaired draft's edits, never the guests' words rewritten.
    const hostEdits = repaired?.edits ?? null

    const size = checkBookSize(plan.selectedCount, policy.maxPhotos)
    if (!size.ok) return giveUp(claimed, failureCodeOf(size.error))
    const estimate = estimatePlanBytes(plan.pages, BOOK_SCREEN_DPI)
    const weight = checkBookBytes(estimate, policy.maxBytes)
    if (!weight.ok) return giveUp(claimed, failureCodeOf(weight.error))
    if ((await books.doneBytes()) + estimate > policy.maxTotalBytes) {
      return giveUp(claimed, 'unavailable')
    }

    // The printer version is decided now, from the plan: too many pages, or too heavy, and the
    // screen book is made alone (neither is a failure of the book).
    let printPages: readonly PlanPage[] | null = null
    let printSkipped: BookPrintSkipped | null = null
    if (options.printVersion) {
      const printer = planForPrint(
        plan.pages,
        options.style,
        new Map(rows.map((r) => [r.id, r])),
        printPresetOf(options),
      )
      if (printer.kind === 'tooManyPages') {
        printSkipped = 'tooManyPages'
      } else if (estimatePlanBytes(printer.pages, BOOK_PRINT_DPI) > policy.maxPrintBytes) {
        printSkipped = 'tooLarge'
      } else {
        printPages = printer.pages
      }
    }

    // The plan is written as the render starts, and only on a book no fact has voided yet.
    if (!(await books.recordPlan(eventId, plan))) {
      announce(eventId)
      const current = await books.find(eventId)
      if (current === null || current.status !== 'running') return { kind: 'superseded', eventId }
      // Voided before the render began: finishing it is how the domain turns it `stale`.
      await books.finish(eventId, { kind: 'finished', result: emptyResult }, clock.now())
      return { kind: 'stale', eventId }
    }

    // ----------------------------------------------------------- the render pass --
    const texts = BOOK_TEXTS[options.language]
    const promptOfMission = new Map<MissionId, string>()
    const missionIds = [
      ...new Set(rows.flatMap((row) => (row.missionId === null ? [] : [row.missionId]))),
    ]
    if (missionIds.length > 0) {
      for (const mission of await missions.findByIds(eventId, missionIds)) {
        const prompt = textOrNull(mission.prompt, 80)
        if (prompt !== null) promptOfMission.set(mission.id, prompt)
      }
    }

    const namesOf = async (
      ids: readonly (GuestId | null | undefined)[],
    ): Promise<ReadonlyMap<GuestId, string>> => {
      if (!options.showAuthors) return new Map()
      const wanted = [
        ...new Set(ids.flatMap((id) => (id === null || id === undefined ? [] : [id]))),
      ]
      return guests.findNamesByIds(eventId, wanted)
    }

    const rowAt = new Map(rows.map((row) => [row.id, row]))
    // The host's own caption replaces the guest's and "hidden" removes it (as the preview reads them).
    const captionFor = (id: PhotoId, guest: Caption | string | null): string | null => {
      const text = chosenCaption(id, guest)
      return text === null ? null : keepPunctuationWithWord(text)
    }
    const chosenCaption = (id: PhotoId, guest: Caption | string | null): string | null => {
      const edit = hostEdits?.captions[id]
      if (edit !== undefined) {
        return edit.mode === 'hidden' ? null : textOrNull(edit.text, Caption.maxLength)
      }
      return options.showCaptions ? textOrNull(guest, Caption.maxLength) : null
    }
    const clockOf = (at: Date): string => {
      const parts = localParts(at.getTime(), options.timeZone)
      return formatClock(parts.hour, parts.minute, options.language)
    }
    // A photograph the host took out is not one the book shows.
    const takenOut = new Set<PhotoId>(hostEdits?.removedPhotos ?? [])
    // Spec 53, P18: each large opening with the whole page it faces.
    const credited = creditedPairs(plan.pages, resolveStyleDef(options.style, options))
    const facedPages = new Set(credited.values())
    const pageTexts = async (page: PlanPage): Promise<PageTexts> => {
      if (signal?.aborted === true) throw new DOMException('aborted', 'AbortError')
      const metas = page.slots.map((slot) => rowMeta.get(slot.photoId) as PhotoMeta)
      // Captions and messages are read again, here, by id: what a guest edited or erased since the
      // first pass is what is printed (and a book that holds a removed one is made stale by the
      // invalidation, not by this read).
      const current = await Promise.all(
        page.slots.map((slot) => photos.findById(eventId, slot.photoId)),
      )
      const found = await Promise.all(
        (page.messageIds ?? []).map((id) => guestbook.findById(eventId, id)),
      )
      // Only a message that is still published and still has words goes in the book (a taken-down
      // one is invisible to `findById` already).
      const entries = found.map((entry) =>
        entry !== null && entry.status === 'published' ? entry : null,
      )
      // Spec 53, P14: La Gazette's opening page prints words the book shows elsewhere.
      const planAt = plan.pages.indexOf(page)
      const facedAt = credited.get(planAt)
      const facedId = facedAt === undefined ? null : plan.pages[facedAt]!.slots[0]!.photoId
      const faced = facedId === null ? null : await photos.findById(eventId, facedId)
      // A caption of its own keeps the name on the photograph, where it signs it.
      const credits = faced !== null && captionFor(faced.id, faced.caption) === null
      const opensGazette =
        page.template === 'chapter' &&
        resolveStyleDef(options.style, options).chapterOpener === 'bandeau'
      const sources = opensGazette ? leadSources(plan, options.style, page.chapter!) : []
      const leadFound = await Promise.all(
        sources.map(async (source) => {
          if (source.kind === 'message') {
            const entry = await guestbook.findById(eventId, source.messageId)
            // A message of the plan is a written one.
            const text = entry?.status === 'published' ? entry.text!.value : undefined
            return text === undefined
              ? null
              : { text: pdfSafeText(text, 500), guestId: entry!.guestId }
          }
          const photo = await photos.findById(eventId, source.photoId)
          const text = captionFor(source.photoId, photo?.caption ?? null)
          return text === null
            ? null
            : { text, guestId: rowMeta.get(source.photoId)?.guestId, photoId: source.photoId }
        }),
      )
      const names = await namesOf([
        ...leadFound.map((word) => word?.guestId),
        ...metas.map((meta) => meta.guestId),
        ...(credits ? [rowMeta.get(faced!.id)?.guestId] : []),
        ...entries.map((entry) => entry?.guestId),
        ...(page.template === 'thanks' ? plan.photographers.map((p) => p.guestId) : []),
      ])
      // A guest the book has no name for (none, or removed) simply has no line.
      const nameOf = (guestId: GuestId | null | undefined): string | null =>
        textOrNull(names.get(guestId as GuestId) ?? null, DisplayName.maxLength)
      // Spec 53, P7: the guest's photograph under a message alone on its page.
      const alone = page.template === 'messages' && entries.length === 1 ? entries[0] : null
      const photo = messagePhotoOf(alone?.guestId ?? null, {
        plan,
        photos: rows,
        removed: takenOut,
        showAuthors: options.showAuthors,
      })
      const signer = alone == null ? null : nameOf(alone.guestId)
      const facedName = credits ? nameOf(rowMeta.get(faced!.id)?.guestId) : null
      return {
        openingCredit:
          facedName === null
            ? null
            : openingCredit(options.language, facedName, clockOf(rowAt.get(faced!.id)!.createdAt)),
        creditMoved:
          facedPages.has(planAt) &&
          captionFor(page.slots[0]!.photoId, current[0]?.caption ?? null) === null,
        messagePhoto:
          photo === null || signer === null
            ? null
            : {
                photoId: photo.id,
                width: photo.width,
                height: photo.height,
                caption: texts.messagePhoto(signer, clockOf(photo.createdAt)),
              },
        // The host's own caption replaces the guest's and "hidden" removes it (as the preview reads them).
        captions: current.map((photo, index) =>
          captionFor(page.slots[index]!.photoId, photo?.caption ?? null),
        ),
        // Spec 53, P12: a whole page's box follows the photograph's shape.
        ...(isHeroTemplate(page.template) ? { heroPhoto: rowAt.get(page.slots[0]!.photoId)! } : {}),
        ...(opensGazette
          ? {
              lead: {
                aspect: leadAspect(page, rowAt),
                words: leadFound.flatMap((word) =>
                  word === null
                    ? []
                    : [
                        {
                          text: word.text,
                          author: nameOf(word.guestId),
                          ...('photoId' in word ? { photoId: word.photoId } : {}),
                        },
                      ],
                ),
              },
            }
          : {}),
        ...(page.template === 'missionOpen' ? { headAspect: leadAspect(page, rowAt) } : {}),
        authors: metas.map((meta) => nameOf(meta.guestId)),
        times: page.slots.map((slot) => {
          const parts = localParts(rowAt.get(slot.photoId)!.createdAt.getTime(), options.timeZone)
          return formatClock(parts.hour, parts.minute, options.language)
        }),
        missions: metas.map((meta) =>
          meta.missionId === null ? null : (promptOfMission.get(meta.missionId) ?? null),
        ),
        messages: entries.flatMap((entry) => {
          const value = entry?.text?.value
          return value === undefined
            ? []
            : [{ text: pdfSafeText(value, 500), author: nameOf(entry?.guestId) }]
        }),
        photographers:
          page.template === 'thanks'
            ? plan.photographers.flatMap((p) => {
                const name = nameOf(p.guestId)
                return name === null ? [] : [{ name, photoCount: p.photoCount }]
              })
            : [],
      }
    }

    // A plan that reached the render holds at least one photograph (an empty book fails as `empty`
    // above), and every photograph of the plan comes from `rows`: the cover always has its row.
    const coverId = pickCoverPhoto(plan) as PhotoId
    const coverRow = rowAt.get(coverId) as BookPhoto
    const coverAuthorId = (rowMeta.get(coverId) as PhotoMeta).guestId
    const coverNames = await namesOf([coverAuthorId])
    const coverAuthor = textOrNull(
      coverAuthorId === null ? null : (coverNames.get(coverAuthorId) ?? null),
      DisplayName.maxLength,
    )
    const coverParts = localParts(coverRow.createdAt.getTime(), options.timeZone)
    const coverTime = formatClock(coverParts.hour, coverParts.minute, options.language)
    const { event } = context
    const logo = event.settings.logo
    // The host's own cover texts (a draft's `edits.texts`) are what the PDF prints; an empty title never reaches the
    // renderer: the options' title stands in. An empty subtitle is the date, as for an automatic book.
    const hostTexts = hostEdits?.texts
    const coverTitle =
      hostTexts?.title !== undefined && hostTexts.title.trim() !== ''
        ? hostTexts.title
        : options.title
    const coverSubtitle = hostTexts?.subtitle ?? options.subtitle
    // Spec 49: the endpapers, from the published photographs the book may show.
    const endpapers = resolveEndpapers(
      options.endpapers,
      options.style,
      resolveBookColours(options.style, event.settings.theme.accentHue),
      rows.filter((row) => !takenOut.has(row.id)),
      eventId,
      coverId,
    )
    const numbers = bookNumbers(plan, rows)
    const style = resolveStyleDef(options.style, options)
    // Spec 53, P8: the last photograph of the evening, read from the plan being drawn (nothing of it is stored).
    const lastId = closingPhotoOf(plan, rowAt)
    const coverPhotos = coverPhotosOf(plan, style, coverId, numbers.selectionNumbers, lastId)
    const lastRow = lastId === null ? undefined : rowAt.get(lastId)
    let lastPhoto: ClosingPhoto | null = null
    if (lastRow !== undefined) {
      const lastNames = await namesOf([lastRow.guestId])
      const parts = localParts(lastRow.createdAt.getTime(), options.timeZone)
      lastPhoto = {
        id: lastRow.id,
        width: lastRow.width,
        height: lastRow.height,
        author: textOrNull(
          lastRow.guestId === null ? null : (lastNames.get(lastRow.guestId) ?? null),
          DisplayName.maxLength,
        ),
        time: formatClock(parts.hour, parts.minute, options.language),
      }
    }
    const render = renderer.render({
      endpapers,
      plan,
      numbers,
      printPages,
      ...(options.printPreset === undefined ? {} : { printPreset: options.printPreset }),
      retouch: autoRetouchOf(options),
      style,
      guestbook: guestbookObjectOf(options.style, options.guestbook),
      colours: resolveBookColours(options.style, event.settings.theme.accentHue),
      language: options.language,
      timeZone: options.timeZone,
      hourFooter: options.hourFooter === true,
      texts,
      // Read again here, as the words of a caption are: a moment renamed or deleted since the plan was made is followed.
      programme: (await readBookProgramme(invites, eventId)).labels,
      cover: {
        title: pdfSafeText(coverTitle, 80),
        subtitle:
          coverSubtitle === ''
            ? formatLongDate(
                (event.startsAt ?? rows[0]!.createdAt).getTime(),
                options.timeZone,
                options.language,
              )
            : pdfSafeText(coverSubtitle, 80),
        photoId: coverId,
        roll: coverPhotos.roll,
        backPhotoId: coverPhotos.back,
        photoAuthor: coverAuthor,
        photoTime: coverTime,
      },
      ...(hostEdits === null ? {} : { host: hostTextsOf(hostEdits) }),
      // Spec 53, P10: what the day's timeline is made of.
      moments: Object.fromEntries(
        rows.map((row) => [
          row.id,
          { at: row.createdAt.getTime(), width: row.width, height: row.height },
        ]),
      ),
      // Spec 53, P2: the same points the preview read, so both crop alike.
      autoFocal: Object.fromEntries(
        [...rowMeta].flatMap(([id, meta]) =>
          meta.autoFocal === null ? [] : [[id, meta.autoFocal]],
        ),
      ),
      logo: logo === null ? null : await media.read(eventId, logo, EVENT_LOGO),
      thumb: async (id) => {
        if (signal?.aborted === true) throw new DOMException('aborted', 'AbortError')
        const meta = rowMeta.get(id) as PhotoMeta
        const bytes =
          (await media.read(eventId, meta.thumbHash, THUMB)) ??
          (await media.read(eventId, meta.hash, DISPLAY))
        if (bytes === null) throw bookUnavailable()
        return bytes
      },
      photo: async (id, source) => {
        if (signal?.aborted === true) throw new DOMException('aborted', 'AbortError')
        const meta = rowMeta.get(id) as PhotoMeta
        const bytes =
          source === ORIGINAL
            ? await media.read(eventId, meta.originalHash, ORIGINAL)
            : await media.read(eventId, meta.hash, DISPLAY)
        if (bytes === null) throw bookUnavailable()
        return bytes
      },
      pageTexts,
      printStopped: () => printDropped,
      closing: {
        videosNote: videosNoteFor(videos, options.language),
        lastPhoto,
        voicesNote: voices === 0 ? null : texts.voicesNotIncluded(voices),
        extraMessagesNote:
          plan.extraMessages === 0 ? null : texts.extraMessages(plan.extraMessages),
      },
    })

    /** After the long part, before the end: the event may have been taken down while it was drawn. */
    const guarded = async function* (): AsyncIterable<BookChunk> {
      yield* render
      if ((await readable(eventId)) === null) throw bookUnavailable()
    }

    let set: BookFileSetResult
    let printDropped = false
    try {
      set = await bookFiles.writeSet(eventId, guarded(), {
        maxBytes: { screen: policy.maxBytes, print: policy.maxPrintBytes },
        onPrintDropped: () => {
          printDropped = true
        },
      })
    } catch (error) {
      if (signal?.aborted === true) return { kind: 'aborted', eventId }
      if (!DomainError.is(error)) logger.error('photo book render failed', { eventId })
      // A file that vanished because the photograph was removed is the removal's doing: the book is
      // stale, not failed.
      if (await isVoided(eventId)) {
        await books.finish(eventId, { kind: 'finished', result: emptyResult }, clock.now())
        announce(eventId)
        return { kind: 'stale', eventId }
      }
      return giveUp(claimed, failureCodeOf(error))
    }
    const byteSize = set.screen
    const printBytes =
      set.printInterior === null || set.printCover === null
        ? null
        : set.printInterior + set.printCover
    const rendered = plan.selectedCount

    // --------------------------------------------------------------- the verdict --
    const doneAt = clock.now()
    const result: BookResult = {
      photoCount: rendered,
      skippedCount: skipped,
      // The inside pages, the ones the folios, the reader and the printer count: the cover is apart, on every screen.
      pageCount: pageCountOf(plan.pages),
      byteSize,
      selectedCount: plan.selectedCount,
      printByteSize: printBytes,
      printSkipped: set.printSkipped ?? printSkipped,
      expiresAt: bookExpiresAt(doneAt, policy.ttlDays, context.purgeDate),
    }

    // Decided in the repository, on the row as it is **after** the file exists: a fact stamped
    // while it rendered is in that row, and one replaced by a new request (queued) or deleted by
    // the host has no verdict to receive.
    if (signal?.aborted === true) {
      await bookFiles.delete(eventId)
      return { kind: 'aborted', eventId }
    }
    const finished = await books.finish(eventId, { kind: 'finished', result }, doneAt)
    if (finished === 'superseded') {
      await bookFiles.delete(eventId)
      announce(eventId)
      return { kind: 'superseded', eventId }
    }
    announce(eventId)

    if (finished === 'stale') {
      await bookFiles.delete(eventId)
      logger.info('photo book voided while it rendered', { eventId })
      return { kind: 'stale', eventId }
    }
    onFinished?.({
      job: 'book',
      eventId,
      requestedAt: claimed.requestedAt,
      requestedBy: null,
      outcome: 'done',
      finishedAt: doneAt,
    })
    logger.info('photo book built', {
      eventId,
      photos: rendered,
      skipped: result.skippedCount,
      pages: result.pageCount,
      bytes: byteSize,
      durationMs: doneAt.getTime() - startedAt.getTime(),
    })
    return {
      kind: 'built',
      eventId,
      photoCount: rendered,
      pageCount: result.pageCount,
      byteSize,
    }
  }

  return async (signal) => {
    const next = await books.findNextQueued()
    if (next === null) return { kind: 'idle' }

    // One core is shared with the video transcoder: a book waits for it, but never longer than
    // the box says, or a wedding that sends clips all evening would starve the book for good.
    const waited = clock.now().getTime() - next.requestedAt.getTime()
    if (waited < policy.maxWaitMs && (await clips.countActive()) > 0) return { kind: 'waiting' }

    const claimed = await books.claimNext(clock.now())
    if (claimed === null) return { kind: 'idle' }

    try {
      return await buildClaimed(claimed, signal)
    } catch (error) {
      // Whatever failed after the claim (the disk probe, a read of the album, the verdict's own
      // write), the book is given up like the render's own failure is: left `running` it would
      // answer `book.alreadyRunning` to every new request until the next boot. A shutdown is
      // the one exception, as in the render: the row stays `running` for the boot to re-queue.
      if (signal?.aborted === true) return { kind: 'aborted', eventId: claimed.eventId }
      if (!DomainError.is(error))
        logger.error('photo book failed unexpectedly', { eventId: claimed.eventId })
      return giveUp(claimed, failureCodeOf(error))
    }
  }
}

/** A caption or a name made drawable; `null` when nothing drawable remains. */
const textOrNull = (
  text: { readonly toString: () => string } | string | null,
  maxLength: number,
): string | null => {
  if (text === null) return null
  const safe = pdfSafeText(text.toString(), maxLength)
  return safe === '' ? null : safe
}
