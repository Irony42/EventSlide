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
 *
 * A paragraph set `keepWithPrevious` (a letter's signature) never starts a column: when the flow would put it at the top
 * of one, the last line of the paragraph before it moves to that column with it. pdfkit cannot be told to break there, so
 * the text is drawn in segments, each over the columns it fills, and the simulation tells where they split.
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
  /** A paragraph that must stay with the last line of the one before it: a signature never starts a column. */
  readonly keepWithPrevious?: (paragraph: string) => boolean
}

/** Where the flow is forced to a new column: before line `line` of `paragraph`, which opens column `column` (from 0). */
export interface ColumnBreak {
  readonly paragraph: number
  readonly line: number
  readonly column: number
}

const EPSILON = 0.01

/**
 * How the text flows in columns at a column height: how many columns it needs (`Infinity` is never answered, the caller
 * compares with its own count) and where a signature forced the last line of its message to the next column.
 */
export const flowColumns = (
  paragraphs: readonly number[],
  tails: readonly boolean[],
  lineHeight: number,
  lineAdvance: number,
  gap: number,
  height: number,
): { columns: number; breaks: ColumnBreak[] } => {
  const breaks: ColumnBreak[] = []
  let column = 0
  let y = 0
  let startP = 0
  let startLine = 0
  for (const [p, lines] of paragraphs.entries()) {
    for (let line = 0; line < lines; line += 1) {
      y += lineAdvance
      if (line === lines - 1) y += gap
      const more = line < lines - 1 || p < paragraphs.length - 1
      if (!more || y + lineHeight <= height + EPSILON) continue
      column += 1
      const signatureNext = line === lines - 1 && tails[p + 1] === true
      if (signatureNext && !(p === startP && line === startLine)) {
        breaks.push({ paragraph: p, line, column })
        startP = p
        startLine = line
        y = lineAdvance + gap
      } else {
        startP = line === lines - 1 ? p + 1 : p
        startLine = line === lines - 1 ? 0 : line + 1
        y = 0
      }
    }
  }
  return { columns: column + 1, breaks }
}

/** How many columns a text of these paragraph line counts needs at a column height. */
export const columnsNeeded = (
  paragraphs: readonly number[],
  lineHeight: number,
  lineAdvance: number,
  gap: number,
  height: number,
): number => flowColumns(paragraphs, [], lineHeight, lineAdvance, gap, height).columns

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
  const counts = paragraphs.map((p) => linesOf(ctx, p, width, lineGap, lineAdvance))
  return { counts, lineHeight, lineAdvance }
}

/** How many lines a paragraph takes at the current size. */
const linesOf = (ctx: DrawContext, paragraph: string, width: number, lineGap: number, lineAdvance: number): number =>
  Math.max(1, Math.round(ctx.doc.heightOfString(paragraph, { width, lineGap }) / lineAdvance))

/**
 * A paragraph cut before its last line: what comes before (exactly one line fewer) and that last line. `null` when no cut
 * moves exactly one line (a last line that is one long token wrapped by character, say): the paragraph is then left whole,
 * never given an empty line to draw.
 */
const splitLastLine = (
  ctx: DrawContext,
  paragraph: string,
  lines: number,
  width: number,
  lineGap: number,
  lineAdvance: number,
): [string, string] | null => {
  const words = paragraph.split(' ')
  for (let cut = words.length - 1; cut > 0; cut -= 1) {
    const head = words.slice(0, cut).join(' ')
    const headLines = linesOf(ctx, head, width, lineGap, lineAdvance)
    if (headLines < lines) return headLines === lines - 1 ? [head, words.slice(cut).join(' ')] : null
  }
  return null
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
  // A signature is held with the paragraph before it only when that one can give up its last line.
  const movable = (i: number): boolean =>
    laid.counts[i]! === 1 || splitLastLine(ctx, paragraphs[i]!, laid.counts[i]!, columnWidth, lineGap, laid.lineAdvance) !== null
  let tailsOf: { laid: typeof laid; value: boolean[] } | null = null
  const tails = (): boolean[] => {
    if (tailsOf === null || tailsOf.laid !== laid) {
      tailsOf = { laid, value: paragraphs.map((p, i) => i > 0 && options.keepWithPrevious?.(p) === true && movable(i - 1)) }
    }
    return tailsOf.value
  }
  const flowAt = (height: number): ReturnType<typeof flowColumns> =>
    flowColumns(laid.counts, tails(), laid.lineHeight, laid.lineAdvance, gap, height)
  const outruns = (): boolean => flowAt(box.h).columns > options.columns || wholeBroken()
  while (outruns() && size > options.minSize) {
    size -= 0.5
    laid = layoutAt(ctx, paragraphs, size, columnWidth, lineGap)
  }
  const overflowed = outruns()
  if (overflowed && ctx.strict === true) throw new TextOverflowError(text, laid.counts.reduce((a, b) => a + b, 0), box.h, size)

  // The shortest column height the text fits in: a line at a time.
  let height = laid.lineAdvance
  // A text that outruns its box (`overflowed`) is drawn whole, taller than the box: pdfkit drops the lines it has no column
  // for, and a text is never cut (spec 47, 4.8). The overflow is the trace's to report, and strict mode's to refuse.
  while (flowAt(height).columns > options.columns) {
    height += laid.lineAdvance / 2
  }
  const { breaks } = flowAt(height)
  if (options.rule !== undefined) {
    for (let i = 1; i < options.columns; i += 1) {
      const x = box.x + i * columnWidth + (i - 0.5) * options.gutter
      doc.save().moveTo(x, box.y).lineTo(x, box.y + height).lineWidth(0.5).strokeColor(options.rule).stroke().restore()
    }
  }
  // The text in segments: a forced break opens a new one over the columns from there on.
  const segments: { paragraphs: string[]; from: number; to: number }[] = []
  let current: string[] = []
  let from = 0
  for (const [i, paragraph] of paragraphs.entries()) {
    const forced = breaks.find((b) => b.paragraph === i)
    if (forced === undefined) {
      current.push(paragraph)
      continue
    }
    const [before, after] =
      forced.line > 0
        ? splitLastLine(ctx, paragraph, laid.counts[i]!, columnWidth, lineGap, laid.lineAdvance)!
        : [null, paragraph]
    if (before !== null) current.push(before)
    segments.push({ paragraphs: current, from, to: forced.column - 1 })
    current = [after]
    from = forced.column
  }
  segments.push({ paragraphs: current, from, to: options.columns - 1 })
  doc.save()
  doc.fillColor(options.color)
  doc.fontSize(size)
  for (const segment of segments) {
    const across = segment.to - segment.from + 1
    const x = box.x + segment.from * (columnWidth + options.gutter)
    doc.text(segment.paragraphs.join('\n'), x, box.y, {
      columns: across,
      columnGap: options.gutter,
      width: across * columnWidth + (across - 1) * options.gutter,
      height,
      lineGap,
      paragraphGap: gap,
      align: 'left',
      ellipsis: false,
    })
  }
  doc.restore()
  ctx.trace?.push({ text, x: box.x, y: box.y, w: box.w, h: height, size, boxH: box.h, fitted: size, overflowed })
  return height
}
