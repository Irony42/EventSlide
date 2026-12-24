import type { BookRenderInput, PageTexts, PhotoSource } from '../../../../application/ports/bookRenderer'
import { captionPlace, type CaptionPlace } from '../../../../domain/book/bookCaptionLayout'
import type { TemplateId } from '../../../../domain/book/bookTemplates'
import { TEXT_FIT_FLOOR_PT, TEXT_FIT_STEP_PT } from '../../../../domain/book/bookTextFit'
import { mixHex } from '../../../../domain/book/bookRiso'
import type { PlanPage } from '../../../../domain/book/bookPlan'
import type { PhotoId } from '../../../../domain/shared/ids'
import type { Prepared } from '../bookImages'
import type { EndpaperAssets } from './endpapers'
import { covers, type FaceRole, type Faces } from '../bookFonts'

export const MM = 72 / 25.4
export const TRIM_PT = 210 * MM
/** The standard bleed (3 mm): a preset may ask for none (spec 48, A5), so a page reads its own `DrawContext.bleedPt`. */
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
  /** Spec 53, P19: the side Riso's foot mark takes, away from the page's number; the right when the page has none. */
  readonly footMarkSide?: 'left' | 'right' | undefined
  /** The bleed of a printer page, in points (0 when the printer adds its own); absent: the standard 3 mm. Never read on screen. */
  readonly bleedPt?: number | undefined
  /** Whether a printer version is made too: a prepared photograph is then kept at printer size. */
  readonly withPrint: boolean
  readonly input: BookRenderInput
  readonly faces: Faces
  /**
   * The photographs of the page being drawn: whether one is there, and its bytes **on demand** (spec 48, A1). The
   * renderer keeps one entry only, so a page of twenty originals never holds twenty; only what was prepared is kept.
   */
  readonly has: (id: PhotoId) => boolean
  readonly source: (id: PhotoId, source: PhotoSource) => Promise<Uint8Array>
  /** The mean luminance of a photograph (0 to 255), measured once on its thumbnail; absent, nothing is lifted (spec 48, 4.3). */
  readonly luma?: (id: PhotoId) => Promise<number>
  /** What was prepared from them, by box. */
  readonly prepared: Map<string, Prepared>
  readonly texts: PageTexts
  /** Spec 53: by facing page, the photographs whose caption La Gazette's opening already quoted; one per document. */
  readonly quoted?: Map<PlanPage, ReadonlySet<PhotoId>> | undefined
  /** Spec 49: the thumbnails and the cut tiles of a mosaic endpaper, shared by every page of the document. */
  readonly endpaper?: EndpaperAssets
  /** Test seam: every text drawn is recorded here, with the box it really took. */
  readonly trace?: TextTrace[]
  /** Test seam: every shape a text must not cross (a frame, a badge, a bar) is recorded here. */
  readonly ornaments?: OrnamentTrace[]
  /**
   * Strict mode (the tests turn it on, a book never does): a text that does not fit its box at its
   * final size throws instead of overflowing, so an overflowing text is a failure, not a surprise.
   */
  readonly strict?: boolean
}

/** A shape drawn on a page, in points. A text drawn `on` it sits wholly inside; any other must stay wholly outside. */
export interface OrnamentTrace extends Rect {
  readonly kind: string
}

/**
 * Records the shape of an ornament for the tests; draws nothing. **Every ornament a style adds (frame,
 * corner, tape, glassine, band, badge) must call it**: the bench that keeps texts off ornaments only knows
 * the ones noted here, and passes vacuously for the others.
 */
export const noteOrnament = (ctx: DrawContext, kind: string, rect: Rect): void => {
  ctx.ornaments?.push({ kind, x: rect.x, y: rect.y, w: rect.w, h: rect.h })
}

