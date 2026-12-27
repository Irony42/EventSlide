import type { GuestbookEntryId, GuestId, PhotoId } from '../shared/ids'
import { zoomOf } from './bookFocal'
import { proofDigest, proofKey, repairDraft } from './bookEditPlan'
import type { BookDraft, BookFacts, MessageFact, PhotoFact } from './bookDraft'
import { idOf } from './bookDraft'
import { captionLayout } from './bookCaptionLayout'
import type { PlanPage } from './bookPlan'
import { heroSlotOf, isHeroTemplate } from './bookHeroPage'
import { printedChapterTextsOf } from './bookHostTexts'
import { hostTextsLosingLetters } from './bookHostLetters'
import { resolveStyleDef } from './bookStyleResolve'
import { dropsEmoji, dropsLetters } from './pdfSafeText'
import { planForPrint, printSourceFor } from './bookPrint'
import { printPresetOf } from './bookPrintPresets'
import { isContained, slotBoxMm, slotForStyle } from './bookSlots'
import { BOOK_STYLE_DEFS } from './bookStyles'
import { BOOK_TEMPLATES, pageCountOf } from './bookTemplates'

/** Spec 47, 4.7: the proof. Pure: the measure of the texts comes in as `fits`. */

/** Under this resolution at its place, a photograph does not print well enough to be sent to the printer. */
export const BOOK_DPI_BLOCK = 150
/** Under this, on one page or less, the host is told. From 200 on, a photograph is sharp enough there. */
export const BOOK_DPI_WARN = 200
/** The longest side of the `display` rendition a screen book is drawn from. The printer's version is drawn from the original (spec 48, A1). */
export const DISPLAY_LONG_SIDE = 2560

export type TextFit = 'ok' | 'smaller' | 'overflow'

/**
 * What the measurer said of the texts: the host's texts by name (`title`, `subtitle`, `back`, `thanksTitle`, `endNote`,
 * `dedication`, `dedicationSignature`, `textPageTitle:<id>`, `chapter:<i>:title`, `chapter:<i>:subtitle`,
 * `textPage:<id>`) and the guests' captions by photograph, each
 * at the place it is drawn. A missing entry is a text that fits.
 */
export interface BookFits {
  readonly texts: Readonly<Record<string, TextFit>>
  readonly captions: Readonly<Record<string, TextFit>>
}

export interface BookProofItem {
  /** Stable: the kind and the ids, so a point that changes is a new point and loses its "leave as is". */
  readonly key: string
  readonly kind: string
  readonly pageId?: string | undefined
  readonly photoIds?: readonly PhotoId[] | undefined
  readonly textKey?: string | undefined
  /** How many, for the points that count (messages out of the book, new photographs, good checks). */
  readonly count?: number | undefined
  /** The resolution, for a photograph that is short of it. */
  readonly dpi?: number | undefined
}

export interface BookProof {
  /** Red: to correct before the book is validated. */
  readonly block: readonly BookProofItem[]
  /** Yellow: to look at, that the host may leave as it is. */
  readonly check: readonly BookProofItem[]
  /** Yellow points the host left as they are. */
  readonly acked: readonly BookProofItem[]
  /** Good checks, to count. */
  readonly ok: readonly BookProofItem[]
  /** Said, with no level. */
  readonly info: readonly BookProofItem[]
}

const MM_PER_INCH = 25.4

/**
 * 150 dpi is the least that prints. On one page or less (`span` 1), held at arm's length, a photograph warns up to 199 and is
 * sharp from 200. Across two pages (`span` 2: the double page, the wide openings) 420 mm are looked at from farther away,
 * so what prints at all is sharp: a guest's phone sends 2560 px at most, about 155 dpi there, and at 200 no photograph of
 * theirs would ever run across. The composition reads this too (`sharpAt`): the book never chooses what the proof warns about.
 */
export const resolutionLevel = (dpi: number, span: 1 | 2): 'block' | 'warn' | 'sharp' => {
  if (dpi < BOOK_DPI_BLOCK) return 'block'
  return span === 1 && dpi < BOOK_DPI_WARN ? 'warn' : 'sharp'
}

