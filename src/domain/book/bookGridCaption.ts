import { PAGE_PT } from './bookCaptionLayout'
import type { MeasurePlainText } from './bookGuestbookPlain'
import type { BookStyle } from './bookOptionsV2'
import { keepPunctuationWithWord } from './bookPunctuation'
import { BOOK_STYLE_DEFS } from './bookStyles'
import { PHOTO_PAGE_TEMPLATES, type TemplateId } from './bookTemplates'

/**
 * Spec 53, P9: on the pages of several photographs of Classique and Magazine, the caption, the first name and the hour
 * are written under the photograph, on paper, never over it. The photograph keeps its shape (so the crop does not change)
 * and gives the room the words take. The PDF and the host's preview both read this.
 */

/** In points at 21 cm: the caption from `size` down to `floor`, the line of the name and hour, and the air between. */
export const GRID_CAPTION = { size: 11, floor: 9, credit: 9, gap: 3, leading: 1, lines: 3 } as const

const GRID_TEMPLATES: ReadonlySet<TemplateId> = new Set(Object.values(PHOTO_PAGE_TEMPLATES).flat())

export const writesUnderGrid = (style: BookStyle, template: TemplateId): boolean =>
  BOOK_STYLE_DEFS[style].mount === 'none' && GRID_TEMPLATES.has(template)

/** So that a narrow line breaks after the comma, never inside the hour ("17 h" / "38"). */
const NO_BREAK_SPACE = String.fromCharCode(0xa0)

/** "Inès, 18 h 12": whichever of the two the book prints (the host may hide the names). */
export const creditLineOf = (author: string | null, time: string | null): string | null =>
  [author, time?.replaceAll(' ', NO_BREAK_SPACE)]
    .filter((part): part is string => part !== undefined && part !== null && part !== '')
    .join(', ') || null

/** A box in percent of the cut page. */
export interface GridBox {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

export interface GridText {
  readonly text: string
  readonly box: GridBox
  /** In points at 21 cm. */
  readonly size: number
}

export interface GridCell {
  readonly photo: GridBox
  readonly caption: GridText | null
  readonly credit: GridText | null
}

export interface GridWords {
  readonly caption: string | null
  readonly credit: string | null
}

const pct = (points: number): number => (points / PAGE_PT) * 100

/** One cell per slot of the page. The cells of a row give the same room, so their photographs stay aligned. */
export const layoutUnderGrid = (
  slots: readonly GridBox[],
  typed: readonly GridWords[],
  measure: MeasurePlainText,
): readonly GridCell[] => {
  const words = typed.map(({ caption, credit }) => ({
    credit,
    caption: caption === null ? null : keepPunctuationWithWord(caption),
  }))
  const written = slots.map((slot, i) => {
    const width = (slot.w / 100) * PAGE_PT
    const { caption, credit } = words[i]!
    let size: number = GRID_CAPTION.size
    let captionH = 0
    if (caption !== null) {
      let measured = measure('body', caption, width, size)
      while (
        measured.height > GRID_CAPTION.lines * measured.lineHeight + 0.01 &&
        size > GRID_CAPTION.floor
      ) {
        size -= 0.5
        measured = measure('body', caption, width, size)
      }
      // Past the floor it takes the lines it needs: the photograph gives way, the text is never cut.
      captionH = measured.height
    }
    const creditH =
      credit === null ? 0 : measure('authors', credit, width, GRID_CAPTION.credit).height
    const between = captionH > 0 && creditH > 0 ? GRID_CAPTION.leading : 0
    const room = captionH + between + creditH
    return { size, captionH, creditH, between, room: room === 0 ? 0 : room + GRID_CAPTION.gap }
  })
  const rowOf = (slot: GridBox): string => `${slot.y}:${slot.h}`
  return slots.map((slot, i) => {
    const room = pct(
      Math.max(...written.filter((_, j) => rowOf(slots[j]!) === rowOf(slot)).map((w) => w.room)),
    )
    const h = slot.h - room
    const w = slot.w * (h / slot.h)
    const { size, captionH, creditH, between } = written[i]!
    const { caption, credit } = words[i]!
    const top = slot.y + h + pct(GRID_CAPTION.gap)
    const line = (text: string, y: number, height: number, at: number): GridText => ({
      text,
      box: { x: slot.x, y, w: slot.w, h: pct(height) },
      size: at,
    })
    return {
      photo: { x: slot.x + (slot.w - w) / 2, y: slot.y, w, h },
      caption: caption === null ? null : line(caption, top, captionH, size),
      credit:
        credit === null
          ? null
          : line(credit, top + pct(captionH + between), creditH, GRID_CAPTION.credit),
    }
  })
}