/** The rectangle a text took on a page, in points. */
export interface TextTrace {
  readonly text: string
  readonly x: number
  readonly y: number
  readonly w: number
  /** The height the text measured at its final size. */
  readonly h: number
  readonly size: number
  /** The height of the box it was given. */
  readonly boxH: number
  /** The size it was finally drawn at, after the fit (what `size` already says; this is the name the specs use). */
  readonly fitted: number
  /** Did it overflow its box at its floor size? It is drawn whole, past the box (never cut); strict mode throws instead. */
  readonly overflowed: boolean
}

export const origin = (ctx: Pick<DrawContext, 'mode' | 'bleedPt'>): number =>
  ctx.mode === 'print' ? (ctx.bleedPt ?? BLEED_PT) : 0

/**
 * A colour at an opacity. Riso's printer version has **no transparency** (spec 46, 7.5), so there the colour is mixed into
 * the paper instead and drawn opaque; everywhere else it is the colour with its alpha, as it always was.
 */
export const inkAt = (ctx: DrawContext, color: string, opacity = 1): { color: string; opacity: number } =>
  opacity < 1 && ctx.mode === 'print' && ctx.input.style.mount === 'duotone'
    ? { color: mixHex(ctx.input.colours.paper, color, opacity), opacity: 1 }
    : { color, opacity }

