import { contentsEntries } from '../../../../domain/book/bookContents'
import { dedicationRole, hostBoxMm } from '../../../../domain/book/bookTextBoxes'
import { MM, TRIM_PT, body, drawText, faceFor, inkAt, loud, thanksHeading, TextOverflowError, type DrawContext, type Rect } from './context'
import { drawCompletion } from './collection'
import { drawClosingPage, drawThankedNames } from './ending'
import { THANKS_HEADING } from '../../../../domain/book/bookThanks'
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

/** The floor of a contents entry, in points: below it the list is reported as overflowing, never drawn over itself. */
const CONTENTS_FLOOR = 8

/** The lines a label takes at a size in a width: the words wrapped as pdfkit does (at spaces and after hyphens). */
const wrappedLines = (ctx: DrawContext, label: string, width: number, size: number): string[] => {
  const { doc } = ctx
  doc.font(faceFor(ctx, 'body', label)).fontSize(size)
  const pieces = label.split(/(?<= )|(?<=-)/)
  const lines: string[] = []
  let current = ''
  const place = (piece: string): void => {
    if (current !== '' && doc.widthOfString((current + piece).trimEnd()) > width) {
      lines.push(current.trimEnd())
      current = ''
    }
    // A piece wider than the column is broken by character, as pdfkit does.
    if (current === '' && doc.widthOfString(piece.trimEnd()) > width && piece.length > 1) {
      let at = 1
      while (at < piece.length && doc.widthOfString(piece.slice(0, at + 1)) <= width) at += 1
      lines.push(piece.slice(0, at))
      place(piece.slice(at))
      return
    }
    current += piece
  }
  for (const piece of pieces) place(piece)
  lines.push(current.trimEnd())
  return lines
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
  const lines = contentsEntries(input.plan, input.language, input.host, input.programme)
  const step = Math.min(26, list.h / Math.max(1, lines.length))
  const numberWidth = 28
  const labelWidth = list.w - numberWidth
  const baseSize = body(ctx, 12)
  // Each entry takes the height it really has: a title that wraps pushes the next entry down. The whole list is laid out at the
  // largest size (down to the floor) at which it fits the page; at the floor, what still does not fit is refused, not drawn over.
  const layout = (size: number): { rows: { label: string[]; height: number }[]; total: number } => {
    const rows = lines.map((line) => {
      const label = wrappedLines(ctx, line.label, labelWidth, size)
      doc.font(faceFor(ctx, 'body', line.label)).fontSize(size)
      const one = doc.currentLineHeight(true)
      const height = label.length === 1 ? (step * size) / baseSize : label.length * one + size * 0.9
      return { label, height }
    })
    return { rows, total: rows.reduce((sum, row) => sum + row.height, 0) }
  }
  let size = baseSize
  let placed = layout(size)
  const floor = Math.min(baseSize, body(ctx, CONTENTS_FLOOR))
  while (placed.total > list.h + 0.01 && size > floor) {
    size -= 0.5
    placed = layout(size)
  }
  if (placed.total > list.h + 0.01 && ctx.strict === true) {
    throw new TextOverflowError(lines.map((line) => line.label).join(' / '), placed.total, list.h, size)
  }
  let y = list.y
  lines.forEach((line, i) => {
    const { label, height } = placed.rows[i]!
    const row: Rect = { x: list.x, y, w: list.w, h: height }
    y += height
    doc.font(faceFor(ctx, 'body', line.label)).fontSize(size)
    const lineHeight = doc.currentLineHeight(true)
    drawText(ctx, line.label, { ...row, w: labelWidth, h: label.length === 1 ? height : label.length * lineHeight + 1 }, {
      role: 'body',
      size,
      color: input.colours.ink,
    })
    // The leader and the number sit on the last line of the entry.
    const lastTop = row.y + (label.length - 1) * lineHeight
    const last = label[label.length - 1] ?? ''
    doc.font(faceFor(ctx, 'body', line.label)).fontSize(size)
    const labelEnd = row.x + Math.min(doc.widthOfString(last), labelWidth - 12)
    const numberX = row.x + row.w - numberWidth
    const baseline = lastTop + (10.5 * size) / 12
    // The dotted leader between the title and its number, on the baseline.
    const leader = inkAt(ctx, input.colours.ink, 0.45)
    doc
      .save()
      .moveTo(labelEnd + 6, baseline)
      .lineTo(numberX - 5, baseline)
      .dash(0.5, { space: 2.6 })
      .lineWidth(0.7)
      .strokeColor(leader.color)
    if (leader.opacity < 1) doc.opacity(leader.opacity)
    doc.stroke().restore()
    drawText(ctx, String(line.page), { x: numberX, y: lastTop, w: numberWidth, h: row.h - (lastTop - row.y) }, {
      role: 'authors',
      size: Math.min(body(ctx, 10), size),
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

export const drawThanks = (ctx: DrawContext): void | Promise<void> => {
  const { input } = ctx
  if (input.style.mount === 'duotone') return drawDuotoneThanks(ctx)
  if (input.style.completionPage) return drawCompletion(ctx)
  if (input.style.ours) return drawOurs(ctx)
  const { x, y, w, h } = THANKS_HEADING.box
  const heading = sheetBox(ctx, x / 2.1, y / 2.1, w / 2.1, h / 2.1)
  drawText(ctx, thanksHeading(ctx), heading, {
    role: 'title',
    size: THANKS_HEADING.size,
    fit: true,
    minSize: THANKS_HEADING.floor,
    color: input.colours.ink,
  })
  drawThankedNames(ctx)
}

export const drawEnd = (ctx: DrawContext): void | Promise<void> => {
  const { input } = ctx
  // Spec 53, P8: the last photograph of the evening takes the page, whatever the style, when there is one big enough.
  const last = input.closing.lastPhoto
  if (last !== undefined && last !== null) return drawClosingPage(ctx, last)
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
