import type { BookRenderInput, PageTexts } from '../../../../application/ports/bookRenderer'
import type { PhotoId } from '../../../../domain/shared/ids'
import type { Prepared } from '../bookImages'
import { covers, type FaceRole, type Faces } from '../bookFonts'

export const MM = 72 / 25.4
export const TRIM_PT = 210 * MM
export const BLEED_PT = 3 * MM

/** Fixed sizes: the 500-character message and the 280-character quote fit their boxes at these. */
/** The line under a message (the first name) takes this much of its box. */
export const AUTHOR_LINE = 16
export const MESSAGE_FONT_SIZE = 9
export const QUOTE_FONT_SIZE = 15

export type Mode = 'screen' | 'print'

export interface DrawContext {
  readonly doc: PDFKit.PDFDocument
  readonly mode: Mode
  /** Whether a printer version is made too: a prepared photograph is then kept at printer size. */
  readonly withPrint: boolean
  readonly input: BookRenderInput
  readonly faces: Faces
  /** Photograph bytes of the page being drawn, and what was prepared from them. */
  readonly bytes: ReadonlyMap<PhotoId, Uint8Array>
  readonly prepared: Map<string, Prepared>
  readonly texts: PageTexts
  /** Test seam: every text drawn is recorded here, with the box it really took. */
  readonly trace?: TextTrace[]
}

/** The rectangle a text took on a page, in points. */
export interface TextTrace {
  readonly text: string
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
  readonly size: number
}

export const origin = (mode: Mode): number => (mode === 'print' ? BLEED_PT : 0)

/** A box in percent of the cut page, as points on the sheet. `spanOffset` shifts the right half of a double page. */
export interface Rect {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

export const toRect = (
  mode: Mode,
  box: { readonly x: number; readonly y: number; readonly w: number; readonly h: number },
  span = 1,
): Rect => ({
  x: origin(mode) + (box.x / 100) * TRIM_PT * span,
  y: origin(mode) + (box.y / 100) * TRIM_PT,
  w: (box.w / 100) * TRIM_PT * span,
  h: (box.h / 100) * TRIM_PT,
})

// ------------------------------------------------------------------- text --

/** The face a text is drawn in: the style's own if it has every glyph, the family's fallback if not. */
export const faceFor = (ctx: DrawContext, role: FaceRole, text: string): string => {
  const { faces } = ctx
  if (faces.designed[role] && covers(faces.paths[role], text)) return faces.paths[role]
  if (!faces.designed[role]) return faces.paths[role]
  return role === 'title' ? faces.fallback.bold : faces.fallback.regular
}

export interface TextOptions {
  readonly role: FaceRole
  readonly size: number
  readonly color: string
  readonly align?: 'left' | 'center' | 'right'
  /** Shrink to fit the box height (down to `minSize`). */
  readonly fit?: boolean
  readonly minSize?: number
  readonly valign?: 'top' | 'middle'
  readonly lineGap?: number
  readonly opacity?: number
  /** A kicker: upper case, letter-spaced (Magazine). */
  readonly kicker?: boolean
}

/** Draws text in a box; answers the height it took. */
export const drawText = (ctx: DrawContext, text: string, box: Rect, options: TextOptions): number => {
  if (text === '') return 0
  const { doc } = ctx
  const shown = options.kicker === true ? text.toUpperCase() : text
  const spacing = options.kicker === true ? 1.4 : 0
  doc.font(faceFor(ctx, options.role, shown))
  let size = options.size
  const lineGap = options.lineGap ?? 0
  const measure = (): number => {
    doc.fontSize(size)
    return doc.heightOfString(shown, { width: box.w, lineGap, characterSpacing: spacing })
  }
  let height = measure()
  if (options.fit === true) {
    const floor = options.minSize ?? 6
    while (height > box.h && size > floor) {
      size -= 0.5
      height = measure()
    }
  }
  const y = options.valign === 'middle' ? box.y + Math.max(0, (box.h - height) / 2) : box.y
  doc.save()
  doc.fillColor(options.color).opacity(options.opacity ?? 1)
  doc.text(shown, box.x, y, {
    characterSpacing: spacing,
    width: box.w,
    height: box.h,
    align: options.align ?? 'left',
    lineGap,
    ellipsis: true,
  })
  doc.restore()
  ctx.trace?.push({ text, x: box.x, y, w: box.w, h: height, size })
  return height
}

/** A size for story text: what the page asks, but never under the style's own minimum. */
export const body = (ctx: DrawContext, size: number): number => Math.max(size, ctx.input.style.minBodySize)

/** Magazine speaks louder: bigger numbers and titles, uppercase kickers. */
export const loud = (ctx: DrawContext): boolean => ctx.input.style.id === 'magazine'
