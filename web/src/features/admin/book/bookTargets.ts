import type { BookPreviewDto, BookPreviewPageDto } from '../../../lib/api/dto'
import { textKeysOfSheet } from './bookEditorModel'
import { containBox, drawnBox, framedAspect } from './bookGeometry'
import type { Sheet } from './bookSpreads'

/**
 * What can be chosen on one face of the preview, and where it is drawn (spec 53, P16), in percent of the face. The
 * workshop opens the editor from it and the editor selects a photograph from it. A face with nothing here offers
 * nothing: no button, no hand cursor.
 */

export interface Box {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

export interface PhotoArea {
  readonly id: string
  /** The guest's first name, or the byline of a photograph nobody signed. */
  readonly name: string
  readonly box: Box
  /** The slot it fills on this page, `null` for a photograph this page repeats (the timeline, the last page). */
  readonly slot: number | null
}

type Named = { readonly id: string; readonly author: string | null; readonly byline: string }

const areaOf = (photo: Named, box: Box, slot: number | null): PhotoArea => ({
  id: photo.id,
  name: photo.author ?? photo.byline,
  box: { x: box.x, y: box.y, w: box.w, h: box.h },
  slot,
})

export interface TextArea {
  readonly textKey: string
  readonly box: Box
}

export interface SheetTargets {
  /** What the rest of the face opens: the cover's settings, a text, or nothing. */
  readonly whole:
    { readonly kind: 'cover' } | { readonly kind: 'text'; readonly textKey: string } | null
  readonly photos: readonly PhotoArea[]
  /** Texts drawn on or between the photographs, over their buttons. */
  readonly texts: readonly TextArea[]
}

/** Pages that repeat photographs found elsewhere, or that an option made: nothing on them is the host's to open. */
const NOT_OPENABLE: ReadonlySet<string> = new Set([
  'favourites',
  'contactSheet',
  'timeline',
  'endpaper',
])

const WHOLE: Box = { x: 0, y: 0, w: 100, h: 100 }
/** The words under a photograph alone on its page, as `FlatPhoto` places them. */
const CREDIT_H = 7
/** The chapter's title over a double page, as `Chapter` places it without a box. */
const WIDE_TITLE: Box = { x: 6, y: 60, w: 70, h: 30 }

const union = (boxes: readonly Box[]): Box => {
  const x = Math.min(...boxes.map((box) => box.x))
  const y = Math.min(...boxes.map((box) => box.y))
  return {
    x,
    y,
    w: Math.max(...boxes.map((box) => box.x + box.w)) - x,
    h: Math.max(...boxes.map((box) => box.y + box.h)) - y,
  }
}

/** Is the photograph one the flat drawing writes under, when it has a page to itself? */
const writesUnder = (preview: BookPreviewDto, page: BookPreviewPageDto): boolean =>
  page.template === 'single' || (page.template === 'full' && preview.style === 'classique')

/** The photographs in the page's own slots, each with the words written under it. */
const slotAreas = (
  preview: BookPreviewDto,
  page: BookPreviewPageDto,
  half: 'left' | 'right' | null,
): PhotoArea[] =>
  page.slots.flatMap((slot, index) => {
    const photo = page.photos[index]
    if (photo === undefined) return []
    const area = (box: Box): PhotoArea[] => [areaOf(photo, box, index)]
    const hero = page.hero
    if (hero?.contain === true) {
      // Shown whole on a double page (spec 53, P12), it is on the right-hand face only.
      if (page.span === 2 && half === 'left') return []
      const onFace = (box: Box): Box =>
        page.span === 2 ? { ...box, x: box.x * 2 - 100, w: box.w * 2 } : box
      const words = [
        ...(photo.caption === null ? [] : [onFace(hero.caption)]),
        ...(photo.author === null ? [] : [onFace(hero.author)]),
      ]
      return area(union([drawnBox({ ...slot, ...onFace(slot) }, photo), ...words]))
    }
    if (page.span === 2) return area(WHOLE)
    const under = slot.under
    if (under !== undefined) {
      const room = { ...slot, ...under.photo }
      const shown = slot.contain
        ? containBox(room, framedAspect(photo, slot.w / slot.h, slot.focal))
        : room
      return area(
        union([
          shown,
          ...(under.caption === null ? [] : [under.caption.box]),
          ...(under.credit === null ? [] : [under.credit.box]),
        ]),
      )
    }
    // A mounted print sits where its own words leave it, inside its slot: the slot holds both.
    if (preview.look.mount !== 'none' || preview.look.polaroid) return area(slot)
    const shown = drawnBox(slot, photo)
    const written = photo.caption !== null || photo.author !== null || photo.missionLabel !== null
    if (!written || !writesUnder(preview, page)) return area(shown)
    return area(union([shown, { x: slot.x, y: shown.y + shown.h, w: slot.w, h: CREDIT_H }]))
  })

/** The photographs a page draws outside its slots: they are chosen where the book places them. */
const repeatedAreas = (
  preview: BookPreviewDto,
  page: BookPreviewPageDto,
  thumbnails: boolean,
): PhotoArea[] => {
  const areas: PhotoArea[] = []
  const add = (photo: Named, box: Box): void => {
    areas.push(areaOf(photo, box, null))
  }
  if (page.day != null) {
    // The timeline names no guest: the page that holds the photograph does.
    const placed = new Map(
      preview.pages.flatMap((candidate) => candidate.photos.map((photo) => [photo.id, photo])),
    )
    const thumb = ({ id }: { readonly id: string }, box: Box): void => {
      const photo = placed.get(id)
      if (photo !== undefined) add(photo, box)
    }
    if (page.day.photo !== null) thumb(page.day.photo, WHOLE)
    for (const tile of thumbnails ? page.day.tiles : []) thumb(tile.photo, tile.box)
  }
  const guest = page.guestbookPlain?.photo
  if (guest != null && page.messagePhoto !== undefined) {
    add(page.messagePhoto, union([guest.image, guest.caption.box]))
  }
  const closing = preview.closing
  if (page.template === 'end' && closing !== null) {
    const box = closing.contain
      ? containBox(
          closing.box,
          framedAspect(closing.photo, closing.box.w / closing.box.h, closing.focal),
        )
      : closing.box
    add(closing.photo, box)
  }
  return areas
}

const textAreas = (
  preview: BookPreviewDto,
  page: BookPreviewPageDto,
  half: 'left' | 'right' | null,
): TextArea[] => {
  if (page.day != null) {
    const chapters = new Map<number, Box[]>()
    for (const text of page.day.texts) {
      if (text.chapter === undefined) continue
      chapters.set(text.chapter, [...(chapters.get(text.chapter) ?? []), text.box])
    }
    return [...chapters].map(([chapter, boxes]) => ({
      textKey: `chapter:${chapter}:title`,
      box: union(boxes),
    }))
  }
  if (page.template === 'wide' && half === 'left') {
    return [{ textKey: `chapter:${page.chapter ?? 0}:title`, box: page.boxes[0] ?? WIDE_TITLE }]
  }
  if (page.template === 'end' && preview.closing !== null && preview.endNote != null) {
    const note = preview.endNote.text
    const row = preview.closing.rows.find((candidate) => candidate.text === note)
    return row === undefined ? [] : [{ textKey: 'endNote', box: row.box }]
  }
  return []
}

/**
 * `printed`: the book has the printer's version, the only one whose back carries the host's own words. Without it the
 * back shows the cover's title, so it leads where the cover does.
 */
export const targetsOf = (
  preview: BookPreviewDto,
  sheet: Sheet,
  printed: boolean,
  /** `false` on a phone: the timeline's thumbnails are far under a finger's size, one touch would open any of them. */
  thumbnails = true,
): SheetTargets => {
  const nothing: SheetTargets = { whole: null, photos: [], texts: [] }
  if (sheet.kind === 'cover' || (sheet.kind === 'back' && !printed)) {
    return { ...nothing, whole: { kind: 'cover' } }
  }
  if (sheet.kind === 'back') return { ...nothing, whole: { kind: 'text', textKey: 'back' } }
  if (sheet.kind !== 'page' || NOT_OPENABLE.has(sheet.page.template)) return nothing
  const { page, half } = sheet
  const textKey = page.template === 'title' ? 'title' : textKeysOfSheet(sheet)[0]
  return {
    whole: textKey === undefined ? null : { kind: 'text', textKey },
    photos: [...slotAreas(preview, page, half), ...repeatedAreas(preview, page, thumbnails)],
    texts: textAreas(preview, page, half),
  }
}
