import { contentsEntries } from '../../../../domain/book/bookContents'
import { dedicationRole, hostBoxMm } from '../../../../domain/book/bookTextBoxes'
import { MM, TRIM_PT, body, drawText, faceFor, inkAt, loud, thanksHeading, type DrawContext, type Rect } from './context'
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
  const lines = contentsEntries(input.plan, input.language, input.host)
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
  drawText(ctx, thanksHeading(ctx), heading, {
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
  // The Gazette's sign-off draws the host's line itself, between its rule and the notes.
  const endNote = input.style.ours ? null : (input.host?.endNote ?? null)
  if (endNote !== null) {
    const room = hostBoxMm(input.style.id, 'endNote')
    drawText(ctx, endNote, sheetBox(ctx, (room.x / 210) * 100, (room.y / 210) * 100, (room.w / 210) * 100, (room.h / 210) * 100), {
      role: 'body',
      size: body(ctx, 11),
      fit: true,
      minSize: body(ctx, 7),
      color: input.colours.ink,
      align: 'center',
      valign: 'middle',
      lineGap: 3,
    })
  }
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

/** Points between the dedication's words and its rule, and between the rule and the signature. */
export const DEDICATION_RULE_GAP = 12
export const DEDICATION_SIGNATURE_GAP = 8

/** The dedication (spec 47, 4.9): a left-hand page, the words centred in italic where the style has one, the signature under. */
export const drawDedication = (ctx: DrawContext): void => {
  const { input } = ctx
  const dedication = input.host?.dedication
  if (dedication === undefined || dedication === null) return
  const role = dedicationRole(input.style.id)
  const box = textBox(ctx, 'dedication', 0)
  const used = drawText(ctx, dedication.text, box, {
    role,
    size: 15,
    fit: true,
    minSize: Math.max(9, input.style.minBodySize),
    color: input.colours.ink,
    align: 'center',
    valign: 'middle',
    lineGap: 4,
  })
  const room = textBox(ctx, 'dedication', 1)
  // The rule sits a fixed 12 pt under the words, the signature a fixed 8 pt under the rule, whatever the style and however
  // short the words: never lower than its own box, so it stays in the safe zone.
  const ruleY = box.y + (box.h + used) / 2 + DEDICATION_RULE_GAP
  const signature = { ...room, y: Math.min(ruleY + DEDICATION_SIGNATURE_GAP, room.y) }
  if (dedication.signature !== '') rule(ctx, room.x + room.w / 2, ruleY, room.w * 0.3)
  drawText(ctx, dedication.signature, signature, {
    role: 'authors',
    size: body(ctx, 11),
    fit: true,
    minSize: body(ctx, 8),
    color: input.colours.accentText,
    align: 'center',
    kicker: loud(ctx),
  })
}

/** A page of the host's own words: a title and a free text. `id` is the page's, the key of its entry in the draft. */
export const drawTextPage = (ctx: DrawContext, id: string): void => {
  const { input } = ctx
  const page = input.host?.textPages[id]
  if (page === undefined) return
  const heading = textBox(ctx, 'textPage', 0)
  const used = drawText(ctx, page.title, heading, {
    role: 'title',
    size: loud(ctx) ? 30 : 22,
    fit: true,
    minSize: 14,
    color: input.colours.ink,
    align: 'center',
  })
  const bodyBox = textBox(ctx, 'textPage', 1)
  if (page.title !== '') rule(ctx, heading.x + heading.w / 2, heading.y + used + 8, heading.w * 0.2)
  drawText(ctx, page.text, bodyBox, {
    role: 'body',
    size: body(ctx, 12),
    fit: true,
    minSize: Math.max(8, input.style.minBodySize),
    color: input.colours.ink,
    lineGap: 3,
  })
}
