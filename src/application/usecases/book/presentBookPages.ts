import type { PlanPage } from '../../../domain/book/bookPlan'
import { closingPageOf, closingPhotoOf } from '../../../domain/book/bookClosing'
import {
  layoutThanks,
  THANKS_HEADING,
  thankedItems,
  thanksSpecOf,
} from '../../../domain/book/bookThanks'
import { folioEntriesOf, folioOf, folioSideOf } from '../../../domain/book/bookFolio'
import { bookDayOf, type DayPage } from '../../../domain/book/bookDay'
import { chapterSubtitleText, programmeWordsOf } from '../../../domain/book/bookChapters'
import { usedFocal } from '../../../domain/book/bookFocal'
import type { AutoFocal } from '../../../domain/photos/autoFocal'
import type { ProgrammeLabels } from '../../../domain/book/bookProgramme'
import {
  chapterSubtitleWith,
  chapterTitleWith,
  dedicationOf,
  effectiveCoverTexts,
  focalOf,
  hostTextsOf,
  textPageOf,
} from '../../../domain/book/bookHostTexts'
import { heroLayoutOf, heroSlotOf, isHeroTemplate } from '../../../domain/book/bookHeroPage'
import { mosaicCells, resolveEndpapers, type Endpapers } from '../../../domain/book/bookEndpapers'
import { hostBoxMm, type BoxMm } from '../../../domain/book/bookTextBoxes'
import {
  composeLead,
  leadAspect,
  leadSources,
  quotedOnFacing,
  type Lead,
} from '../../../domain/book/bookGazetteLead'
import { chapterBrief, editionsLine, standfirst } from '../../../domain/book/bookGazette'
import { kraftTone } from '../../../domain/book/bookKraft'
import {
  guestbookLayoutOf,
  guestbookObjectOf,
  guestbookPlacesFor,
} from '../../../domain/book/bookGuestbook'
import {
  layoutPlainMessages,
  layoutPlainQuote,
  sharedFirstLine,
} from '../../../domain/book/bookGuestbookPlain'
import { risoInks } from '../../../domain/book/bookRiso'
import { curveViewOf } from '../../../domain/book/bookCurve'
import {
  curveLayout,
  curvePalette,
  firstSlotOf,
  hourFootOf,
} from '../../../domain/book/bookCurveLayout'
import { chapterNumeral, contentsEntries } from '../../../domain/book/bookContents'
import { pickCoverPhoto } from '../../../domain/book/bookCover'
import { backCoverLayoutOf, frontCoverLayoutOf } from '../../../domain/book/bookCoverDesign'
import { coverPhotosOf } from '../../../domain/book/bookCoverPhotos'
import { messagePhotoOf } from '../../../domain/book/bookMessagePhoto'
import { emptyEdits, type BookEdits } from '../../../domain/book/bookDraft'
import type { BookPhoto } from '../../../domain/book/bookInput'
import type { BookOptionsV2 } from '../../../domain/book/bookOptionsV2'
import { bookNumbers, stickerCellsOf, type BookPlan } from '../../../domain/book/bookPlan'
import { yearOf, chapterHourOf } from '../../../domain/book/bookTypedTexts'
import { resolveStyleDef } from '../../../domain/book/bookStyleResolve'
import { BOOK_STYLE_DEFS, resolveBookColours } from '../../../domain/book/bookStyles'
import {
  captionPlace,
  GEL_PEN,
  PAGE_PT,
  printsNamesOnly,
} from '../../../domain/book/bookCaptionLayout'
import type { CaptionPlace } from '../../../domain/book/bookCaptionLayout'
import { keepPunctuationWithWord } from '../../../domain/book/bookPunctuation'
import {
  creditedPairs,
  openingCredit,
  openingLayout,
  openingMetaLines,
  opensLarge,
} from '../../../domain/book/bookOpening'
import {
  creditLineOf,
  layoutUnderGrid,
  writesUnderGrid,
} from '../../../domain/book/bookGridCaption'
import { holdsWhole, isContained, slotForStyle } from '../../../domain/book/bookSlots'
import {
  MISSION_OPEN,
  MISSION_SHEET,
  missionCells as cellsOfMissionSheet,
  missionHeadSlot,
} from '../../../domain/book/bookMissions'
import { MISSION_TEXTS, missionCountsOf } from '../../../domain/book/bookMissionTexts'
import { BOOK_TEMPLATES, pageCountOf } from '../../../domain/book/bookTemplates'
import { BOOK_TEXTS, videosNoteFor } from '../../../domain/book/bookTexts'
import { formatClock, formatLongDate, localParts } from '../../../domain/book/bookTime'
import { pdfSafeText } from '../../../domain/book/pdfSafeText'
import { DisplayName } from '../../../domain/guests/displayName'
import { Caption } from '../../../domain/photos/caption'
import type { GuestbookEntryId, GuestId, MissionId, PhotoId } from '../../../domain/shared/ids'
import type { BookTextMeasurer } from '../../ports/bookTextMeasurer'
import { measureBookFits } from './bookFits'
import { plainMeasureOf } from './bookPlainMeasure'
import type {
  BookPreview,
  BookPreviewClosing,
  BookPreviewCoverPhoto,
  BookPreviewDay,
  BookPreviewPage,
  BookPreviewPhoto,
  BookTextOrigin,
  PreviewBox,
} from './bookPreviewModel'