/**
 * The resolution of a photograph at its place: the pixels it is drawn from over the inches it covers. `display` is capped
 * at `DISPLAY_LONG_SIDE`; `original` (the printer's version) is not, so its own pixels count.
 */
export const dpiAt = (
  photo: { readonly width: number; readonly height: number },
  boxMm: { readonly w: number; readonly h: number },
  contained: boolean,
  source: 'display' | 'original',
): number => {
  const scale =
    source === 'original' ? 1 : Math.min(1, DISPLAY_LONG_SIDE / Math.max(photo.width, photo.height))
  const [w, h] = [photo.width * scale, photo.height * scale]
  const mmPerPixel = contained
    ? Math.min(boxMm.w / w, boxMm.h / h)
    : Math.max(boxMm.w / w, boxMm.h / h)
  return MM_PER_INCH / mmPerPixel
}

/** The photographs on pages that carry one place each (not the contact sheet's frames nor the favourites' copies). */
const placements = (pages: readonly PlanPage[]) =>
  pages.flatMap((page) =>
    page.template === 'favourites' ||
    page.template === 'contactSheet' ||
    page.template === 'missionOpen' ||
    page.template === 'missionSheet'
      ? []
      : page.slots.map((slot, index) => ({ page, slot: index, photoId: slot.photoId })),
  )

/**
 * The proof of a draft (4.7). `block` stops the validation, `check` may be left as it is (`acks`), `ok` counts what is good.
 * The resolution counts for the printer's version only, on the printer's plan.
 */