/** A box in percent of the cut page, as points on the sheet. `spanOffset` shifts the right half of a double page. */
export interface Rect {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

export const toRect = (
  ctx: Pick<DrawContext, 'mode' | 'bleedPt'>,
  box: { readonly x: number; readonly y: number; readonly w: number; readonly h: number },
  span = 1,
): Rect => ({
  x: origin(ctx) + (box.x / 100) * TRIM_PT * span,
  y: origin(ctx) + (box.y / 100) * TRIM_PT,
  w: (box.w / 100) * TRIM_PT * span,
  h: (box.h / 100) * TRIM_PT,
})

// ------------------------------------------------------------------- text --

/** The face a text is drawn in: the style's own if it has every glyph, the family's fallback if not. */
export const faceFor = (ctx: DrawContext, role: FaceRole, text: string): string => faceOf(ctx.faces, role, text)

/** The same choice from the faces alone: the measurer (spec 47, 4.8) and the drawing must pick one face. */
export const faceOf = (faces: Faces, role: FaceRole, text: string): string => {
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
  readonly valign?: 'top' | 'middle' | 'bottom'
  readonly lineGap?: number
  readonly opacity?: number
  /** A kicker: upper case, letter-spaced (Magazine). */
  readonly kicker?: boolean
  /**
   * Never break the line (a proper name, a compound like Saint-Aubin): the text is one line whose
   * width is measured: it shrinks toward `minSize` until it fits the width, and strict mode refuses what
   * still does not. Nothing is injected in the text.
   */
  readonly noBreak?: boolean
}

/** A text that does not fit the box it was given, in strict mode. */
export class TextOverflowError extends Error {
  constructor(text: string, needed: number, box: number, size: number) {
    super(`text does not fit its box at ${size} pt (needs ${needed.toFixed(1)}, box ${box.toFixed(1)}): "${text.slice(0, 60)}"`)
    this.name = 'TextOverflowError'
  }
}

const EPSILON = 0.01

/** The size a text is set at in a box, and what it takes there: what `drawText` draws, without drawing it. */
export const fitText = (ctx: DrawContext, text: string, box: Pick<Rect, 'w' | 'h'>, options: TextOptions) => {
  const { doc } = ctx
  const shown = options.kicker === true ? text.toUpperCase() : text
  const spacing = options.kicker === true ? 1.4 : 0
  doc.font(faceFor(ctx, options.role, shown))
  let size = options.size
  const lineGap = options.lineGap ?? 0
  const noBreak = options.noBreak === true
  const measure = (): number => {
    doc.fontSize(size)
    if (noBreak) {
      // One line, whatever its width: an over-wide name is what strict mode reports, below.
      return doc.currentLineHeight(true) + lineGap
    }
    return doc.heightOfString(shown, { width: box.w, lineGap, characterSpacing: spacing })
  }
  const tooWide = (): boolean => {
    if (!noBreak) return false
    doc.fontSize(size)
    return doc.widthOfString(shown, { characterSpacing: spacing }) > box.w + EPSILON
  }
  let height = measure()
  if (options.fit === true || noBreak) {
    const floor = options.minSize ?? TEXT_FIT_FLOOR_PT
    while ((height > box.h + EPSILON || tooWide()) && size > floor) {
      size -= TEXT_FIT_STEP_PT
      height = measure()
    }
  }
  return { shown, spacing, size, height, lineGap, noBreak, tooWide: tooWide() }
}

/** Draws text in a box; answers the height it took. */
export const drawText = (ctx: DrawContext, text: string, box: Rect, options: TextOptions): number => {
  if (text === '') return 0
  const { doc } = ctx
  const { shown, spacing, size, height, lineGap, noBreak, tooWide } = fitText(ctx, text, box, options)
  const overflowed = height > box.h + EPSILON || tooWide
  if (overflowed && ctx.strict === true) {
    throw new TextOverflowError(shown, tooWide ? doc.widthOfString(shown) : height, tooWide ? box.w : box.h, size)
  }
  const spare = Math.max(0, box.h - height)
  const y = box.y + (options.valign === 'middle' ? spare / 2 : options.valign === 'bottom' ? spare : 0)
  const ink = inkAt(ctx, options.color, options.opacity ?? 1)
  doc.save()
  doc.fillColor(ink.color)
  // The other styles have always written their alpha, even 1 (their reference is byte-pinned); Riso writes none at all.
  if (ink.opacity < 1 || ctx.input.style.mount !== 'duotone') doc.opacity(ink.opacity)
  doc.text(shown, box.x, y, {
    characterSpacing: spacing,
    width: box.w,
    // No `height` and no `ellipsis`: pdfkit clips the lines past `height` even without an ellipsis, and a text is never cut.
    align: options.align ?? 'left',
    lineGap,
    ...(noBreak ? { lineBreak: false } : {}),
  })
  doc.restore()
  ctx.trace?.push({ text, x: box.x, y, w: box.w, h: height, size, boxH: box.h, fitted: size, overflowed })
  return height
}

/**
 * Where the caption of a photograph in `slot` goes (spec 47, 4.3): the domain's `captionPlace`, read by every style's
 * drawing so that the preview and the proof place the caption where the PDF does. A mount that is not tied to a template
 * (a cover's photograph) passes none (`grid4` stands for "any": only the polaroid band, the single, the favourites page and
 * the bleeding page tell templates apart, and those callers pass theirs): only the polaroid band, the single and the bleeding page tell templates apart.
 */
export const placeOf = (
  ctx: DrawContext,
  slot: Rect,
  hero: boolean,
  hasCaption: boolean,
  template: TemplateId = 'grid4',
): CaptionPlace => captionPlace(ctx.input.style.id, { template, w: slot.w, h: slot.h, hero }, hasCaption)

/** A size for story text: what the page asks, but never under the style's own minimum. */
export const body = (ctx: DrawContext, size: number): number => Math.max(size, ctx.input.style.minBodySize)

/** Magazine speaks louder: bigger numbers and titles, uppercase kickers. */
export const loud = (ctx: DrawContext): boolean => ctx.input.style.loud

/** The heading of the thanks page: the host's own, else "Thank you to our N photographers" (the names stay automatic). */
export const thanksHeading = (ctx: DrawContext): string => {
  const host = ctx.input.host?.thanksTitle
  if (host !== undefined && host !== null) return host
  const count = ctx.input.plan.photographers.length
  const { texts, input } = ctx
  return texts.photographers.length > 0 ? input.texts.thanksTo(count) : input.texts.thanksAnonymous(count)
}