/** The photographers listed on the thanks page of a preview: more are cut, the PDF fits them all. */
export const MAX_THANKED = 300

/** The words the preview shows are cut by the same rules the PDF applies (`pdfSafeText`); empty ones are no words. */
export const textOrNull = (text: string | null, maxLength: number): string | null => {
  if (text === null) return null
  const safe = pdfSafeText(text, maxLength)
  return safe === '' ? null : safe
}

/** What is published about the book's photographs and messages now, and the album's own figures (spec 47, 5). */
export interface BookPresentFacts {
  readonly options: BookOptionsV2
  /** The published photographs the plan draws from (clips left out), with the figures the plan was composed from. */
  readonly rows: readonly BookPhoto[]
  /** The guests' captions as written, by photograph. */
  readonly captions: ReadonlyMap<PhotoId, string | null>
  /** The guest-book entries the plan can place. */
  readonly messages: ReadonlyMap<
    GuestbookEntryId,
    { readonly text: string; readonly guestId: GuestId | null }
  >
  readonly videos: number
  readonly voices: number
  /** The start of the event, for the date under an empty subtitle. */
  readonly startsAt: Date | null
  readonly accentHue: number
  /** The book's own seed (the event's id): the marbled paper and the mosaic's order are drawn from it. */
  readonly bookSeed: string
  /** The invitation's programme (spec 47, PR 6): the labels a chapter's title and place come from. Empty when it has none. */
  readonly programme: ProgrammeLabels
  /** Spec 53, P2: the stored point of interest of the photographs that have one. */
  readonly autoFocals: ReadonlyMap<PhotoId, AutoFocal>
}

/**
 * The words read for the plan (guest names, mission prompts), and the host's edits when the book is a draft. Guest
 * words are shown as they are: this function never writes them.
 */
export interface BookPresentTexts {
  /** Empty when names are off: every answer is then `null`. */
  readonly names: ReadonlyMap<GuestId, string>
  /** The prompts of the missions the plan's photographs answer, already made safe. */
  readonly prompts: ReadonlyMap<MissionId, string>
  readonly edits: BookEdits | null
}

/**
 * Spec 47, 5: the presentation of a plan, apart from its composition and its reads, so the live preview and a draft
 * both come out of one function. Pure but for the measurer (injected: it is the one `drawText` uses).
 */
