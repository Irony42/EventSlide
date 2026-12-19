import { readBookProgramme, type BookProgrammeSource } from './readBookProgramme'
import { checkBookSize } from '../../../domain/book/bookCaps'
import type { BookMessage, BookPhoto } from '../../../domain/book/bookInput'
import {
  designOptionsOf,
  type BookDesignOptions,
  type BookOptionsV2,
  type BookSelection,
  type BookStyle,
} from '../../../domain/book/bookOptionsV2'
import { composeBook } from '../../../domain/book/bookPlan'
import { normalizeTimeZone } from '../../../domain/book/bookTime'
import type { EventLanguage } from '../../../domain/events/eventLanguage'
import { MAX_ENTRIES_PER_EVENT } from '../../../domain/guestbook/guestbookLimits'
import type { Photo } from '../../../domain/photos/photo'
import { totalReactions } from '../../../domain/reactions/reactionTally'
import { DomainError } from '../../../domain/shared/errors'
import type { EventId, GuestId, MissionId, PhotoId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import type { BookTextMeasurer } from '../../ports/bookTextMeasurer'
import type { ClientRepository } from '../../ports/clientRepository'
import type { Clock } from '../../ports/clock'
import type { EventRepository } from '../../ports/eventRepository'
import type { GuestRepository } from '../../ports/guestRepository'
import type { GuestbookRepository } from '../../ports/guestbookRepository'
import type { MissionRepository } from '../../ports/missionRepository'
import type { PhotoPage, PhotoRepository } from '../../ports/photoRepository'
import type { ReactionRepository } from '../../ports/reactionRepository'
import { clientContextOf } from '../clients/clientContextOf'
import { requireReadable } from '../shared/eventRole'
import type { BookPreview } from './bookPreviewModel'
import { MAX_THANKED, presentBookPages, textOrNull } from './presentBookPages'

export type {
  BookPreview,
  BookPreviewGazette,
  BookPreviewPage,
  BookPreviewPhoto,
  BookPreviewRiso,
  BookTextOrigin,
  PreviewBox,
} from './bookPreviewModel'

/**
 * What the host's book page draws before the book exists (spec 26, the live preview).
 *
 * **It runs the plan the PDF is made from**: the same `composeBook`, on the event's real published
 * photographs read now (the book itself reads them at its own snapshot), with the same options, and
 * the same text rules (`pdfSafeText`, the caption and name ceilings, the date under an empty
 * subtitle, the contents lines). The browser only draws what this says; it re-invents nothing.
 *
 * Reads and writes nothing. A photograph whose file has gone is not looked for here (the build
 * skips it with a `stat`): a preview must stay cheap, so on such an album the real book can hold one
 * photograph fewer than this says, and the build's own count is the one the host reads once done.
 * The caller is a moderator of the event (the route says so): captions, first names and guest-book
 * words are read for them only.
 */

const PAGE_SIZE = 200

export interface PreviewAlbumBookInput {
  readonly eventId: EventId
  readonly title: string
  readonly subtitle?: string | undefined
  readonly language?: EventLanguage | undefined
  readonly style: BookStyle
  readonly selection: BookSelection
  readonly showAuthors: boolean
  readonly showCaptions: boolean
  readonly includeGuestbook: boolean
  readonly cover?: BookDesignOptions['cover']
  readonly opener?: BookDesignOptions['opener']
  readonly endpapers?: BookDesignOptions['endpapers']
  readonly guestbook?: BookDesignOptions['guestbook']
  readonly timeline?: BookDesignOptions['timeline']
  readonly hourFooter?: BookDesignOptions['hourFooter']
  readonly emptyCases?: BookDesignOptions['emptyCases']
  readonly timeZone?: string | undefined
}

export type PreviewAlbumBook = (
  input: PreviewAlbumBookInput,
) => Promise<Result<BookPreview, DomainError>>

export interface PreviewAlbumBookDeps {
  readonly events: EventRepository
  readonly clients: ClientRepository
  readonly photos: Pick<PhotoRepository, 'list'>
  readonly reactions: Pick<ReactionRepository, 'countsForEvent'>
  readonly guests: Pick<GuestRepository, 'findNamesByIds'>
  readonly guestbook: Pick<GuestbookRepository, 'listWrittenForBook' | 'listByStatuses'>
  readonly missions: Pick<MissionRepository, 'findByIds'>
  /** The invitation's programme (spec 47, PR 6): read only. */
  readonly invites: BookProgrammeSource
  readonly clock: Clock
  /** The measure of `drawText`, to tell which texts fit (spec 47, 4.8). */
  readonly measurer: BookTextMeasurer
  /** `BOOK_MAX_PHOTOS` and `BOOK_MAX_MESSAGES`: the ceilings of the real book. */
  readonly policy: {
    readonly enabled: boolean
    readonly maxPhotos: number
    readonly maxMessages: number
  }
}

export const makePreviewAlbumBook =
  ({
    events,
    clients,
    photos,
    reactions,
    guests,
    guestbook,
    missions,
    invites,
    clock,
    measurer,
    policy,
  }: PreviewAlbumBookDeps): PreviewAlbumBook =>
  async (input) => {
    const event = await events.findById(input.eventId)
    if (event === null) return err(DomainError.notFound('event.notFound'))
    const readable = requireReadable(event)
    if (!readable.ok) return readable
    // The gates of the request itself: a preview of a book that cannot be asked for would only
    // lead the host to a refusal on "Create", and show the words of the album meanwhile.
    if (!policy.enabled) return err(DomainError.unexpected('book.unavailable'))
    const context = await clientContextOf(clients, event)
    if (context !== null && !context.ceilings.booksAllowed) {
      return err(DomainError.forbidden('book.notAllowed'))
    }
    const { eventId } = input
    const language = input.language ?? event.settings.wallLanguage
    const timeZone = normalizeTimeZone(input.timeZone)
    const options: BookOptionsV2 = {
      title: input.title,
      subtitle: input.subtitle ?? '',
      language,
      style: input.style,
      selection: input.selection,
      showAuthors: input.showAuthors,
      showCaptions: input.showCaptions,
      includeGuestbook: input.includeGuestbook,
      printVersion: false,
      timeZone,
      ...designOptionsOf(input),
    }

    const now = clock.now()
    const heartsByPhoto = await reactions.countsForEvent(eventId)
    const rows: BookPhoto[] = []
    const entities = new Map<PhotoId, Photo>()
    let videos = 0
    let hearts = 0
    let cursor: string | null = null
    do {
      const page: PhotoPage = await photos.list(eventId, {
        statuses: ['published'],
        order: 'asc',
        until: now,
        limit: PAGE_SIZE,
        ...(cursor === null ? {} : { cursor }),
      })
      for (const photo of page.items) {
        if (photo.kind === 'clip') {
          videos += 1
          continue
        }
        const counts = heartsByPhoto.get(photo.id)
        const photoHearts = counts === undefined ? 0 : totalReactions(counts)
        hearts += photoHearts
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
        })
        entities.set(photo.id, photo)
      }
      cursor = page.nextCursor
    } while (cursor !== null)

    // The same gates the build applies, so the preview refuses what the book would fail on.
    if (rows.length === 0) return err(DomainError.conflict('book.empty'))
    if (input.selection.kind === 'all') {
      const size = checkBookSize(rows.length, policy.maxPhotos)
      if (!size.ok) return size
    }

    const written = options.includeGuestbook
      ? await guestbook.listWrittenForBook(eventId, now, MAX_ENTRIES_PER_EVENT)
      : []
    const messageEntries = written.slice(0, policy.maxMessages)
    const messages: BookMessage[] = messageEntries.map((entry) => ({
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

    const programme = await readBookProgramme(invites, eventId)
    const plan = composeBook(
      {
        programme: programme.slots,
        photos: rows,
        messages,
        counts: {
          photos: rows.length,
          photographers: new Set(rows.flatMap((row) => (row.guestId === null ? [] : [row.guestId])))
            .size,
          hearts,
          messages: written.length,
          voices,
          videos,
        },
      },
      options,
    )

    // ---- the words, only for what the plan keeps
    const metaOf = new Map(rows.map((row) => [row.id, row]))
    const missionIds = new Set<MissionId>()
    for (const page of plan.pages) {
      for (const slot of page.slots) {
        const id = metaOf.get(slot.photoId)!.missionId
        if (id !== null) missionIds.add(id)
      }
    }
    const promptOfMission = new Map<MissionId, string>()
    if (missionIds.size > 0) {
      for (const mission of await missions.findByIds(eventId, [...missionIds])) {
        const prompt = textOrNull(mission.prompt.toString(), 80)
        if (prompt !== null) promptOfMission.set(mission.id, prompt)
      }
    }
    const entryById = new Map(messageEntries.map((entry) => [entry.id, entry]))
    const wanted = new Set<GuestId>()
    if (options.showAuthors) {
      for (const page of plan.pages) {
        for (const slot of page.slots) {
          const id = metaOf.get(slot.photoId)!.guestId
          if (id !== null) wanted.add(id)
        }
        for (const id of page.messageIds ?? []) {
          wanted.add(entryById.get(id)!.guestId)
        }
      }
      for (const photographer of plan.photographers.slice(0, MAX_THANKED)) {
        wanted.add(photographer.guestId)
      }
    }
    const names =
      wanted.size === 0
        ? new Map<GuestId, string>()
        : await guests.findNamesByIds(eventId, [...wanted])

    return ok(
      presentBookPages(
        plan,
        {
          options,
          rows,
          captions: new Map(
            [...entities].map(([id, photo]) => [
              id,
              photo.caption === null ? null : photo.caption.toString(),
            ]),
          ),
          messages: new Map(
            messageEntries.map((entry) => [
              entry.id,
              { text: entry.text.value, guestId: entry.guestId },
            ]),
          ),
          videos,
          voices,
          startsAt: event.startsAt ?? null,
          accentHue: event.settings.theme.accentHue,
          programme: programme.labels,
        },
        { names, prompts: promptOfMission, edits: null },
        measurer,
      ),
    )
  }