export const proofBook = (stored: BookDraft, facts: BookFacts, fits: BookFits): BookProof => {
  // Fail closed: the proof reads the draft as repaired against what is published now.
  const draft = repairDraft(stored, facts)
  const { options, plan, edits } = draft
  const style = BOOK_STYLE_DEFS[options.style]
  const block: BookProofItem[] = []
  const check: BookProofItem[] = []
  const info: BookProofItem[] = []
  let sharp = 0

  // Resolution, on the plan the printer gets.
  let pages = plan.pages
  if (options.printVersion) {
    const sizes = new Map([...facts.photos].map(([id, fact]) => [id as string, fact]))
    const printed = planForPrint(plan.pages, options.style, sizes, printPresetOf(options))
    if (printed.kind === 'ready') pages = printed.pages
    else {
      check.push({
        key: proofKey('printPages', [String(printed.pageCount)]),
        kind: 'printTooLong',
        count: printed.pageCount,
      })
    }
  }
  const seen = new Map<PhotoId, { dpi: number; span: 1 | 2; pageId: string }>()
  for (const { page, slot, photoId } of placements(pages)) {
    const fact = facts.photos.get(photoId)!
    // Spec 53, P12: a whole page's box follows the photograph's shape.
    const place = isHeroTemplate(page.template)
      ? heroSlotOf(page.template, fact, false)
      : slotForStyle(style, page.template, slot)
    const boxMm = slotBoxMm(page.template, place)
    const contained = isContained(style, page.template, place)
    // A zoomed crop prints a part of the photograph: 1/zoom of its pixels across the same box. A cropped photograph is the
    // region the host framed for the box's shape, contained or not: that region fills the box like a cover, so it counts as one.
    const focal = edits.focal[photoId]
    // The printer's rendition at that place: the original for a big box, `display` for a small one (`printSourceFor`).
    const dpi =
      dpiAt(
        fact,
        boxMm,
        contained && focal === undefined,
        options.printVersion ? printSourceFor(boxMm) : 'display',
      ) / (focal === undefined ? 1 : zoomOf(focal))
    // A photograph is on one page only (invariant `photo.twice`), so there is nothing to compare.
    seen.set(photoId, { dpi, span: BOOK_TEMPLATES[page.template].span, pageId: idOf(page) })
  }
  if (options.printVersion) {
    for (const [photoId, { dpi, span, pageId }] of seen) {
      const dpiRounded = Math.round(dpi)
      const level = resolutionLevel(dpi, span)
      if (level === 'block') {
        block.push({
          key: proofKey('dpiBlock', [photoId]),
          kind: 'dpiBlock',
          pageId,
          photoIds: [photoId],
          dpi: dpiRounded,
        })
      } else if (level === 'warn') {
        check.push({
          key: proofKey('dpiWarn', [photoId]),
          kind: 'dpiWarn',
          pageId,
          photoIds: [photoId],
          dpi: dpiRounded,
        })
      } else sharp += 1
    }
  } else sharp = seen.size

  // The cover the host chose decides what is printed, as in the editor.
  const printed = printedChapterTextsOf(plan, resolveStyleDef(options.style, options))
  // The host's own texts: one that does not fit its box at the floor size blocks.
  const hostTexts = new Set<string>([
    ...Object.keys(edits.texts),
    ...(edits.dedication === null ? [] : ['dedication']),
    ...(edits.dedication === null || edits.dedication.signature === ''
      ? []
      : ['dedicationSignature']),
    // A chapter text the book prints nowhere is not offered to the host, so it never blocks.
    ...Object.entries(edits.chapters).flatMap(([index, texts]) =>
      Object.keys(texts)
        .filter((field) => printed[Number(index)]?.[field as 'title' | 'subtitle'] === true)
        .map((field) => `chapter:${index}:${field}`),
    ),
    ...edits.textPages.flatMap((textPage) => [
      `textPage:${textPage.id}`,
      ...(textPage.title === '' ? [] : [`textPageTitle:${textPage.id}`]),
    ]),
  ])
  const overflowing = [...hostTexts].filter((name) => fits.texts[name] === 'overflow')
  for (const name of overflowing) {
    block.push({ key: proofKey('textOverflow', [name]), kind: 'textOverflow', textKey: name })
  }
  for (const textPage of edits.textPages) {
    if (textPage.text.trim() === '') {
      block.push({
        key: proofKey('textPageEmpty', [textPage.id]),
        kind: 'textPageEmpty',
        pageId: textPage.id,
      })
    }
  }

  // Captions: one that has no box at its place, or that does not fit, is not printed.
  for (const { page, slot, photoId } of placements(plan.pages)) {
    const caption = edits.captions[photoId]
    const has =
      caption === undefined ? facts.photos.get(photoId)!.hasCaption : caption.mode === 'own'
    if (!has) continue
    if (captionLayout(options.style, page.template, slot, true).caption === null) {
      check.push({
        key: proofKey('captionNoBox', [photoId]),
        kind: 'captionNoBox',
        pageId: idOf(page),
        photoIds: [photoId],
      })
    } else if (fits.captions[photoId] === 'overflow') {
      // A guest's caption that does not fit is a point to look at; the host's own is a text they wrote: they shorten it.
      const item = {
        key: proofKey('captionTooLong', [photoId]),
        kind: 'captionTooLong',
        pageId: idOf(page),
        photoIds: [photoId],
      }
      if (caption?.mode === 'own') block.push(item)
      else check.push(item)
    }
  }

  // What the fonts do not carry is left out of the printed words: the host is told, the words are never rewritten.
  /** The captions on a page and the messages of the plan that lose something in print, with where each is. */
  const losing = (
    captionFlag: (fact: PhotoFact) => boolean,
    messageFlag: (fact: MessageFact) => boolean,
    loses: (own: string) => boolean,
  ) => {
    const photos = new Map<PhotoId, string>()
    for (const { page, photoId } of placements(plan.pages)) {
      const caption = edits.captions[photoId]
      const lost =
        caption === undefined
          ? options.showCaptions && captionFlag(facts.photos.get(photoId)!)
          : caption.mode === 'own' && loses(caption.text)
      if (lost) photos.set(photoId, idOf(page))
    }
    const messages = plan.pages.flatMap((page) =>
      (page.messageIds ?? [])
        .filter((id) => {
          const fact = facts.messages.get(id)
          return fact !== undefined && messageFlag(fact)
        })
        .map((id) => ({ id, pageId: idOf(page) })),
    )
    return { photos, messages }
  }
  /** One point for all of them; `names` are guests, each with the first page their photograph or message is on. */
  const tell = (
    kind: 'emojiDropped' | 'lettersDropped',
    { photos, messages }: ReturnType<typeof losing>,
    names: ReadonlyMap<GuestId, string> = new Map(),
  ): void => {
    const count = photos.size + messages.length + names.size
    if (count === 0) return
    const ids = [...photos.keys(), ...messages.map((m) => m.id), ...names.keys()].sort()
    check.push({
      key: proofKey(kind, [String(count), proofDigest(ids)]),
      kind,
      count,
      pageId: [...photos.values()][0] ?? messages[0]?.pageId ?? [...names.values()][0],
      ...(photos.size === 0 ? {} : { photoIds: [...photos.keys()] }),
    })
  }
  tell(
    'emojiDropped',
    losing(
      (fact) => fact.captionLosesEmoji === true,
      (fact) => fact.losesEmoji === true,
      dropsEmoji,
    ),
  )
  const names = new Map<GuestId, string>()
  if (options.showAuthors) {
    for (const page of plan.pages) {
      const guests = [
        ...page.slots.map((slot) => facts.photos.get(slot.photoId)?.guestId),
        ...(page.messageIds ?? []).map((id) => facts.messages.get(id)?.guestId),
      ]
      for (const guest of guests) {
        if (guest == null || facts.guestsLosingLetters?.has(guest) !== true) continue
        if (!names.has(guest)) names.set(guest, idOf(page))
      }
    }
  }
  tell(
    'lettersDropped',
    losing(
      (fact) => fact.captionLosesLetters === true,
      (fact) => fact.losesLetters === true,
      dropsLetters,
    ),
    names,
  )

  // The host's own texts are told one by one: each can be found and rewritten.
  for (const { textKey, content, pageId } of hostTextsLosingLetters(draft, facts, printed)) {
    check.push({
      key: proofKey('hostLettersDropped', [textKey, proofDigest([content])]),
      kind: 'hostLettersDropped',
      textKey,
      pageId,
    })
  }

  // Words of the guest book outside the book: unticked, or past the ceiling.
  const inBook = new Set<GuestbookEntryId>(plan.pages.flatMap((page) => page.messageIds ?? []))
  const out = [...facts.messages.keys()].filter((id) => !inBook.has(id)).sort()
  if (options.includeGuestbook && out.length > 0) {
    check.push({
      key: proofKey('guestbookOut', [String(out.length), proofDigest(out)]),
      kind: 'guestbookOut',
      count: out.length,
    })
  }

  // What the book repaired itself.
  for (const notice of draft.notices) {
    check.push({ key: notice.key, kind: notice.kind, pageId: notice.pageId })
  }

  // New photographs since the draft was composed: said, not judged.
  const placed = new Set<PhotoId>(
    plan.pages.flatMap((page) => page.slots.map((slot) => slot.photoId)),
  )
  const removed = new Set<PhotoId>(edits.removedPhotos)
  const since = draft.composedAt?.getTime() ?? Infinity
  const fresh = [...facts.photos].filter(
    ([id, fact]) => !placed.has(id) && !removed.has(id) && fact.createdAt.getTime() > since,
  )
  if (fresh.length > 0) info.push({ key: 'newPhotos', kind: 'newPhotos', count: fresh.length })

  const acked = new Set(draft.acks)
  const ok: BookProofItem[] = []
  if (sharp > 0) ok.push({ key: 'ok:sharp', kind: 'sharp', count: sharp })
  if (overflowing.length === 0)
    ok.push({ key: 'ok:texts', kind: 'textsFit', count: hostTexts.size })
  if (pageCountOf(plan.pages) % 2 === 0) ok.push({ key: 'ok:parity', kind: 'parity', count: 1 })
  if (edits.coverPhoto !== null) ok.push({ key: 'ok:cover', kind: 'cover', count: 1 })
  return {
    block,
    check: check.filter((item) => !acked.has(item.key)),
    acked: check.filter((item) => acked.has(item.key)),
    ok,
    info,
  }
}
