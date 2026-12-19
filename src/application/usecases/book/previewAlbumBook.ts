import { checkBookSize } from '../../../domain/book/bookCaps'
import {
  chapterSubtitleWith,
  chapterTitleWith,
  type BookHostTexts,
} from '../../../domain/book/bookHostTexts'
import { chapterBrief, editionsLine, standfirst } from '../../../domain/book/bookGazette'
import { risoInks } from '../../../domain/book/bookRiso'
import {
  chapterNumeral,
  contentsEntries,
  type ContentsEntry,
} from '../../../domain/book/bookContents'
import { pickCoverPhoto } from '../../../domain/book/bookCover'
import type { BookMessage, BookPhoto } from '../../../domain/book/bookInput'
import {
  designOptionsOf,
  type BookDesignOptions,
  type BookOptionsV2,
  type BookSelection,
  type BookStyle,
} from '../../../domain/book/bookOptionsV2'
import { bookNumbers, composeBook, stickerCellsOf } from '../../../domain/book/bookPlan'
import {
  BOOK_STYLE_DEFS,
  resolveBookColours,
  type BookColours,
  type BookStyleDef,
} from '../../../domain/book/bookStyles'
import { captionPlace, PAGE_PT, type CaptionPlace } from '../../../domain/book/bookCaptionLayout'
import { hostBoxMm, type BoxMm } from '../../../domain/book/bookTextBoxes'
import { isContained, slotForStyle } from '../../../domain/book/bookSlots'
import { BOOK_TEMPLATES, pageCountOf, type TemplateId } from '../../../domain/book/bookTemplates'
import { BOOK_TEXTS, videosNoteFor } from '../../../domain/book/bookTexts'
import {
  formatClock,
  formatLongDate,
  localParts,
  normalizeTimeZone,
} from '../../../domain/book/bookTime'
import { pdfSafeText } from '../../../domain/book/pdfSafeText'
import type { EventLanguage } from '../../../domain/events/eventLanguage'
import { MAX_ENTRIES_PER_EVENT } from '../../../domain/guestbook/guestbookLimits'
import { DisplayName } from '../../../domain/guests/displayName'
import { Caption } from '../../../domain/photos/caption'
import type { Photo } from '../../../domain/photos/photo'
import { totalReactions } from '../../../domain/reactions/reactionTally'
import { DomainError } from '../../../domain/shared/errors'
import type { EventId, GuestId, MissionId, PhotoId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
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
/** The photographers listed on the thanks page of a preview: more are cut, the PDF fits them all. */
const MAX_THANKED = 300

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
  /**
   * Spec 47: what the host wrote over the automatic book (a draft's texts, dedication, text pages, focal points), already
   * `pdfSafeText`. `title` and `subtitle` above are the effective ones.
   */
  readonly host?: BookHostTexts | undefined
}

export interface BookPreviewPhoto {
  readonly id: PhotoId
  readonly width: number
  readonly height: number
  readonly caption: string | null
  readonly author: string | null
  readonly mission: string | null
  /** The mission as the book prints it ("Mission : …" in its language). */
  readonly missionLabel: string | null
  /** The author as a credit line in the book's language ("photo Léa"), for the styles that print one. */
  readonly authorLabel: string | null
  /** The credit line of La Gazette ("Photo: Léa, 21:47"), in the book's language. */
  readonly byline: string
  readonly hearts: number
  /** The hour in the book's zone ("21:47"), for the styles that print one. */
  readonly time: string
  /** The real number of the photograph among the evening's (`photoNumbers`), and its rank among the book's. */
  readonly photoNumber: number
  readonly selectionNumber: number
}