export const presentBookPages = (
  plan: BookPlan,
  facts: BookPresentFacts,
  words: BookPresentTexts,
  measurer: BookTextMeasurer,
): BookPreview => {
  const { options, rows } = facts
  const { language, timeZone } = options
  const { names } = words
  const edits = words.edits ?? emptyEdits()
  // The host's words, already `pdfSafeText` (an automatic book has none): one source for every text (spec 47, 4.2).
  const host = hostTextsOf(edits)
  const metaOf = new Map(rows.map((row) => [row.id, row]))
  const entryById = facts.messages
  const promptOfMission = words.prompts
  const videos = facts.videos
  const voices = facts.voices
  const texts = BOOK_TEXTS[language]
  const style = resolveStyleDef(options.style, options)
  const base = BOOK_STYLE_DEFS[options.style]
  // The words of La Gazette and Riso's inks ride along when the host chose one of their covers or openers on another style.
  const wantsGazette =
    base.columns || style.cover === 'masthead' || style.chapterOpener === 'bandeau'
  const wantsRiso =
    base.mount === 'duotone' || style.cover === 'duotone' || style.chapterOpener === 'flat'
  const guestbookObject = guestbookObjectOf(options.style, options.guestbook)
  const guestbookLayout = guestbookLayoutOf(guestbookObject)
  const plainMeasure = plainMeasureOf(measurer, options.style)
  // Nobody is asked for when names are off, so the table is empty and every answer is `null`.
  const nameOf = (guestId: GuestId | null): string | null =>
    guestId === null ? null : textOrNull(names.get(guestId) ?? null, DisplayName.maxLength)

  // The host's own caption replaces the guest's, and "hidden" removes it; a guest's caption is shown as written.
  const captionOf = (id: PhotoId): string | null => {
    const edit = edits.captions[id]
    if (edit !== undefined) {
      return edit.mode === 'hidden' ? null : textOrNull(edit.text, Caption.maxLength)
    }
    return options.showCaptions
      ? textOrNull(facts.captions.get(id) ?? null, Caption.maxLength)
      : null
  }

  const numbers = bookNumbers(plan, rows)
  const previewPhoto = (id: PhotoId): BookPreviewPhoto => {
    const row = metaOf.get(id)!
    const author = nameOf(row.guestId)
    const mission = row.missionId === null ? null : (promptOfMission.get(row.missionId) ?? null)
    const parts = localParts(row.createdAt.getTime(), timeZone)
    const time = formatClock(parts.hour, parts.minute, language)
    return {
      id,
      width: row.width,
      height: row.height,
      caption: captionOf(id),
      guestCaption: textOrNull(facts.captions.get(id) ?? null, Caption.maxLength),
      author,
      ...(style.mount === 'polaroid' && author !== null
        ? { nameAdvances: measurer.authorAdvances(options.style, author) }
        : {}),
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

  // Spec 53, P2 and P11: the covers crop their other photographs on the points the PDF does.
  const croppedPhoto = (id: PhotoId): BookPreviewCoverPhoto => ({
    ...previewPhoto(id),
    focal: focalOf(host, id),
    autoFocal: usedFocal(null, facts.autoFocals.get(id), false),
  })

  // Spec 49: the endpapers, from the published photographs the book may show (the host's removals are out of it).
  const removedByHost = new Set<PhotoId>(edits.removedPhotos)
  const coverPhoto = pickCoverPhoto(plan)!
  const endpapers: Endpapers | null = resolveEndpapers(
    options.endpapers,
    options.style,
    resolveBookColours(options.style, facts.accentHue),
    rows.filter((row) => !removedByHost.has(row.id)),
    facts.bookSeed,
    coverPhoto,
  )
  // Spec 53, P14: La Gazette's opening page: its layout and the words its columns carry.
  const leadOf = (page: PlanPage): Lead | null => {
    if (page.template !== 'chapter' || style.chapterOpener !== 'bandeau') return null
    const words = leadSources(plan, options.style, page.chapter!).flatMap((source) => {
      if (source.kind === 'message') {
        // As the guest book's own page: every message of the plan was read.
        const entry = entryById.get(source.messageId)!
        return [{ text: pdfSafeText(entry.text, 500), author: nameOf(entry.guestId) }]
      }
      const text = captionOf(source.photoId)
      return text === null
        ? []
        : [{ text, author: nameOf(metaOf.get(source.photoId)!.guestId), photoId: source.photoId }]
    })
    const slot = page.slots[0]
    return composeLead(
      leadAspect(page, metaOf),
      slot === undefined ? null : captionOf(slot.photoId),
      words,
      (request) =>
        measurer.measure({
          style: options.style,
          ...request,
          height: Number.MAX_SAFE_INTEGER,
          floor: request.size,
        }).height,
    )
  }
  // A whole page prints the caption and the first name, nothing else under them.
  const hasWords = (photo: BookPreviewPhoto): boolean =>
    photo.caption !== null || photo.author !== null
  // Spec 53, P9: a caption of Album noir longer than its box takes the room it needs, as the print gives it.
  const penRoom = (typed: string | null, width: number, place: CaptionPlace): CaptionPlace => {
    if (typed === null || place.credit !== 'pen' || place.box === null) return place
    // The lines of the text as it is drawn, as the PDF measures them.
    const text = keepPunctuationWithWord(typed)
    const pen = width >= 0.5 * PAGE_PT ? GEL_PEN.large : GEL_PEN.small
    const { height } = measurer.measure({
      style: options.style,
      role: 'caption',
      text,
      width,
      height: place.box.h,
      size: pen.size,
      floor: pen.floor,
    })
    return { ...place, box: { ...place.box, h: Math.max(place.box.h, height) } }
  }
  let leafSeen = 0
  let messagesSeen = false
  // Spec 53, P6: the foot of each page, as the PDF prints it.
  const folios = folioEntriesOf(plan, language, host, facts.programme)
  // Spec 53, P10: the two pages of the day, from the same function and the same photographs as the PDF's.
  const day = bookDayOf({
    plan,
    style,
    language,
    timeZone,
    host,
    programme: facts.programme,
    moments: Object.fromEntries(
      rows.map((row) => [
        row.id,
        { at: row.createdAt.getTime(), width: row.width, height: row.height },
      ]),
    ),
    coverId: pickCoverPhoto(plan),
    lineSize: ({ width, ...line }) => {
      const measured = measurer.measure({
        style: options.style,
        ...line,
        width: (width / 100) * PAGE_PT,
        height: Number.MAX_SAFE_INTEGER,
        noBreak: true,
      })
      return measured.fit === 'overflow' ? null : measured.size
    },
  })
  const dayPhotoOf = (id: PhotoId) => {
    const row = metaOf.get(id)!
    return {
      id,
      width: row.width,
      height: row.height,
      focal: focalOf(host, id),
      autoFocal: usedFocal(null, facts.autoFocals.get(id), false),
    }
  }
  const dayViewOf = (laid: DayPage): BookPreviewDay => ({
    texts: laid.texts,
    rules: laid.rules,
    tiles: laid.tiles.map((tile) => ({ box: tile.box, photo: dayPhotoOf(tile.photoId) })),
    photo: laid.photo === null ? null : dayPhotoOf(laid.photo),
  })
  // Spec 53, P18: each large opening with the whole page it faces, whose name may then be written at the opening's foot.
  const credited = creditedPairs(plan.pages, style)
  const facedPages = new Set(credited.values())
  const creditedName = (planAt: number): boolean =>
    facedPages.has(planAt) && captionOf(plan.pages[planAt]!.slots[0]!.photoId) === null
  // Spec 53: the captions La Gazette's columns quote from the facing page are not printed there a second time.
  const quotedAt = new Map<number, ReadonlySet<PhotoId>>()
  const pages: BookPreviewPage[] = plan.pages.map((page, planAt) => {
    const dayView =
      day === null || (page.template !== 'contents' && page.template !== 'stats')
        ? null
        : // `bookDayOf` lays a figures page out whenever the plan has one.
          dayViewOf(day[page.template]!)
    const isMessages = page.template === 'messages'
    const first = isMessages && !messagesSeen
    if (isMessages) messagesSeen = true
    // A page of stickers puts each photograph in the cell its number gives it, and leaves the empty cases their own.
    const cells = page.template === 'sticker6' ? stickerCellsOf(page, numbers.photoNumbers) : null
    const cellOf = (index: number): number =>
      cells === null
        ? index
        : cells.findIndex((cell) => cell.kind === 'photo' && cell.index === index)
    const isMission = page.template === 'missionOpen' || page.template === 'missionSheet'
    // A mission page prints no caption and no « Mission : » line under a photograph: the page says it once.
    const photos = page.slots.map((slot) => {
      const shown = previewPhoto(slot.photoId)
      const photo = quotedAt.get(planAt)?.has(slot.photoId) ? { ...shown, caption: null } : shown
      return isMission
        ? { ...photo, caption: null, guestCaption: null, mission: null, missionLabel: null }
        : photo
    })
    const missionCells =
      page.template === 'missionSheet' ? cellsOfMissionSheet(page.slots.length) : []
    const missionPrompt =
      isMission && page.missionId !== undefined
        ? (promptOfMission.get(page.missionId) ?? null)
        : null
    const missionWords = MISSION_TEXTS[language]
    const counts = missionCountsOf(plan, page.missionId)
    const mission =
      isMission && page.missionId !== undefined
        ? {
            kicker: missionWords.kicker,
            prompt: missionPrompt,
            answers: missionWords.answers(counts.total),
            others:
              page.template === 'missionSheet' && counts.others > 0
                ? missionWords.others(counts.others)
                : null,
          }
        : null
    const slotAt = (index: number) =>
      page.template === 'missionOpen'
        ? missionHeadSlot(leadAspect(page, metaOf))
        : page.template === 'missionSheet'
          ? missionCells[index]!
          : isHeroTemplate(page.template)
            ? heroSlotOf(
                page.template,
                photos[index]!,
                !creditedName(planAt) && hasWords(photos[index]!),
              )
            : slotForStyle(style, page.template, cellOf(index))
    // Spec 53, P12: the whole page's words and whether its photograph is whole, as the PDF lays them out.
    const heroOf = (): BookPreviewPage['hero'] => {
      const photo = photos[0]
      if (!isHeroTemplate(page.template) || photo === undefined) return undefined
      const { contain, caption, author } = heroLayoutOf(
        page.template,
        photo,
        !creditedName(planAt) && hasWords(photo),
      )
      return { contain, caption, author, ...(creditedName(planAt) ? { credited: true } : {}) }
    }
    const chapter = page.chapter === undefined ? undefined : plan.chapters[page.chapter]
    const lead = leadOf(page)
    if (lead !== null) quotedAt.set(planAt + 1, quotedOnFacing(plan.pages[planAt + 1], lead.words))
    // The print's own box, in percent of the page: what the editor frames and the browser crops into.
    const leadSlot =
      lead?.photo == null
        ? null
        : {
            x: (lead.photo.x / 210) * 100,
            y: (lead.photo.y / 210) * 100,
            w: (lead.photo.w / 210) * 100,
            h: (lead.photo.h / 210) * 100,
          }
    const messages = (page.messageIds ?? []).map((id) => {
      const entry = entryById.get(id)!
      return { text: pdfSafeText(entry.text, 500), author: nameOf(entry.guestId) }
    })
    // Spec 53, P7: the guest's photograph under a message alone on its page.
    const signer = messages.length === 1 ? messages[0]!.author : null
    const messagePhoto =
      isMessages && guestbookObject === 'plain' && signer !== null
        ? messagePhotoOf(entryById.get(page.messageIds![0]!)!.guestId, {
            plan,
            photos: rows,
            removed: removedByHost,
            showAuthors: options.showAuthors,
          })
        : null
    const wish =
      messagePhoto === null
        ? null
        : {
            aspect: messagePhoto.width / messagePhoto.height,
            caption: texts.messagePhoto(signer!, previewPhoto(messagePhoto.id).time),
          }
    const guestbookPlain =
      guestbookObject !== 'plain'
        ? undefined
        : isMessages
          ? layoutPlainMessages(
              options.style,
              messages,
              first ? texts.guestbook : null,
              plainMeasure,
              wish,
            )
          : page.template === 'quote' && messages[0] !== undefined
            ? layoutPlainQuote(options.style, messages[0], plainMeasure)
            : undefined
    const boxOf = (cell: number): PreviewBox => {
      const { x, y, w, h } = slotForStyle(style, page.template, cell)
      return { x, y, w, h }
    }
    const hero = heroOf()
    const openingOf = (): BookPreviewPage['opening'] => {
      if (page.template !== 'chapter' || chapter === undefined || !opensLarge(style))
        return undefined
      const facing = credited.get(planAt)
      const faced =
        facing === undefined || !creditedName(facing)
          ? null
          : previewPhoto(plan.pages[facing]!.slots[0]!.photoId)
      return {
        layout: openingLayout(style),
        meta: openingMetaLines(
          chapterSubtitleWith(chapter, timeZone, language, host, facts.programme),
        ),
        credit: faced?.author == null ? null : openingCredit(language, faced.author, faced.time),
      }
    }
    const opening = openingOf()
    const under = writesUnderGrid(style.id, page.template)
      ? layoutUnderGrid(
          page.slots.map((_, index) => slotAt(index)),
          photos.map((photo) => ({
            caption: photo.caption ?? (style.missionOverlay ? photo.missionLabel : null),
            credit: creditLineOf(photo.author, photo.time),
          })),
          plainMeasure,
        )
      : null
    return {
      ...(hero === undefined ? {} : { hero }),
      ...(opening === undefined ? {} : { opening }),
      id: page.id ?? null,
      template: page.template,
      span: BOOK_TEMPLATES[page.template].span,
      chapter: page.chapter ?? null,
      photos,
      ...(printsNamesOnly(page.template) ? { namesOnly: true } : {}),
      hourFoot:
        options.hourFooter === true
          ? hourFootOf(
              page,
              style,
              resolveBookColours(options.style, facts.accentHue),
              photos[firstSlotOf(page.slots, numbers.photoNumbers)]?.time,
              folios[planAt]!.number,
            )
          : null,
      // A photograph over the whole page carries no number.
      folio:
        dayView?.photo != null
          ? null
          : folioOf(
              page,
              folios[planAt]!,
              style,
              resolveBookColours(options.style, facts.accentHue),
              options.hourFooter === true,
            ),
      day: dayView,
      circled: page.circled ?? [],
      sheet:
        page.template === 'contactSheet' && chapter !== undefined
          ? {
              plate: texts.plate(chapter.index + 1),
              views: texts.views(page.slots.length, chapter.photoCount),
              hours: chapterSubtitleText(chapter, timeZone, language).split(' · ')[0]!,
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
        const slot = slotAt(index)
        const { x, y, w, h } = leadSlot ?? slot
        return {
          x,
          y,
          w,
          h,
          contain: leadSlot === null && isContained(style, page.template, slot),
          hero: slot.role === 'hero',
          focal: focalOf(host, page.slots[index]!.photoId),
          autoFocal: usedFocal(
            null,
            facts.autoFocals.get(page.slots[index]!.photoId),
            // The front page of La Gazette crops its print, whatever its mount.
            leadSlot === null && holdsWhole(style, page.template, slot),
          ),
          caption: penRoom(
            photos[index]!.caption,
            (w / 100) * PAGE_PT * BOOK_TEMPLATES[page.template].span,
            captionPlace(
              style.id,
              {
                template: page.template,
                w: (w / 100) * PAGE_PT * BOOK_TEMPLATES[page.template].span,
                h: (h / 100) * PAGE_PT,
                hero: slot.role === 'hero',
              },
              photos[index]!.caption !== null,
            ),
          ),
          ...(under === null ? {} : { under: under[index]! }),
        }
      }),
      boxes:
        page.template === 'missionOpen'
          ? [MISSION_OPEN.kicker, MISSION_OPEN.prompt, MISSION_OPEN.count]
          : page.template === 'missionSheet'
            ? [MISSION_SHEET.kicker, MISSION_SHEET.prompt, MISSION_SHEET.others]
            : BOOK_TEMPLATES[page.template].texts.map(({ x, y, w, h }) => ({ x, y, w, h })),
      mission,
      lead,
      messages,
      ...(guestbookPlain === undefined ? {} : { guestbookPlain }),
      ...(messagePhoto === null || guestbookPlain?.photo == null
        ? {}
        : { messagePhoto: previewPhoto(messagePhoto.id) }),
      firstMessages: first,
      ...(guestbookLayout === null || !isMessages
        ? {}
        : { guestbookPlaces: guestbookPlacesFor(guestbookLayout, page.messageIds!.length) }),
      dedication: dedicationOf(page, host),
      textPage: textPageOf(page, host),
      endpaper:
        page.template === 'endpaper' && endpapers !== null
          ? (() => {
              const leaf = leafSeen++
              return {
                leaf,
                cells:
                  endpapers.kind === 'mosaic'
                    ? mosaicCells(endpapers.tiles.length, endpapers.seed, leaf)
                    : [],
              }
            })()
          : null,
    }
  })

  // A plan of a non-empty album always has a photograph, hence a cover.
  const cover = effectiveCoverTexts(options, edits)
  const coverId = pickCoverPhoto(plan)!
  // Spec 53, P8: the last page's photograph, which the back cover leaves to it.
  const closingId = closingPhotoOf(plan, metaOf)
  const coverPhotos = coverPhotosOf(plan, style, coverId, numbers.selectionNumbers, closingId)
  const backLayout = backCoverLayoutOf(style)
  const thanked = plan.photographers.slice(0, MAX_THANKED).flatMap((p) => {
    const name = nameOf(p.guestId)
    return name === null ? [] : [name]
  })
  const thankedNames = thankedItems(
    thanked,
    Math.min(plan.photographers.length, MAX_THANKED),
    language,
  )
  const thanksSpec = thanksSpecOf(style)
  const thanksLayout = layoutThanks(thankedNames, language, thanksSpec, (text, size) =>
    measurer.bodyWidth(options.style, text, size),
  )

  const closingNotes = [
    videosNoteFor(videos, language),
    voices === 0 ? null : texts.voicesNotIncluded(voices),
    plan.extraMessages === 0 ? null : texts.extraMessages(plan.extraMessages),
  ].filter((note): note is string => note !== null)

  // Spec 53, P8: the last page, from the same function and the same words as the PDF's.
  const closingOf = (id: PhotoId): BookPreviewClosing => {
    const photo = previewPhoto(id)
    const laid = closingPageOf(style, photo, {
      goodbye: style.ours
        ? texts.gazette.signoff
        : style.mount === 'duotone'
          ? texts.riso.bye
          : null,
      endNote: host.endNote,
      endNoteRoom: hostBoxMm(options.style, 'endNote'),
      notes: closingNotes.join('\n'),
      credit: texts.ending.lastPhoto(photo.author, photo.time),
      mention: texts.createdWith,
    })
    return {
      photo,
      contain: laid.contain,
      focal: focalOf(host, id),
      // Spec 53, P2: the point the PDF crops it on when the host gave none; a photograph shown whole has none.
      autoFocal: usedFocal(null, facts.autoFocals.get(id), laid.contain),
      box: percentOf(laid.photo),
      foot: { kind: laid.foot.kind, top: (laid.foot.top / 210) * 100 },
      rows: laid.rows.map((row) => ({
        text: row.text,
        box: percentOf(row),
        role: row.role,
        size: row.size,
        floor: row.floor,
        align: row.align,
      })),
    }
  }

  const shownCaptions = new Map<PhotoId, string>()
  for (const page of plan.pages) {
    for (const slot of page.slots) {
      const caption = captionOf(slot.photoId)
      if (caption !== null) shownCaptions.set(slot.photoId, caption)
    }
  }

  // The host's own captions are measured as they are shown (made safe and cut), not as typed.
  const shownEditedCaptions = Object.fromEntries(
    Object.entries(edits.captions).map(([id, edit]) => [
      id,
      edit.mode === 'own'
        ? { mode: 'own' as const, text: shownCaptions.get(id as PhotoId) ?? '' }
        : edit,
    ]),
  )

  // Spec 53: two facing pages of messages share their first line, as the PDF draws them.
  for (const [at, left] of pages.entries()) {
    const right = pages[at + 1]
    if (folioSideOf(folios[at]!.number) !== 'left' || right === undefined) continue
    if (left.guestbookPlain === undefined || right.guestbookPlain === undefined) continue
    if (left.template !== 'messages' || right.template !== 'messages') continue
    const [a, b] = sharedFirstLine(left.guestbookPlain, right.guestbookPlain)
    pages[at] = { ...left, guestbookPlain: a }
    pages[at + 1] = { ...right, guestbookPlain: b }
  }

  // Spec 53: two facing pages of messages share their first line, as the PDF draws them.
  for (const [at, left] of pages.entries()) {
    const right = pages[at + 1]
    if (folioSideOf(folios[at]!.number) !== 'left' || right === undefined) continue
    if (left.guestbookPlain === undefined || right.guestbookPlain === undefined) continue
    if (left.template !== 'messages' || right.template !== 'messages') continue
    const [a, b] = sharedFirstLine(left.guestbookPlain, right.guestbookPlain)
    pages[at] = { ...left, guestbookPlain: a }
    pages[at + 1] = { ...right, guestbookPlain: b }
  }

  return {
    style: options.style,
    // Kraft is drawn flat on screen: the mean of the fibres the PDF tiles, not the style's lighter paper.
    colours:
      base.paperKind === 'kraft'
        ? { ...resolveBookColours(options.style, facts.accentHue), paper: kraftTone() }
        : resolveBookColours(options.style, facts.accentHue),
    look: {
      fullBleed: style.fullBleed,
      polaroid: style.mount === 'polaroid',
      mount: style.mount,
      cover: style.cover,
      captionStyle: style.captionStyle,
      chapterOpener: style.chapterOpener,
      completionPage: style.completionPage,
      heroPages: style.heroPages,
      minBodySize: style.minBodySize,
      guestbook: guestbookObject,
    },
    language,
    endpapers:
      endpapers === null
        ? null
        : {
            ...endpapers,
            tileCrops: endpapers.tiles.map((id) => {
              const row = metaOf.get(id)!
              return {
                width: row.width,
                height: row.height,
                focal: usedFocal(focalOf(host, id), facts.autoFocals.get(id), false),
              }
            }),
          },
    cover: {
      title: pdfSafeText(cover.title, 80),
      subtitle:
        cover.subtitle === ''
          ? formatLongDate((facts.startsAt ?? rows[0]!.createdAt).getTime(), timeZone, language)
          : pdfSafeText(cover.subtitle, 80),
      photo: previewPhoto(coverId),
      front: frontCoverLayoutOf(style),
      roll: coverPhotos.roll.map(croppedPhoto),
      back:
        backLayout === null || coverPhotos.back === null
          ? null
          : { photo: croppedPhoto(coverPhotos.back), layout: backLayout },
      focal: focalOf(host, coverId),
      autoFocal: usedFocal(null, facts.autoFocals.get(coverId), false),
    },
    pages,
    pageCount: pageCountOf(plan.pages),
    photoCount: plan.selectedCount,
    albumPhotos: rows.length,
    chapters: plan.chapters.map((chapter) => ({
      index: chapter.index,
      numeral: chapterNumeral(chapter.index),
      hour: chapterHourOf(chapter.startMs, timeZone),
      title: chapterTitleWith(chapter, language, host, facts.programme),
      subtitle: chapterSubtitleWith(chapter, timeZone, language, host, facts.programme),
      firstPage: chapter.firstPage,
      series: texts.series(chapter.index + 1),
      stickers: texts.stickersIn(chapter.photoCount),
      brief: wantsGazette ? chapterBrief(plan, chapter.index, timeZone, language) : [],
      // Without the programme: the PDF's grid never prints a moment's place (`drawSectionGrid`).
      gridSubtitle: wantsGazette ? chapterSubtitleWith(chapter, timeZone, language, host) : '',
    })),
    contents: contentsEntries(plan, language, host, facts.programme),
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
      cahier: {
        header: texts.typed.cahierHeader,
        name: texts.typed.cahierName,
        subject: texts.typed.cahierSubject,
        year: texts.typed.cahierYear,
        yearValue: yearOf(
          plan.chapters[0]?.startMs ?? (facts.startsAt ?? rows[0]!.createdAt).getTime(),
          timeZone,
        ),
      },
      hourSuffix: texts.typed.hourSuffix,
    },
    gazette: wantsGazette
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
    riso: wantsRiso
      ? (() => {
          const inks = risoInks(
            resolveBookColours(options.style, facts.accentHue).accent,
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
    curve: (() => {
      const view = curveViewOf(plan, timeZone, language)
      return view === null
        ? null
        : {
            ...view,
            shapes: curveLayout(view, style),
            palette: curvePalette(style, resolveBookColours(options.style, facts.accentHue)),
          }
    })(),
    hourFooter: options.hourFooter === true,
    completion: {
      kept: plan.selectedCount,
      total:
        plan.selectedCount + plan.pages.reduce((sum, page) => sum + (page.empties?.length ?? 0), 0),
      holes: plan.pages.some((page) => page.empties !== undefined),
    },
    thanks: {
      heading:
        host.thanksTitle ??
        (thanked.length > 0
          ? texts.thanksTo(plan.photographers.length)
          : texts.thanksAnonymous(plan.photographers.length)),
      headingBox: percentOf(THANKS_HEADING.box),
      names: thankedNames,
      size: thanksLayout.size,
      align: thanksSpec.align,
      lines: thanksLayout.lines.map((line) => ({ text: line.text, box: percentOf(line) })),
    },
    closingNotes,
    closing: closingId === null ? null : closingOf(closingId),
    endNote:
      host.endNote === null
        ? null
        : { text: host.endNote, box: percentOf(hostBoxMm(options.style, 'endNote')) },
    hiddenMissions: edits.hiddenMissions.flatMap((id) => {
      const prompt = promptOfMission.get(id)
      return prompt === undefined ? [] : [{ id, prompt }]
    }),
    textOrigins: textOriginsOf(edits, plan, facts.programme),
    // Measured for a draft only: the live preview stays cheap and the browser has no use for its verdicts.
    fits:
      words.edits === null
        ? { texts: {}, captions: {} }
        : measureBookFits(
            { options, plan, edits: { ...edits, captions: shownEditedCaptions } },
            shownCaptions,
            measurer,
          ),
  }
}

/** A box in millimetres of the cut page, in percent of it. */
const percentOf = (box: BoxMm): PreviewBox => ({
  x: (box.x / 210) * 100,
  y: (box.y / 210) * 100,
  w: (box.w / 210) * 100,
  h: (box.h / 210) * 100,
})

/**
 * Every text the host wrote is `host`; a chapter title taken from the invitation's programme is `programme` (the host's
 * own title wins over it); the others are the book's own.
 */
const textOriginsOf = (
  edits: BookEdits,
  plan: BookPlan,
  programme: ProgrammeLabels,
): Record<string, BookTextOrigin> => {
  const origins: Record<string, BookTextOrigin> = {}
  for (const chapter of plan.chapters) {
    if (programmeWordsOf(chapter, programme) !== undefined) {
      origins[`chapter:${chapter.index}:title`] = 'programme'
    }
  }
  for (const key of Object.keys(edits.texts)) origins[key] = 'host'
  if (edits.dedication !== null) origins['dedication'] = 'host'
  for (const [index, fields] of Object.entries(edits.chapters)) {
    for (const field of Object.keys(fields)) origins[`chapter:${index}:${field}`] = 'host'
  }
  for (const page of edits.textPages) origins[`textPage:${page.id}`] = 'host'
  return origins
}
