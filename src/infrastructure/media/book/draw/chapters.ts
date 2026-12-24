import type { PlanPage } from '../../../../domain/book/bookPlan'
import { chapterSubtitleWith, chapterTitleWith } from '../../../../domain/book/bookHostTexts'
import { chapterNumeral } from '../../../../domain/book/bookContents'
import { body, drawText, loud, type DrawContext } from './context'
import { rule, textBox } from './furniture'
import { opensLarge } from '../../../../domain/book/bookOpening'
import { drawGlassine, drawGlassineSheet } from './noir'
import { drawOpening } from './opening'
import { drawSeries } from './collection'
import { drawBandeau } from './gazette'
import { drawFlatOpener } from './riso'
import { drawHourOpener, drawTabOpener } from './typed'

export const drawChapter = async (ctx: DrawContext, page: PlanPage, overPhoto: boolean): Promise<void> => {
  const { input } = ctx
  const chapter = input.plan.chapters[page.chapter ?? 0]
  if (chapter === undefined) return
  if (!overPhoto && opensLarge(input.style)) {
    if (input.style.chapterOpener === 'glassine') drawGlassineSheet(ctx)
    drawOpening(ctx, chapter)
    return
  }
  if (input.style.chapterOpener === 'glassine' && !overPhoto) {
    drawGlassine(
      ctx,
      chapterNumeral(chapter.index),
      chapterTitleWith(chapter, input.language, input.host, input.programme),
      chapterSubtitleWith(chapter, input.timeZone, input.language, input.host, input.programme),
    )
    return
  }
  if (input.style.chapterOpener === 'hour' && !overPhoto) {
    drawHourOpener(ctx, chapter)
    return
  }
  if (input.style.chapterOpener === 'tab' && !overPhoto) {
    drawTabOpener(ctx, chapter)
    return
  }
  if (input.style.chapterOpener === 'bandeau' && !overPhoto) {
    await drawBandeau(ctx, page)
    return
  }
  if (input.style.chapterOpener === 'flat' && !overPhoto) {
    drawFlatOpener(ctx, chapter)
    return
  }
  if (input.style.chapterOpener === 'series' && !overPhoto) {
    drawSeries(ctx, chapter)
    return
  }
  const box = textBox(ctx, 'chapter', 0)
  const onPaper = input.style.mount === 'duotone'
  const ink = overPhoto && !onPaper ? '#ffffff' : input.colours.ink
  const accent = overPhoto && !onPaper ? '#ffffff' : input.colours.accentText
  if (overPhoto && input.style.mount === 'duotone') {
    // Riso has no transparency in its printer version: an opaque sheet of paper, the title in the blue.
    ctx.doc.save().rect(box.x - 10, box.y - 10, box.w + 20, box.h + 20).fill(input.colours.paper).restore()
  } else if (overPhoto) {
    ctx.doc.save().opacity(0.35).rect(box.x - 10, box.y - 10, box.w + 20, box.h + 20).fill('#000000').restore()
  }
  let y = box.y
  y += drawText(ctx, chapterNumeral(chapter.index), { ...box, y }, {
    role: 'title',
    size: loud(ctx) ? 72 : 40,
    color: accent,
    align: 'center',
  })
  y += 6
  y += drawText(ctx, chapterTitleWith(chapter, input.language, input.host, input.programme), { ...box, y, h: 70 }, {
    role: 'title',
    size: loud(ctx) ? 36 : 26,
    fit: true,
    minSize: 14,
    color: ink,
    align: 'center',
  })
  rule(ctx, box.x + box.w / 2, y + 8, box.w * 0.25)
  drawText(ctx, chapterSubtitleWith(chapter, input.timeZone, input.language, input.host, input.programme), { ...box, y: y + 18, h: 30 }, {
    role: loud(ctx) ? 'authors' : 'body',
    kicker: loud(ctx),
    size: body(ctx, 11),
    // A programme moment's place can make the line long.
    fit: true,
    minSize: 7,
    color: ink,
    align: 'center',
  })
}