/** A box on the page, in percent of the cut page (of a double page for a `wide` photograph). */
export interface PreviewBox {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

export interface BookPreviewPage {
  readonly template: TemplateId
  /** Page widths the template covers: a `wide` one runs over a double page. */
  readonly span: 1 | 2
  readonly chapter: number | null
  readonly photos: readonly BookPreviewPhoto[]
  /** Where each photograph sits in this style, in the order of `photos`. */
  readonly slots: readonly (PreviewBox & {
    readonly contain: boolean
    readonly hero: boolean
    /** Where this photograph's caption goes, in points of the slot (`captionLayout`, spec 47, 4.3). */
    readonly caption: CaptionPlace
    /** The centre of the crop the host chose (0 to 1), `null` for the book's own (`attention`). */
    readonly focal: { readonly x: number; readonly y: number } | null
  })[]
  /** The boxes the page's texts are drawn in (the template's own). */
  readonly boxes: readonly PreviewBox[]
  readonly messages: readonly { readonly text: string; readonly author: string | null }[]
  /** The first `messages` page carries the guest book's heading. */
  readonly firstMessages: boolean
  /** A `contactSheet`: the views circled in pencil (ids), and the words of its header. */
  readonly circled: readonly PhotoId[]
  readonly sheet: { readonly plate: string; readonly views: string; readonly hours: string } | null
  /** A `sticker6`: where its empty cases are, with the number each one stands for, and the range it covers. */
  readonly empties: readonly (PreviewBox & { readonly number: number })[]
  readonly stickerRange: string | null
  /** A `dedication` page: the host's words and signature. */
  readonly dedication: { readonly text: string; readonly signature: string } | null
  /** A `textPage`: the host's title and text. */
  readonly textPage: { readonly title: string; readonly text: string } | null
}

/** What Riso prints, and the colours its two inks make: the shadow of a title and the overlap (`bookRiso`). */
export interface BookPreviewRiso {
  readonly thanks: string
  readonly bye: string
  readonly proof: string
  readonly light: boolean
  readonly shadow: string
  readonly overlap: string
}

/** What La Gazette prints around the plan's figures, in the book's language (`bookGazette`). */
export interface BookPreviewGazette {
  readonly name: string
  readonly issue: string
  readonly edition: string
  readonly photos: string
  readonly guests: string
  readonly editions: string | null
  readonly front: string
  readonly standfirst: string
  readonly inIssue: string
  readonly letters: string
  readonly lettersCount: string
  readonly classifieds: string
  readonly ads: readonly string[]
  readonly ours: string
  readonly made: string
  readonly circulation: string
  readonly signoff: string
}

export interface BookPreview {
  readonly style: BookStyle
  readonly colours: BookColours
  /** What the style does to the page, as `bookStyles.ts` says it. */
  readonly look: {
    readonly fullBleed: boolean
    readonly polaroid: boolean
    readonly mount: BookStyleDef['mount']
    readonly cover: BookStyleDef['cover']
    readonly captionStyle: BookStyleDef['captionStyle']
    readonly chapterOpener: BookStyleDef['chapterOpener']
    readonly completionPage: boolean
    readonly minBodySize: number
  }
  readonly language: EventLanguage
  readonly cover: {
    readonly title: string
    readonly subtitle: string
    readonly photo: BookPreviewPhoto
  }
  /** The plan's pages in order; the screen book adds the cover before and an inside cover. */
  readonly pages: readonly BookPreviewPage[]
  /** What the PDF will say it has: the plan's pages plus the cover and its inside. */
  readonly pageCount: number
  readonly photoCount: number
  /** Published photographs in the album now (clips left out). */
  readonly albumPhotos: number
  readonly chapters: readonly {
    readonly index: number
    readonly numeral: string
    readonly title: string
    readonly subtitle: string
    readonly firstPage: number
    /** La Gazette's brief of the section: its short paragraphs, which the page sets in three columns. */
    readonly brief: readonly string[]
    /** "Series 2" and "12 stickers stuck in this series" (Collection's opener). */
    readonly series: string
    readonly stickers: string
  }[]
  readonly contents: readonly ContentsEntry[]
  readonly stats: {
    readonly photos: number
    readonly photographers: number
    readonly hearts: number
    readonly messages: number
  }
  readonly texts: {
    readonly contents: string
    readonly statsTitle: string
    readonly statPhotos: string
    readonly statPhotographers: string
    readonly statHearts: string
    readonly statMessages: string
    readonly favourites: string
    readonly guestbook: string
    readonly createdWith: string
    readonly circledNote: string
    readonly emptyCase: string
    readonly collectionComplete: string
  }
  /** The words and figures of La Gazette's pages; `null` for every other style. */
  readonly gazette: BookPreviewGazette | null
  /** Riso's words and inks; `null` for every other style. */
  readonly riso: BookPreviewRiso | null
  /** The tally of a collection: the stickers stuck, and the numbers the evening had. */
  readonly completion: { readonly kept: number; readonly total: number; readonly holes: boolean }
  readonly thanks: {
    readonly heading: string
    readonly names: readonly { readonly name: string; readonly photoCount: number }[]
  }
  readonly closingNotes: readonly string[]
  /** The host's line of the last page, above the mention. */
  readonly endNote: { readonly text: string; readonly box: PreviewBox } | null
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
  readonly clock: Clock
  /** `BOOK_MAX_PHOTOS` and `BOOK_MAX_MESSAGES`: the ceilings of the real book. */
  readonly policy: {
    readonly enabled: boolean
    readonly maxPhotos: number
    readonly maxMessages: number
  }
}

/** A box in millimetres of the cut page, in percent of it. */
const percentOf = (box: BoxMm): PreviewBox => ({
  x: (box.x / 210) * 100,
  y: (box.y / 210) * 100,
  w: (box.w / 210) * 100,
  h: (box.h / 210) * 100,
})

const textOrNull = (text: string | null, maxLength: number): string | null => {
  if (text === null) return null
  const safe = pdfSafeText(text, maxLength)
  return safe === '' ? null : safe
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
    clock,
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

    const plan = composeBook(
      {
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
    const texts = BOOK_TEXTS[language]
    const style = BOOK_STYLE_DEFS[options.style]
    const names =
      wanted.size === 0
        ? new Map<GuestId, string>()
        : await guests.findNamesByIds(eventId, [...wanted])
    // Nobody is asked for when names are off, so the table is empty and every answer is `null`.
    const nameOf = (guestId: GuestId | null): string | null =>
      guestId === null ? null : textOrNull(names.get(guestId) ?? null, DisplayName.maxLength)

    const numbers = bookNumbers(plan, rows)
    const previewPhoto = (id: PhotoId): BookPreviewPhoto => {
      const row = metaOf.get(id)!
      const photo = entities.get(id)!
      const author = nameOf(row.guestId)
      const mission = row.missionId === null ? null : (promptOfMission.get(row.missionId) ?? null)
      const parts = localParts(row.createdAt.getTime(), timeZone)
      const time = formatClock(parts.hour, parts.minute, language)
      return {
        id,
        width: row.width,
        height: row.height,
        caption: options.showCaptions
          ? textOrNull(photo.caption === null ? null : photo.caption.toString(), Caption.maxLength)
          : null,
        author,
        mission,
        missionLabel: mission === null ? null : texts.mission(mission),
        authorLabel: author === null ? null : texts.photoBy(author),
        byline: texts.gazette.byline(author, time),
        hearts: plan.hearts[id] ?? 0,
        time,
        photoNumber: numbers.photoNumbers[id]!,
        selectionNumber: numbers.selectionNumbers[id]!,
      }
    }

    let messagesSeen = false
    const pages: BookPreviewPage[] = plan.pages.map((page) => {
      const isMessages = page.template === 'messages'
      const first = isMessages && !messagesSeen
      if (isMessages) messagesSeen = true
      // A page of stickers puts each photograph in the cell its number gives it, and leaves the empty cases their own.
      const cells = page.template === 'sticker6' ? stickerCellsOf(page, numbers.photoNumbers) : null
      const cellOf = (index: number): number =>
        cells === null
          ? index
          : cells.findIndex((cell) => cell.kind === 'photo' && cell.index === index)
      const photos = page.slots.map((slot) => previewPhoto(slot.photoId))
      const chapter = page.chapter === undefined ? undefined : plan.chapters[page.chapter]
      const boxOf = (cell: number): PreviewBox => {
        const { x, y, w, h } = slotForStyle(style, page.template, cell)
        return { x, y, w, h }
      }
      return {
        template: page.template,
        span: BOOK_TEMPLATES[page.template].span,
        chapter: page.chapter ?? null,
        photos,
        circled: page.circled ?? [],
        sheet:
          page.template === 'contactSheet' && chapter !== undefined
            ? {
                plate: texts.plate(chapter.index + 1),
                views: texts.views(page.slots.length, chapter.photoCount),
                hours: chapterSubtitleWith(chapter, timeZone, language, input.host).split(' · ')[0]!,
              }
            : null,
        empties:
          cells === null
            ? []
            : cells.flatMap((cell, at) =>
                cell.kind === 'empty' ? [{ ...boxOf(at), number: cell.number }] : [],
              ),
        stickerRange:
          cells === null || cells.length === 0
            ? null
            : texts.numbersRange(
                String(cells[0]!.number).padStart(3, '0'),
                String(cells[cells.length - 1]!.number).padStart(3, '0'),
              ),
        slots: page.slots.map((_, index) => {
          const slot = slotForStyle(style, page.template, cellOf(index))
          const { x, y, w, h } = slot
          return {
            x,
            y,
            w,
            h,
            contain: isContained(style, page.template, slot),
            hero: slot.role === 'hero',
            focal: input.host?.focal[photos[index]!.id] ?? null,
            caption: captionPlace(
              style.id,
              {
                template: page.template,
                w: (w / 100) * PAGE_PT * BOOK_TEMPLATES[page.template].span,
                h: (h / 100) * PAGE_PT,
                hero: slot.role === 'hero',
              },
              photos[index]!.caption !== null,
            ),
          }
        }),
        boxes: BOOK_TEMPLATES[page.template].texts.map(({ x, y, w, h }) => ({ x, y, w, h })),
        messages: (page.messageIds ?? []).map((id) => {
          const entry = entryById.get(id)!
          return { text: pdfSafeText(entry.text.value, 500), author: nameOf(entry.guestId) }
        }),
        firstMessages: first,
        dedication: page.template === 'dedication' ? (input.host?.dedication ?? null) : null,
        textPage:
          page.template === 'textPage' ? (input.host?.textPages[page.id ?? ''] ?? null) : null,
      }
    })

    // A plan of a non-empty album always has a photograph, hence a cover.
    const coverId = pickCoverPhoto(plan)!
    const thanked = plan.photographers.slice(0, MAX_THANKED).flatMap((p) => {
      const name = nameOf(p.guestId)
      return name === null ? [] : [{ name, photoCount: p.photoCount }]
    })
    const closingNotes = [
      videosNoteFor(videos, language),
      voices === 0 ? null : texts.voicesNotIncluded(voices),
      plan.extraMessages === 0 ? null : texts.extraMessages(plan.extraMessages),
    ].filter((note): note is string => note !== null)

    return ok({
      style: options.style,
      colours: resolveBookColours(options.style, event.settings.theme.accentHue),
      look: {
        fullBleed: style.fullBleed,
        polaroid: style.mount === 'polaroid',
        mount: style.mount,
        cover: style.cover,
        captionStyle: style.captionStyle,
        chapterOpener: style.chapterOpener,
        completionPage: style.completionPage,
        minBodySize: style.minBodySize,
      },
      language,
      cover: {
        title: pdfSafeText(options.title, 80),
        subtitle:
          options.subtitle === ''
            ? formatLongDate((event.startsAt ?? rows[0]!.createdAt).getTime(), timeZone, language)
            : pdfSafeText(options.subtitle, 80),
        photo: previewPhoto(coverId),
      },
      pages,
      pageCount: pageCountOf(plan.pages) + 2,
      photoCount: plan.selectedCount,
      albumPhotos: rows.length,
      chapters: plan.chapters.map((chapter) => ({
        index: chapter.index,
        numeral: chapterNumeral(chapter.index),
        title: chapterTitleWith(chapter, language, input.host),
        subtitle: chapterSubtitleWith(chapter, timeZone, language, input.host),
        firstPage: chapter.firstPage,
        series: texts.series(chapter.index + 1),
        stickers: texts.stickersIn(chapter.photoCount),
        brief: style.columns ? chapterBrief(plan, chapter.index, timeZone, language) : [],
      })),
      contents: contentsEntries(plan, language, input.host),
      stats: {
        photos: plan.counts.photos,
        photographers: plan.counts.photographers,
        hearts: plan.counts.hearts,
        messages: plan.includedMessages,
      },
      texts: {
        contents: texts.contents,
        statsTitle: texts.statsTitle,
        statPhotos: texts.statPhotos,
        statPhotographers: texts.statPhotographers,
        statHearts: texts.statHearts,
        statMessages: texts.statMessages,
        favourites: texts.favourites,
        guestbook: texts.guestbook,
        createdWith: texts.createdWith,
        circledNote: texts.circledNote,
        emptyCase: texts.emptyCase,
        collectionComplete: texts.collectionComplete,
      },
      gazette: style.columns
        ? {
            name: texts.gazette.name,
            issue: texts.gazette.issue,
            edition: texts.gazette.edition,
            photos: texts.photoCount(plan.counts.photos),
            guests: texts.gazette.guests(plan.counts.photographers),
            editions: editionsLine(plan, timeZone, language),
            front: texts.gazette.front,
            standfirst: standfirst(plan, language),
            inIssue: texts.gazette.inIssue,
            letters: texts.gazette.letters,
            lettersCount: `${plan.includedMessages.toLocaleString(language)} ${texts.statMessages}`,
            classifieds: texts.gazette.classifieds,
            ads: texts.gazette.ads,
            ours: texts.gazette.ours,
            made: texts.gazette.made,
            circulation: texts.gazette.circulation,
            signoff: texts.gazette.signoff,
          }
        : null,
      riso:
        style.mount === 'duotone'
          ? (() => {
              const inks = risoInks(
                resolveBookColours(options.style, event.settings.theme.accentHue).accent,
                style.paper,
              )
              return {
                thanks: texts.riso.thanks,
                bye: texts.riso.bye,
                proof: texts.riso.proof,
                light: inks.light,
                shadow: inks.shadow,
                overlap: inks.overlap,
              }
            })()
          : null,
      completion: {
        kept: plan.selectedCount,
        total:
          plan.selectedCount +
          plan.pages.reduce((sum, page) => sum + (page.empties?.length ?? 0), 0),
        holes: plan.pages.some((page) => page.empties !== undefined),
      },
      thanks: {
        heading:
          input.host?.thanksTitle ??
          (thanked.length > 0
            ? texts.thanksTo(plan.photographers.length)
            : texts.thanksAnonymous(plan.photographers.length)),
        names: thanked,
      },
      closingNotes,
      endNote:
        input.host?.endNote == null
          ? null
          : { text: input.host.endNote, box: percentOf(hostBoxMm(options.style, 'endNote')) },
    })
  }
