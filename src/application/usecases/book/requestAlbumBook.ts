import {
  requestBook,
  type BookFromDraft,
  type AlbumBook,
  type BookOptions,
} from '../../../domain/book/albumBook'
import { isActive } from '../../../domain/book/albumBookStatus'
import {
  bookRetryAfterSeconds,
  bookWindowStart,
  checkBookDailyLimit,
} from '../../../domain/book/bookCaps'
import type { BookLayout } from '../../../domain/book/bookLayout'
import {
  legacyBookOptions,
  type BookSelection,
  designOptionsOf,
  type BookDesignOptions,
  type BookStyle,
} from '../../../domain/book/bookOptionsV2'
import { repairDraft } from '../../../domain/book/bookEditPlan'
import { proofBook } from '../../../domain/book/bookProof'
import { normalizeTimeZone } from '../../../domain/book/bookTime'
import { parseBookSubtitle, parseBookTitle } from '../../../domain/book/bookTitle'
import type { EventLanguage } from '../../../domain/events/eventLanguage'
import { DomainError } from '../../../domain/shared/errors'
import type { EventId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import type { AlbumBookDraftRepository } from '../../ports/albumBookDraftRepository'
import type { BookTextMeasurer } from '../../ports/bookTextMeasurer'
import type { AlbumBookRepository } from '../../ports/albumBookRepository'
import type { ClientRepository } from '../../ports/clientRepository'
import type { Clock } from '../../ports/clock'
import type { EventBus } from '../../ports/eventBus'
import type { EventRepository } from '../../ports/eventRepository'
import type { PhotoRepository } from '../../ports/photoRepository'
import { clientContextOf } from '../clients/clientContextOf'
import { countedRequests } from './bookDailyCount'
import { measureBookFits } from './bookFits'
import type { ReadBookFacts } from './readBookFacts'
import { requireWritable } from '../shared/eventRole'

/**
 * The host asks for the photo book of an event (spec 04). A row is written `queued` and the
 * worker is woken; nothing is rendered here.
 *
 * What is refused, in this order, each with its own answer: an event the caller may not write
 * to (taken down, client suspended), the function switched off for the box (`BOOK_ENABLED`) or
 * for the client (`booksAllowed`), a book already queued or running, a title that is not one,
 * an album with nothing published (`book.empty`), and the third book of the day for an event
 * (`book.dailyLimitReached`, counted in `album_book_requests` so deleting the book cannot reset
 * it). A book too large for the ceilings is decided by the worker, which reads the album: it
 * ends `failed` with `tooLarge`, because the count here includes videos the book leaves out.
 */

export interface RequestAlbumBookDeps {
  readonly events: EventRepository
  readonly clients: ClientRepository
  readonly photos: Pick<PhotoRepository, 'countsByStatus'>
  readonly books: AlbumBookRepository
  /** The host's draft (spec 47): read to validate it, and its mere existence refuses an automatic request. */
  readonly drafts: Pick<AlbumBookDraftRepository, 'find'>
  readonly readFacts: ReadBookFacts
  readonly measurer: BookTextMeasurer
  readonly bus: EventBus
  readonly clock: Clock
  readonly policy: {
    readonly enabled: boolean
    readonly maxPerEventPerDay: number
    /** `false`: the printer version is not offered on this box, a request for it is made without it. */
    readonly printEnabled: boolean
    /** `BOOK_MAX_MESSAGES`: the guest-book messages a book prints, as the facts read them. */
    readonly maxMessages: number
  }
}

interface RequestFields {
  readonly eventId: EventId
  readonly title: string
  readonly subtitle?: string | undefined
  readonly language?: EventLanguage | undefined
  readonly showAuthors: boolean
  readonly showCaptions: boolean
}

/** The v2 request: a style, a selection, the guest book, the printer version, the host's zone. */
export interface RequestAlbumBookV2 extends RequestFields {
  /** Absent, which is what tells it from the 3.14 body. */
  readonly layout?: undefined
  readonly style: BookStyle
  readonly selection: BookSelection
  readonly includeGuestbook: boolean
  readonly printVersion: boolean
  /** The design choices of spec 46, each optional. */
  readonly cover?: BookDesignOptions['cover']
  readonly opener?: BookDesignOptions['opener']
  readonly endpapers?: BookDesignOptions['endpapers']
  readonly guestbook?: BookDesignOptions['guestbook']
  readonly timeline?: BookDesignOptions['timeline']
  readonly hourFooter?: BookDesignOptions['hourFooter']
  readonly emptyCases?: BookDesignOptions['emptyCases']
  readonly autoRetouch?: BookDesignOptions['autoRetouch']
  readonly missions?: BookDesignOptions['missions']
  readonly printPreset?: BookDesignOptions['printPreset']
  /** The host's browser zone; anything unreadable or absent becomes Paris. */
  readonly timeZone?: string | undefined
}

/**
 * The body a 3.14 page still sends (`layout`, nothing else): accepted for the whole of 3.15 and
 * turned into a Classique book with every photograph by `legacyBookOptions`.
 */
export interface RequestAlbumBookV1 extends RequestFields {
  readonly layout: BookLayout
}

/**
 * Spec 47: validate the host's draft. The options and the pages come from the draft, at the revision the host saw;
 * `acknowledged` is the host's yes in the validation dialog (the yellow points are looked at).
 */
export interface RequestAlbumBookFromDraft {
  readonly eventId: EventId
  readonly fromDraft: { readonly revision: number }
  readonly acknowledged: true
}

export type RequestAlbumBookInput =
  RequestAlbumBookV1 | RequestAlbumBookV2 | RequestAlbumBookFromDraft

export type RequestAlbumBook = (
  input: RequestAlbumBookInput,
) => Promise<Result<AlbumBook, DomainError>>

export const makeRequestAlbumBook =
  ({
    events,
    clients,
    photos,
    books,
    drafts,
    readFacts,
    measurer,
    bus,
    clock,
    policy,
  }: RequestAlbumBookDeps): RequestAlbumBook =>
  async (input) => {
    const event = await events.findById(input.eventId)
    if (event === null) return err(DomainError.notFound('event.notFound'))
    const writable = requireWritable(event)
    if (!writable.ok) return writable

    if (!policy.enabled) return err(DomainError.unexpected('book.unavailable'))
    const context = await clientContextOf(clients, event)
    if (context !== null && !context.ceilings.booksAllowed) {
      return err(DomainError.forbidden('book.notAllowed'))
    }

    const existing = await books.find(input.eventId)
    if (existing !== null && isActive(existing.status)) {
      return err(DomainError.conflict('book.alreadyRunning'))
    }

    const asked = 'fromDraft' in input ? input : null
    const draft = await drafts.find(input.eventId)
    // An automatic request would be a second plan next to the host's own: the host goes back to the automatic book on purpose.
    if (asked === null && draft !== null) return err(DomainError.conflict('book.draftExists'))
    if (asked !== null && (draft === null || draft.revision !== asked.fromDraft.revision)) {
      return err(DomainError.conflict('book.draftConflict'))
    }

    const fields = asked === null ? (input as RequestAlbumBookV1 | RequestAlbumBookV2) : null
    const title = fields === null ? null : parseBookTitle(fields.title)
    if (title !== null && !title.ok) return title
    const subtitle = fields === null ? null : parseBookSubtitle(fields.subtitle)
    if (subtitle !== null && !subtitle.ok) return subtitle

    // Only the empty case here: `published` also counts videos, which the book leaves out, so
    // the ceiling is judged by the worker on what it will really print.
    const counts = await photos.countsByStatus(input.eventId)
    if (counts.published === 0) return err(DomainError.conflict('book.empty'))

    const now = clock.now()
    const since = bookWindowStart(now)
    // A request the host did not cause (the previous book failed, or a removal voided it) is not charged.
    const { counted, oldest } = await countedRequests(books, input.eventId, since)
    const limit = checkBookDailyLimit(
      counted,
      policy.maxPerEventPerDay,
      oldest === null ? 1 : bookRetryAfterSeconds(oldest, now),
    )
    if (!limit.ok) return limit

    let options: BookOptions
    let validated: BookFromDraft | undefined
    if (asked !== null && draft !== null) {
      // Fail closed: the draft is read against what is published now, then proofed with the real measure.
      const read = await readFacts(
        input.eventId,
        now,
        draft.options.includeGuestbook ? policy.maxMessages : 0,
      )
      const repaired = repairDraft(draft, read.facts)
      const fits = measureBookFits(
        repaired,
        repaired.options.showCaptions ? read.captions : new Map(),
        measurer,
      )
      // The host's cover texts are judged by the same rules as the dialog's (spec 47, 4.2), on the effective text.
      const hostTitle = repaired.edits.texts.title
      if (hostTitle !== undefined && hostTitle.trim() !== '') {
        const parsed = parseBookTitle(hostTitle)
        if (!parsed.ok) return parsed
      }
      const hostSubtitle = repaired.edits.texts.subtitle
      if (hostSubtitle !== undefined) {
        const parsed = parseBookSubtitle(hostSubtitle)
        if (!parsed.ok) return parsed
      }
      const proof = proofBook(repaired, read.facts, fits)
      if (proof.block.length > 0) {
        return err(DomainError.conflict('book.proofBlocking', { count: proof.block.length }))
      }
      options = {
        ...repaired.options,
        printVersion: repaired.options.printVersion && policy.printEnabled,
      }
      validated = { revision: draft.revision, plan: repaired.plan, edits: repaired.edits }
    } else {
      const v = fields as RequestAlbumBookV1 | RequestAlbumBookV2
      const language = v.language ?? event.settings.wallLanguage
      options =
        v.layout !== undefined
          ? legacyBookOptions({
              title: (title as { value: string }).value,
              subtitle: (subtitle as { value: string }).value,
              language,
              layout: v.layout,
              showAuthors: v.showAuthors,
              showCaptions: v.showCaptions,
            })
          : {
              title: (title as { value: string }).value,
              subtitle: (subtitle as { value: string }).value,
              language,
              style: v.style,
              selection: v.selection,
              showAuthors: v.showAuthors,
              showCaptions: v.showCaptions,
              includeGuestbook: v.includeGuestbook,
              printVersion: v.printVersion && policy.printEnabled,
              timeZone: normalizeTimeZone(v.timeZone),
              ...designOptionsOf(v),
            }
    }
    const book = requestBook(input.eventId, options, now, validated)
    await books.saveRequest(book)

    // After the row says it is queued: a subscriber must never learn of work that cannot be done
    // yet. This is what wakes the worker.
    bus.publish({ type: 'book.changed', eventId: input.eventId })
    // As stored: the repository carries over the count of books the event already finished (spec 47).
    return ok({ ...book, version: existing?.version ?? 0 })
  }
