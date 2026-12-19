import { contentsEntries } from '../../../../domain/book/bookContents'
import { MM, TRIM_PT, body, drawText, faceFor, inkAt, loud, type DrawContext, type Rect } from './context'
import { drawCompletion } from './collection'
import { drawOurs, drawSignoff } from './gazette'
import { rule, sheetBox, textBox } from './furniture'
import { putImage } from './images'
import { drawDuotoneEnd, drawDuotoneThanks, drawDuotoneTitlePage } from './riso'
import { pixelsFor, prepareContain } from '../bookImages'

export const drawTitlePage = async (ctx: DrawContext): Promise<void> => {
  const { input } = ctx
  if (input.style.mount === 'duotone') return drawDuotoneTitlePage(ctx)
  const box = textBox(ctx, 'title', 0)
  if (input.logo !== null) {
    const slot = sheetBox(ctx, 38, 12, 24, 20)
    const logo = await prepareContain(input.logo, pixelsFor(slot.w / MM, 150), pixelsFor(slot.h / MM, 150), 85)
    putImage(ctx, logo, slot)
  }
  const used = drawText(ctx, input.cover.title, box, {
    role: 'title',
    size: 34,
    fit: true,
    minSize: 16,
    color: input.colours.ink,
    align: 'center',
    valign: 'middle',
  })
  const middle = box.x + box.w / 2
  rule(ctx, middle, box.y + (box.h + used) / 2 + 10, box.w * 0.3)
  drawText(ctx, input.cover.subtitle, { ...box, y: box.y + box.h + 14, h: 50 }, {
    role: 'body',
    size: body(ctx, 12),
    fit: true,
    minSize: body(ctx, 7),
    color: input.colours.ink,
    align: 'center',
  })
}

export const drawContents = (ctx: DrawContext): void => {
  const { doc, input } = ctx
  const heading = textBox(ctx, 'contents', 0)
  const wide = textBox(ctx, 'contents', 1)
  // The list is a narrower column than the box, so a number stays close to its title.
  const list: Rect = { ...wide, x: wide.x + 0.07 * TRIM_PT, w: wide.w - 0.14 * TRIM_PT }
  drawText(ctx, input.texts.contents, heading, {
    role: 'title',
    size: loud(ctx) ? 32 : 24,
    color: input.colours.ink,
    align: 'center',
    kicker: false,
  })
  const lines = contentsEntries(input.plan, input.language, input.programme)
  const step = Math.min(26, list.h / Math.max(1, lines.length))
  const numberWidth = 28
  lines.forEach((line, i) => {
    const row: Rect = { x: list.x, y: list.y + i * step, w: list.w, h: step }
    drawText(ctx, line.label, { ...row, w: row.w - numberWidth }, {
      role: 'body',
      size: body(ctx, 12),
      color: input.colours.ink,
    })
    doc.font(faceFor(ctx, 'body', line.label)).fontSize(12)
    const labelEnd = row.x + Math.min(doc.widthOfString(line.label), row.w - numberWidth - 12)
    const numberX = row.x + row.w - numberWidth
    // The dotted leader between the title and its number, on the baseline.
    const leader = inkAt(ctx, input.colours.ink, 0.45)
    doc
      .save()
      .moveTo(labelEnd + 6, row.y + 10.5)
      .lineTo(numberX - 5, row.y + 10.5)
      .dash(0.5, { space: 2.6 })
      .lineWidth(0.7)
      .strokeColor(leader.color)
    if (leader.opacity < 1) doc.opacity(leader.opacity)
    doc.stroke().restore()
    drawText(ctx, String(line.page), { ...row, x: numberX, w: numberWidth }, {
      role: 'authors',
      size: body(ctx, 10),
      color: input.colours.accentText,
      align: 'right',
    })
  })
}

export const drawStats = (ctx: DrawContext): void => {
  const { input } = ctx
  drawText(ctx, input.texts.statsTitle, sheetBox(ctx, 15, 12, 70, 6), {
    role: 'authors',
    kicker: loud(ctx),
    size: body(ctx, 10),
    color: input.colours.accentText,
    align: 'center',
  })
  const { counts } = input.plan
  const cells: [number, string][] = [
    [counts.photos, input.texts.statPhotos],
    [counts.photographers, input.texts.statPhotographers],
    [counts.hearts, input.texts.statHearts],
    [input.plan.includedMessages, input.texts.statMessages],
  ]
  cells.forEach(([value, label], i) => {
    const box = textBox(ctx, 'stats', i)
    const used = drawText(ctx, value.toLocaleString(input.language), box, {
      role: 'title',
      size: loud(ctx) ? 54 : 38,
      color: input.colours.accentText,
      align: 'center',
    })
    // The label goes under the number as tall as it really is.
    drawText(ctx, label, { ...box, y: box.y + used + 6, h: box.h - used - 6 }, {
      role: 'body',
      size: body(ctx, 11),
      color: input.colours.ink,
      align: 'center',
    })
  })
}

export const drawThanks = (ctx: DrawContext): void => {
  const { input, texts } = ctx
  if (input.style.mount === 'duotone') return drawDuotoneThanks(ctx)
  if (input.style.completionPage) return drawCompletion(ctx)
  if (input.style.ours) return drawOurs(ctx)
  const heading = textBox(ctx, 'thanks', 0)
  const list = textBox(ctx, 'thanks', 1)
  const named = texts.photographers
  const count = input.plan.photographers.length
  drawText(ctx, named.length > 0 ? input.texts.thanksTo(count) : input.texts.thanksAnonymous(count), heading, {
    role: 'title',
    size: 20,
    fit: true,
    minSize: 12,
    color: input.colours.ink,
    align: 'center',
  })
  drawText(ctx, named.map((p) => `${p.name} (${p.photoCount})`).join('  ·  '), list, {
    role: 'body',
    size: body(ctx, 12),
    fit: true,
    minSize: body(ctx, 7),
    color: input.colours.ink,
    align: 'center',
    lineGap: 4,
  })
}

export const drawEnd = (ctx: DrawContext): void => {
  const { input } = ctx
  if (input.style.mount === 'duotone') return drawDuotoneEnd(ctx)
  if (input.style.ours) drawSignoff(ctx)
  const notes = [input.closing.videosNote, input.closing.voicesNote, input.closing.extraMessagesNote]
    .filter((note): note is string => note !== null)
    .join('\n')
  drawText(ctx, notes, textBox(ctx, 'end', 0), {
    role: 'body',
    size: body(ctx, 11),
    fit: true,
    minSize: body(ctx, 7),
    color: input.colours.ink,
    align: 'center',
    valign: 'middle',
    lineGap: 3,
  })
  drawText(ctx, input.texts.createdWith, textBox(ctx, 'end', 1), {
    role: 'authors',
    size: body(ctx, 8),
    color: input.colours.ink,
    align: 'center',
    opacity: 0.6,
  })
}
