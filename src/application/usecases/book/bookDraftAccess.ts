import type { BookDraft } from '../../../domain/book/bookDraft'
import { repairDraft } from '../../../domain/book/bookEditPlan'
import { proofBook, type BookProof } from '../../../domain/book/bookProof'
import { DomainError } from '../../../domain/shared/errors'
import type { EventId, PhotoId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import type { AlbumBookDraftRepository } from '../../ports/albumBookDraftRepository'
import type { BookTextMeasurer } from '../../ports/bookTextMeasurer'
import type { ClientRepository } from '../../ports/clientRepository'
import type { Clock } from '../../ports/clock'
import type { EventBus } from '../../ports/eventBus'
import type { EventRepository } from '../../ports/eventRepository'
import type { Logger } from '../../ports/logger'
import { clientContextOf } from '../clients/clientContextOf'
import { requireReadable, requireWritable } from '../shared/eventRole'
import { measureBookFits } from './bookFits'
import type { PublishedBookFacts, ReadBookFacts } from './readBookFacts'
import type { BookProgrammeSource } from './readBookProgramme'

/** The most photographs the tray lists at once (spec 47, section 5: "par 60"). */
export const BOOK_TRAY_PAGE = 60

/** What every use case on the host's draft needs (spec 47). */
export interface BookDraftDeps {
  readonly events: EventRepository
  readonly clients: ClientRepository
  readonly drafts: AlbumBookDraftRepository
  readonly readFacts: ReadBookFacts
  /** The invitation's programme (spec 47, PR 6): it names the chapters of a composed plan, then draws their words. Read only. */
  readonly invites: BookProgrammeSource
  readonly measurer: BookTextMeasurer
  readonly bus: EventBus
  readonly clock: Clock
  readonly logger: Logger
  readonly policy: {
    readonly enabled: boolean
    readonly maxPhotos: number
    readonly maxMessages: number
    readonly printEnabled: boolean
  }
}

/** The draft as the host sees it: repaired against what is published now, its proof, and the photographs left outside the plan. */
export interface BookDraftState {
  readonly draft: BookDraft
  readonly proof: BookProof
  readonly tray: {
    /** Published photographs the plan does not place, loved first. */
    readonly photoIds: readonly PhotoId[]
    /** The hearts of each, in the same order. */
    readonly hearts: readonly number[]
    readonly total: number
  }
}

/**
 * The gates of every draft route: the event is there and reachable (a taken-down event or a suspended client is told so),
 * the function is on for the box, and for the client. Writing and reading ask the same questions of the event today.
 */
export const openBookDraft = async (
  deps: Pick<BookDraftDeps, 'events' | 'clients' | 'policy'>,
  eventId: EventId,
  mode: 'read' | 'write',
) => {
  const event = await deps.events.findById(eventId)
  if (event === null) return err(DomainError.notFound('event.notFound'))
  const reachable = mode === 'write' ? requireWritable(event) : requireReadable(event)
  if (!reachable.ok) return reachable
  if (!deps.policy.enabled) return err(DomainError.unexpected('book.unavailable'))
  const context = await clientContextOf(deps.clients, event)
  if (context !== null && !context.ceilings.booksAllowed) {
    return err(DomainError.forbidden('book.notAllowed'))
  }
  return ok(event)
}

/** The messages the facts must hold for a draft: none when its book has no guest book. */
export const messagesWanted = (
  options: { readonly includeGuestbook: boolean },
  maxMessages: number,
): number => (options.includeGuestbook ? maxMessages : 0)

/** Fail closed (spec 47, section 7): the draft is cut against what is published now before anything leaves. */
export const stateOfDraft = (
  deps: Pick<BookDraftDeps, 'measurer'>,
  stored: BookDraft,
  read: PublishedBookFacts,
  trayOffset = 0,
): BookDraftState => {
  const draft = repairDraft(stored, read.facts)
  const fits = measureBookFits(
    draft,
    draft.options.showCaptions ? read.captions : new Map(),
    deps.measurer,
  )
  const proof = proofBook(draft, read.facts, fits)
  const placed = new Set<PhotoId>(
    draft.plan.pages.flatMap((page) => page.slots.map((slot) => slot.photoId)),
  )
  const outside = [...read.facts.photos]
    .filter(([id]) => !placed.has(id))
    .sort(
      ([ida, a], [idb, b]) =>
        b.hearts - a.hearts ||
        a.createdAt.getTime() - b.createdAt.getTime() ||
        ida.localeCompare(idb),
    )
  const page = outside.slice(trayOffset, trayOffset + BOOK_TRAY_PAGE)
  return {
    draft,
    proof,
    tray: {
      photoIds: page.map(([id]) => id),
      hearts: page.map(([, photo]) => photo.hearts),
      total: outside.length,
    },
  }
}

/** The draft saved at the next revision, or `book.draftConflict` when somebody else moved it first. */
export const saveNextRevision = async (
  deps: Pick<BookDraftDeps, 'drafts' | 'bus' | 'clock'>,
  eventId: EventId,
  from: BookDraft,
  next: BookDraft,
): Promise<Result<BookDraft, DomainError>> => {
  const saved: BookDraft = { ...next, revision: from.revision + 1 }
  const written = await deps.drafts.save(eventId, saved, from.revision, deps.clock.now())
  if (!written) return err(DomainError.conflict('book.draftConflict'))
  deps.bus.publish({ type: 'book.draftChanged', eventId, revision: saved.revision })
  return ok(saved)
}
