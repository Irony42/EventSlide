import { OPENING, openingLayout, openingMetaLines, type OpeningBox } from '../../../../domain/book/bookOpening'
import { chapterSubtitleWith, chapterTitleWith } from '../../../../domain/book/bookHostTexts'
import { keepPunctuationWithWord } from '../../../../domain/book/bookPunctuation'
import { chapterNumeral } from '../../../../domain/book/bookContents'
import type { PlanChapter } from '../../../../domain/book/bookPlan'
import { NOIR_TOKENS } from '../../../../domain/book/bookStyles'
import { TEXT_FIT_STEP_PT } from '../../../../domain/book/bookTextFit'
import { TRIM_PT, drawText, faceFor, fitText, toRect, type DrawContext, type Rect } from './context'

/**
 * Spec 53, P18: the large chapter opening of the styles with whole pages (`opensLarge`), as `BookOpening.tsx` draws it
 * in the preview: the title ranged left high on the page, the hours, the place and the count under it in italic, and the
 * credit of the facing photograph at the foot. Album noir sets it on its tracing paper, its number above.
 */

const rectOf = (ctx: DrawContext, box: OpeningBox): Rect => toRect(ctx, box)

/** The size of the title: the largest at which it keeps within its box, its three lines and no word is broken. */
const titleFit = (ctx: DrawContext, title: string, box: Rect): { size: number; lineGap: number } => {
  const { doc } = ctx
  const { size: top, floor, leading, lines } = OPENING.title
  doc.font(faceFor(ctx, 'title', title))
  const words = title.split(/[ \u00a0\t]+|(?<=-)/).filter((word) => word !== '')
  let size: number = top
  for (;;) {
    doc.fontSize(size)
    const lineGap = size * leading - doc.currentLineHeight(true)
    const height = doc.heightOfString(title, { width: box.w, lineGap })
    const fits =
      height <= Math.min(box.h, lines * size * leading) + 0.5 &&
      // With its space: pdfkit would else start the next line with that space.
      words.every((word) => doc.widthOfString(`${word} `) <= box.w)
    if (fits || size <= floor) return { size, lineGap }
    size -= TEXT_FIT_STEP_PT
  }
}

export const drawOpening = (ctx: DrawContext, chapter: PlanChapter): void => {
  const { input, texts } = ctx
  const layout = openingLayout(input.style)
  const glass = input.style.chapterOpener === 'glassine'
  const ink = glass ? NOIR_TOKENS.glassInk : input.colours.ink
  const soft = glass ? NOIR_TOKENS.glassSoft : input.colours.ink
  if (layout.numeral !== null) {
    drawText(ctx, chapterNumeral(chapter.index), rectOf(ctx, layout.numeral), {
      role: 'title',
      size: OPENING.numeral.size,
      minSize: OPENING.numeral.floor,
      fit: true,
      noBreak: true,
      color: input.colours.accentOnGlass,
    })
  }
  const title = keepPunctuationWithWord(
    chapterTitleWith(chapter, input.language, input.host, input.programme),
  )
  const titleBox = rectOf(ctx, layout.title)
  const { size, lineGap } = titleFit(ctx, title, titleBox)
  const took = drawText(ctx, title, titleBox, { role: 'title', size, lineGap, color: ink })

  // The hours follow the title, a line each, at one size: the largest that fits what is left of the page.
  const lines = openingMetaLines(
    chapterSubtitleWith(chapter, input.timeZone, input.language, input.host, input.programme),
  )
  const top = titleBox.y + took + (OPENING.gap / 100) * TRIM_PT
  const end = rectOf(ctx, { x: 0, y: layout.metaEnd, w: 0, h: 0 }).y
  const role = layout.italic
  const fitted = (size: number) => {
    const heights = lines.map(
      (line) =>
        fitText(ctx, line, { w: titleBox.w, h: end - top }, {
          role,
          size,
          color: soft,
          lineGap: size * (OPENING.meta.leading - 1.2),
        }).height,
    )
    return { heights, total: heights.reduce((sum, h) => sum + h, 0) }
  }
  let metaSize: number = OPENING.meta.size
  while (metaSize > OPENING.meta.floor && fitted(metaSize).total > end - top) metaSize -= TEXT_FIT_STEP_PT
  const { heights } = fitted(metaSize)
  let y = top
  lines.forEach((line, i) => {
    drawText(ctx, line, { x: titleBox.x, y, w: titleBox.w, h: heights[i]! }, {
      role,
      size: metaSize,
      color: soft,
      lineGap: metaSize * (OPENING.meta.leading - 1.2),
    })
    y += heights[i]!
  })

  if (texts.openingCredit != null) {
    drawText(ctx, texts.openingCredit, rectOf(ctx, layout.credit), {
      role,
      size: OPENING.credit.size,
      minSize: OPENING.credit.floor,
      fit: true,
      color: soft,
      valign: 'bottom',
    })
  }
}
