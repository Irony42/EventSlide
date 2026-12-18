import type { FaceRole } from '../bookFonts'
import { TextOverflowError, faceFor, type DrawContext, type Rect } from './context'

/**
 * Text in columns, the way La Gazette sets its guest book and the brief of each section (spec 46, 7.3): pdfkit's own
 * `columns`, flowed from one column to the next. pdfkit has no signal for text that outran its last column (it just stops),
 * so the fit is **simulated first** with the rule the wrapper uses (a line goes in a column while the next one still fits
 * under it), and the text is shrunk until it fits, down to `minSize`. Strict mode throws when it still does not.
 *
 * The box is balanced: the columns are as short as the text allows, so a short brief is not left hanging from the top of
 * a tall box.
 */

export interface ColumnsOptions {
  readonly role: FaceRole
  readonly size: number
  readonly minSize: number
  readonly color: string
  readonly columns: number
  /** The gutter between two columns, in points. */
  readonly gutter: number
  readonly lineGap?: number
  /** Extra space after each paragraph, in points. */
  readonly paragraphGap?: number
  /** A rule down the middle of each gutter, in this colour. */
  readonly rule?: string
  /** A line a proper name is on: it must stay on one line of a column, never be cut at its hyphen. */
  readonly keepWhole?: (paragraph: string) => boolean
}

const EPSILON = 0.01

/** How many columns a text of these paragraph line counts needs at a column height; `Infinity` when none is enough. */
export const columnsNeeded = (
  paragraphs: readonly number[],
  lineHeight: number,
  lineAdvance: number,
  gap: number,
  height: number,
): number => {
  let used = 1
  let y = 0
  for (const [p, lines] of paragraphs.entries()) {
    for (let line = 0; line < lines; line += 1) {
      y += lineAdvance
      if (line === lines - 1) y += gap
      const more = line < lines - 1 || p < paragraphs.length - 1
      if (more && y + lineHeight > height + EPSILON) {
        used += 1
        y = 0
      }
    }
  }
  return used
}

/** What the text takes at a size: its paragraphs' line counts, the height of a line and the advance between two lines. */
const layoutAt = (
  ctx: DrawContext,
  paragraphs: readonly string[],
  size: number,
  width: number,
  lineGap: number,
): { counts: number[]; lineHeight: number; lineAdvance: number } => {
  const { doc } = ctx
  doc.fontSize(size)
  const lineHeight = doc.currentLineHeight(true)
  const lineAdvance = lineHeight + lineGap
  const counts = paragraphs.map((p) => Math.max(1, Math.round(doc.heightOfString(p, { width, lineGap }) / lineAdvance)))
  return { counts, lineHeight, lineAdvance }
}

/** Draws the paragraphs in columns in the box; answers the height of the columns (the tallest). */
export const drawColumns = (
  ctx: DrawContext,
  paragraphs: readonly string[],
  box: Rect,
  options: ColumnsOptions,
): number => {
  const text = paragraphs.join('\n')
  if (text === '') return 0
  const { doc } = ctx
  const columnWidth = (box.w - options.gutter * (options.columns - 1)) / options.columns
  const lineGap = options.lineGap ?? 1.5
  const gap = options.paragraphGap ?? 4
  doc.font(faceFor(ctx, options.role, text))
  let size = options.size
  let laid = layoutAt(ctx, paragraphs, size, columnWidth, lineGap)
  const wholeBroken = (): boolean =>
    options.keepWhole !== undefined &&
    paragraphs.some((p, i) => options.keepWhole!(p) && laid.counts[i]! > 1)
  const outruns = (): boolean =>
    columnsNeeded(laid.counts, laid.lineHeight, laid.lineAdvance, gap, box.h) > options.columns || wholeBroken()
  while (outruns() && size > options.minSize) {
    size -= 0.5
    laid = layoutAt(ctx, paragraphs, size, columnWidth, lineGap)
  }
  const ellipsized = outruns()
  if (ellipsized && ctx.strict === true) throw new TextOverflowError(text, laid.counts.reduce((a, b) => a + b, 0), box.h, size)

  // The shortest column height the text fits in: a line at a time.
  let height = laid.lineAdvance
  while (
    height < box.h &&
    columnsNeeded(laid.counts, laid.lineHeight, laid.lineAdvance, gap, height) > options.columns
  ) {
    height += laid.lineAdvance / 2
  }
  height = Math.min(height, box.h)
  if (options.rule !== undefined) {
    for (let i = 1; i < options.columns; i += 1) {
      const x = box.x + i * columnWidth + (i - 0.5) * options.gutter
      doc.save().moveTo(x, box.y).lineTo(x, box.y + height).lineWidth(0.5).strokeColor(options.rule).stroke().restore()
    }
  }
  doc.save()
  doc.fillColor(options.color)
  doc.fontSize(size)
  doc.text(text, box.x, box.y, {
    columns: options.columns,
    columnGap: options.gutter,
    width: box.w,
    height,
    lineGap,
    paragraphGap: gap,
    align: 'left',
    ellipsis: false,
  })
  doc.restore()
  ctx.trace?.push({ text, x: box.x, y: box.y, w: box.w, h: height, size, boxH: box.h, fitted: size, ellipsized })
  return height
}
