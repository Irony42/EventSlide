import { hostBoxMm } from '../../../../domain/book/bookTextBoxes'
import { chapterSubtitleWith, chapterTitleWith } from '../../../../domain/book/bookHostTexts'
import { chapterNumeral, contentsEntries } from '../../../../domain/book/bookContents'
import { chapterBrief, editionsLine, standfirst } from '../../../../domain/book/bookGazette'
import {
  COLUMN_GUTTER_MM,
  COLUMN_TOP_MM,
  SIGNATURE_GAP_MM,
  WORD_GAP_MM,
  LEAD_FRAME,
  LEAD_PAGE,
  composeLead,
  type LeadBox,
  type LeadColumns,
  type LeadMeasure,
  type PlacedWord,
} from '../../../../domain/book/bookGazetteLead'
import type { PlanChapter, PlanPage } from '../../../../domain/book/bookPlan'
import { GAZETTE_TOKENS } from '../../../../domain/book/bookStyles'
import type { PhotoId } from '../../../../domain/shared/ids'
import { drawColumns } from './columns'
import { MM, TRIM_PT, body, drawText, faceFor, noteOrnament, placeOf, thanksHeading, type DrawContext, type Rect } from './context'
import { imageBox, imageFor } from './images'
import { sheetBox } from './furniture'
import type { PhotoExtras } from './photos'
import type { PageTexts } from '../../../../application/ports/bookRenderer'

/**
 * La Gazette (spec 46, 7.3): the book as a newspaper. A masthead front page, a section band and a headline for each
 * chapter, photographs in a white frame with their credit line, the guest book as the readers' letters in two columns,
 * classified ads on the back, the masthead box at the end. Flat vector throughout; one red, the event's colour.
 *
 * Every figure comes from the plan (`bookGazette`): only the words around it are the style's.
 */

const G = GAZETTE_TOKENS
const mm = (value: number): number => (value / 210) * 100

/** A rectangle in millimetres of the cut page, as points on the sheet. */
const at = (ctx: DrawContext, x: number, y: number, w: number, h: number): Rect => sheetBox(ctx, mm(x), mm(y), mm(w), mm(h))

// ------------------------------------------------------------------ furniture --

/** The rule under a masthead and a section band: heavy over light. */
export const doubleRule = (ctx: DrawContext, box: Rect): void => {
  const { doc, input } = ctx
  doc.save().rect(box.x, box.y, box.w, G.ruleHeavy * MM).fill(input.colours.ink).restore()
  doc.save().rect(box.x, box.y + 2 * MM - G.ruleLight * MM, box.w, G.ruleLight * MM).fill(input.colours.ink).restore()
}

/** Two thin rules a hair apart, that close a column of text. */
const closingRule = (ctx: DrawContext, box: Rect): void => {
  const { doc, input } = ctx
  doc.save().rect(box.x, box.y, box.w, G.ruleLight * MM).fill(input.colours.ink).restore()
  doc.save().rect(box.x, box.y + 1.2 * MM - G.ruleLight * MM, box.w, G.ruleLight * MM).fill(input.colours.ink).restore()
}

const hairline = (ctx: DrawContext, box: Rect): void => {
  ctx.doc.save().rect(box.x, box.y, box.w, G.ruleLight * MM).fill(ctx.input.colours.ink).restore()
}

/** A section band: the event's colour, the name of the section on the left, a note on the right, in the palette's ink. */
export const sectionBand = (ctx: DrawContext, box: Rect, left: string, right: string | null): void => {
  const { doc, input } = ctx
  doc.save().rect(box.x, box.y, box.w, box.h).fill(input.colours.accent).restore()
  noteOrnament(ctx, 'band', box)
  const inset = 3 * MM
  // The PDF measures the real fonts and shrinks each text to fit, so its split may differ from the preview's, which
  // estimates widths (BAND_LEFT_SHARE in BookGazette.tsx) and keeps more of the band for the note.
  let shareLeft = right === null ? 1 : 0.62
  if (right !== null) {
    // A note too long for its share even at the floor size (a programme moment's place) takes what the name leaves.
    doc.font(faceFor(ctx, 'authors', right)).fontSize(7)
    if (doc.widthOfString(right) > box.w * (1 - shareLeft) - inset) {
      doc.font(faceFor(ctx, 'authors', left)).fontSize(11)
      shareLeft = Math.min(shareLeft, (doc.widthOfString(left) + 2 * inset) / box.w)
    }
  }
  drawText(ctx, left, { x: box.x + inset, y: box.y, w: box.w * shareLeft - inset - (right === null ? inset : 0), h: box.h }, {
    role: 'authors',
    size: 11,
    color: input.colours.accentInk,
    noBreak: true,
    minSize: 7,
    valign: 'middle',
  })
  if (right !== null) {
    drawText(ctx, right, { x: box.x + box.w * shareLeft, y: box.y, w: box.w * (1 - shareLeft) - inset, h: box.h }, {
      role: 'authors',
      size: 11,
      color: input.colours.accentInk,
      noBreak: true,
      minSize: 7,
      align: 'right',
      valign: 'middle',
    })
  }
}

/** The credit line of a photograph: "Photo: Léa, 21:47", the name never cut at its hyphen. */
export const bylineOf = (ctx: DrawContext, extras: Pick<PhotoExtras, 'author' | 'time'>): string =>
  extras.time === null || extras.time === undefined
    ? ''
    : ctx.input.texts.gazette.byline(extras.author, extras.time)

// ------------------------------------------------------------------- photographs --

/**
 * A photograph in its white frame: whole, never cropped, the frame hugging it and centred in the slot, its credit line under
 * the frame and, on a large slot, its caption in italic under that.
 */
export const drawWhiteFrame = async (
  ctx: DrawContext,
  id: PhotoId,
  slot: Rect,
  extras: PhotoExtras,
): Promise<void> => {
  const { doc, input } = ctx
  const large = slot.w >= 0.5 * TRIM_PT
  const pad = (large ? G.frameWidth : 1.1) * MM
  const bylineH = large ? 14 : 10
  const captionH = placeOf(ctx, slot, false, extras.caption !== null).box?.h ?? 0
  const room = bylineH + 3 + (captionH > 0 ? captionH + 3 : 0)
  const avail: Rect = { x: slot.x + pad, y: slot.y + pad, w: slot.w - 2 * pad, h: Math.max(slot.h - room - 2 * pad, 6 * MM) }
  const image = await imageFor(ctx, id, avail, 'contain', slot.w / slot.h)
  const photo = imageBox(image, avail)
  const frame: Rect = { x: photo.x - pad, y: photo.y - pad, w: photo.w + 2 * pad, h: photo.h + 2 * pad }
  doc.save().rect(frame.x, frame.y, frame.w, frame.h).fill(G.frame).restore()
  doc.save().rect(frame.x, frame.y, frame.w, frame.h).lineWidth(G.frameLine * MM).strokeColor(input.colours.ink).stroke().restore()
  noteOrnament(ctx, 'frame', frame)
  doc.image(image.jpeg, photo.x, photo.y, { width: photo.w, height: photo.h })
  const credit = bylineOf(ctx, extras)
  let y = frame.y + frame.h + 3
  if (credit !== '') {
    drawText(ctx, credit, { x: slot.x, y, w: slot.w, h: bylineH }, {
      role: 'authors',
      size: large ? 9 : 7,
      color: input.colours.ink,
      noBreak: true,
      minSize: 6,
      align: 'center',
    })
    y += bylineH + 3
  }
  if (captionH > 0 && extras.caption !== null) {
    drawText(ctx, extras.caption, { x: slot.x, y, w: slot.w, h: captionH }, {
      role: 'caption',
      size: 12.5,
      fit: true,
      minSize: 8,
      color: input.colours.ink,
      align: 'center',
    })
  }
}

// ---------------------------------------------------------------------- front --

/** The cover photograph's own credit line is not in the page texts: the cover carries it. */
const coverExtras = (ctx: DrawContext): PhotoExtras => ({
  caption: null,
  author: ctx.input.cover.photoAuthor ?? null,
  mission: null,
  hearts: 0,
  time: ctx.input.cover.photoTime ?? null,
})

/** The largest size, from `size` down to `min`, at which the text is one line in `width` points. */
const sizeFitting = (ctx: DrawContext, text: string, role: 'authors' | 'body', width: number, size: number, min: number): number => {
  const { doc } = ctx
  doc.font(faceFor(ctx, role, text))
  let at = size
  doc.fontSize(at)
  while (at > min && doc.widthOfString(text) > width) {
    at -= 0.25
    doc.fontSize(at)
  }
  return at
}

/** The grid of sections at the foot of the front page: each one's name and its hours and count, four to a row, one size for all. */
const drawSectionGrid = (ctx: DrawContext, box: Rect): void => {
  const { input } = ctx
  const gap = 5 * MM
  const columns = 4
  const cell = (box.w - gap * (columns - 1)) / columns
  const rowH = 11 * MM
  // A book has eight sections at most (MAX_CHAPTERS), the grid's two rows: every one is listed.
  /** A programme label too wide for a cell at the floor size gives way to the time-of-day title there (it is whole in the contents and on its opener). */
  const nameIn = (chapter: PlanChapter): string => {
    const named = `${chapterNumeral(chapter.index)} · ${chapterTitleWith(chapter, input.language, input.host, input.programme)}`
    ctx.doc.font(faceFor(ctx, 'authors', named)).fontSize(6.5)
    return ctx.doc.widthOfString(named) > cell
      ? `${chapterNumeral(chapter.index)} · ${chapterTitleWith({ ...chapter, programmeMomentId: undefined }, input.language, input.host)}`
      : named
  }
  const cells = input.plan.chapters.map((chapter) => ({
    title: nameIn(chapter),
    // The grid is a summary in cells 29 mm wide: the hours and the count only, never a programme moment's place
    // (a subtitle the host wrote still shows).
    subtitle: chapterSubtitleWith(chapter, input.timeZone, input.language, input.host),
  }))
  let size = 9
  for (const c of cells) {
    size = Math.min(size, sizeFitting(ctx, c.title, 'authors', cell, 9, 6.5))
    size = Math.min(size, sizeFitting(ctx, c.subtitle, 'body', cell, 9, 6.5))
  }
  cells.forEach((c, i) => {
    const x = box.x + (i % columns) * (cell + gap)
    const y = box.y + Math.floor(i / columns) * rowH
    drawText(ctx, c.title, { x, y, w: cell, h: 13 }, { role: 'authors', size, color: input.colours.ink, noBreak: true, minSize: size })
    drawText(ctx, c.subtitle, { x, y: y + 12, w: cell, h: 13 }, { role: 'body', size, color: input.colours.ink, noBreak: true, minSize: size })
  })
}

/** The front page: the masthead (nameplate between two ears), the headline, the standfirst, the photograph, the sections. */
export const drawMastheadCover = async (ctx: DrawContext, id: PhotoId | null): Promise<void> => {
  const { doc, input } = ctx
  const words = input.texts.gazette
  const { plan } = input
  const ear = (x: number, first: string, second: string): void => {
    const box = at(ctx, x, 12, 38, 19)
    doc.save().rect(box.x, box.y, box.w, box.h).lineWidth(G.ruleLight * MM).strokeColor(input.colours.ink).stroke().restore()
    noteOrnament(ctx, 'ear', box)
    const inner = 2 * MM
    for (const [row, line] of [first, second].entries()) {
      drawText(ctx, line, { x: box.x + inner, y: box.y + 2.2 * MM + row * 6.4 * MM, w: box.w - 2 * inner, h: 12 }, {
        role: 'authors',
        size: 9,
        color: input.colours.ink,
        noBreak: true,
        minSize: 6,
      })
    }
  }
  ear(15, words.issue, words.edition)
  ear(157, input.texts.photoCount(plan.counts.photos), words.guests(plan.counts.photographers))
  drawText(ctx, words.name, at(ctx, 57, 8, 96, 26), {
    role: 'title',
    size: 54,
    color: input.colours.ink,
    noBreak: true,
    minSize: 22,
    align: 'center',
    valign: 'middle',
  })
  doubleRule(ctx, at(ctx, 15, 36, 180, 2))
  drawText(ctx, input.cover.subtitle, at(ctx, 15, 41, 180, 9), {
    role: 'authors',
    size: 9,
    fit: true,
    minSize: 6.5,
    color: input.colours.ink,
  })
  const editions = editionsLine(plan, input.timeZone, input.language)
  if (editions !== null) {
    drawText(ctx, editions, at(ctx, 15, 50.5, 180, 5), {
      role: 'body',
      size: 9,
      color: input.colours.ink,
      noBreak: true,
      minSize: 6.5,
    })
  }
  hairline(ctx, at(ctx, 15, 57, 180, 0.3))
  sectionBand(ctx, at(ctx, 15, 59, 44, 6), words.front, null)
  const lead = id !== null && ctx.has(id)
  if (lead) {
    // The standfirst follows the headline closely and the photograph takes all the height they leave.
    const headlineH = drawText(ctx, input.cover.title, at(ctx, 15, 67, 180, 31), {
      role: 'title',
      size: 34,
      fit: true,
      minSize: 16,
      color: input.colours.ink,
    })
    const standY = 67 + headlineH / MM + 2
    const standH = drawText(ctx, standfirst(plan, input.language), at(ctx, 15, standY, 180, 13), {
      role: 'caption',
      size: 12.5,
      fit: true,
      minSize: 8,
      color: input.colours.ink,
    })
    const photoY = standY + standH / MM + 3
    await drawWhiteFrame(ctx, id, at(ctx, 15, photoY, 180, 177 - photoY), coverExtras(ctx))
    hairline(ctx, at(ctx, 15, 178, 180, 0.3))
    drawSectionGrid(ctx, at(ctx, 15, 181, 180, 19))
  } else {
    drawText(ctx, input.cover.title, at(ctx, 15, 68, 180, 62), {
      role: 'title',
      size: 54,
      fit: true,
      minSize: 22,
      color: input.colours.ink,
    })
    drawText(ctx, standfirst(plan, input.language), at(ctx, 15, 134, 180, 18), {
      role: 'caption',
      size: 12.5,
      fit: true,
      minSize: 8,
      color: input.colours.ink,
    })
    hairline(ctx, at(ctx, 15, 160, 180, 0.3))
    drawSectionGrid(ctx, at(ctx, 15, 165, 180, 34))
  }
}

// ----------------------------------------------------------------------- back --

/** The back cover: the nameplate, "In this issue" with its dotted leaders, the classified ads, the title and the mention. */
export const drawMastheadBack = (ctx: DrawContext): void => {
  const { doc, input } = ctx
  const words = input.texts.gazette
  drawText(ctx, words.name, at(ctx, 15, 14, 180, 22), {
    role: 'title',
    size: 34,
    color: input.colours.ink,
    noBreak: true,
    minSize: 16,
    align: 'center',
    valign: 'middle',
  })
  doubleRule(ctx, at(ctx, 15, 40, 180, 2))
  drawText(ctx, words.inIssue, at(ctx, 15, 46, 120, 8), {
    role: 'authors',
    size: 14,
    color: input.colours.ink,
    noBreak: true,
    minSize: 9,
  })
  const rows = contentsEntries(input.plan, input.language, input.host, input.programme)
  const list = at(ctx, 15, 57, 180, 66)
  const step = Math.min(15, list.h / Math.max(1, rows.length))
  const size = Math.min(10.5, step * 0.62)
  rows.forEach((row, i) => {
    const y = list.y + i * step
    const numberW = 26
    const labelW = list.w - numberW - 24
    drawText(ctx, row.label, { x: list.x, y, w: labelW, h: step }, {
      role: 'body',
      size,
      color: input.colours.ink,
      noBreak: true,
      minSize: 6.5,
    })
    drawText(ctx, String(row.page), { x: list.x + list.w - numberW, y, w: numberW, h: step }, {
      role: 'authors',
      size,
      color: input.colours.ink,
      noBreak: true,
      minSize: 6.5,
      align: 'right',
    })
    // The leader starts after the label, as drawn (it may have shrunk), never under it.
    const drawn = sizeFitting(ctx, row.label, 'body', labelW, size, 6.5)
    doc.font(faceFor(ctx, 'body', row.label)).fontSize(drawn)
    const start = list.x + Math.min(doc.widthOfString(row.label), labelW) + 6
    const end = list.x + list.w - numberW - 4
    if (end - start > 12) {
      doc.save().moveTo(start, y + step * 0.72).lineTo(end, y + step * 0.72)
        .dash(0.5, { space: 2.2 }).lineWidth(0.6).strokeColor(input.colours.ink).stroke().restore()
    }
  })
  closingRule(ctx, at(ctx, 15, 128, 180, 1.2))
  drawText(ctx, words.classifieds, at(ctx, 15, 133, 180, 7), {
    role: 'authors',
    size: 11,
    color: input.colours.ink,
    noBreak: true,
    minSize: 7,
  })
  const back = input.host?.back ?? null
  if (back !== null) {
    // The host's own words take the place of the three small ads, in a frame like theirs.
    const room = hostBoxMm('gazette', 'back')
    const box = at(ctx, room.x, room.y, room.w, room.h)
    doc.save().rect(box.x, box.y, box.w, box.h).fill(G.frame).restore()
    doc.save().rect(box.x, box.y, box.w, box.h).lineWidth(G.ruleLight * MM).strokeColor(input.colours.ink).stroke().restore()
    noteOrnament(ctx, 'ad', box)
    const inner = 2.4 * MM
    drawText(ctx, back, { x: box.x + inner, y: box.y + inner, w: box.w - 2 * inner, h: box.h - 2 * inner }, {
      role: 'body',
      size: 11,
      fit: true,
      minSize: Math.max(7, input.style.minBodySize),
      color: input.colours.ink,
      lineGap: 1,
    })
  }
  const gap = 4 * MM
  const cell = (list.w - 2 * gap) / 3
  for (const [i, ad] of back === null ? words.ads.entries() : []) {
    const box: Rect = { x: list.x + i * (cell + gap), y: at(ctx, 0, 142, 0, 0).y, w: cell, h: 34 * MM }
    doc.save().rect(box.x, box.y, box.w, box.h).fill(G.frame).restore()
    doc.save().rect(box.x, box.y, box.w, box.h).lineWidth(G.ruleLight * MM).strokeColor(input.colours.ink).stroke().restore()
    noteOrnament(ctx, 'ad', box)
    const inner = 2.4 * MM
    drawText(ctx, ad, { x: box.x + inner, y: box.y + inner, w: box.w - 2 * inner, h: box.h - 2 * inner }, {
      role: 'body',
      size: 9.5,
      fit: true,
      minSize: 6.5,
      color: input.colours.ink,
      lineGap: 1,
    })
  }
  drawText(ctx, input.cover.title, at(ctx, 15, 182, 180, 6), {
    role: 'authors',
    size: 9,
    color: input.colours.ink,
    fit: true,
    minSize: 6.5,
  })
  drawText(ctx, input.texts.createdWith, at(ctx, 25, 192, 160, 5), {
    role: 'authors',
    size: body(ctx, 8),
    color: input.colours.ink,
    align: 'center',
    opacity: 0.6,
  })
}

// ------------------------------------------------------------------- sections --

/** The print of the lead photograph: cropped to the box the page gives it, in its white frame. */
const drawLeadPrint = async (ctx: DrawContext, id: PhotoId, box: LeadBox): Promise<void> => {
  const { doc, input } = ctx
  const photo = at(ctx, box.x, box.y, box.w, box.h)
  const frame = at(ctx, box.x - LEAD_FRAME, box.y - LEAD_FRAME, box.w + 2 * LEAD_FRAME, box.h + 2 * LEAD_FRAME)
  const image = await imageFor(ctx, id, photo, 'cover')
  doc.save().rect(frame.x, frame.y, frame.w, frame.h).fill(G.frame).restore()
  doc.save().rect(frame.x, frame.y, frame.w, frame.h).lineWidth(G.frameLine * MM).strokeColor(input.colours.ink).stroke().restore()
  noteOrnament(ctx, 'frame', frame)
  doc.image(image.jpeg, photo.x, photo.y, { width: photo.w, height: photo.h })
}

/** A section's opening page (spec 53, P14): band, headline, the facts, the lead photograph and the columns. */
export const drawBandeau = async (ctx: DrawContext, page: PlanPage): Promise<void> => {
  const { input, texts } = ctx
  const chapter = input.plan.chapters[page.chapter ?? 0]
  if (chapter === undefined) return
  const title = chapterTitleWith(chapter, input.language, input.host, input.programme)
  sectionBand(
    ctx,
    at(ctx, 12.6, 12.6, 184.8, 9),
    `${input.texts.gazette.name} · ${chapterNumeral(chapter.index)}`,
    chapterSubtitleWith(chapter, input.timeZone, input.language, input.host, input.programme),
  )
  doubleRule(ctx, at(ctx, 12.6, 24, 184.8, 2))
  const { headline, dek } = LEAD_PAGE
  drawText(ctx, title, at(ctx, headline.x, headline.y, headline.w, headline.h), {
    role: 'title',
    size: 40,
    fit: true,
    minSize: 20,
    color: input.colours.ink,
  })
  const brief = chapterBrief(input.plan, page.chapter ?? 0, input.timeZone, input.language)
  drawText(ctx, brief.join(' '), at(ctx, dek.x, dek.y, dek.w, dek.h), {
    role: 'caption',
    size: 11,
    fit: true,
    minSize: 7.5,
    color: input.colours.ink,
  })

  const id = page.slots[0]?.photoId
  const caption = texts.captions[0] ?? null
  // The measure of `drawText`, so no word placed here runs past its column.
  const measure: LeadMeasure = (r) => {
    ctx.doc.font(faceFor(ctx, r.role, r.text)).fontSize(r.size)
    return ctx.doc.heightOfString(r.text, { width: r.width })
  }
  const lead = composeLead(
    texts.lead?.aspect ?? null,
    caption,
    texts.lead?.words ?? [],
    measure,
  )
  if (id !== undefined && lead.photo !== null) {
    await drawLeadPrint(ctx, id, lead.photo)
    const byline = bylineOf(ctx, { author: texts.authors[0] ?? null, time: texts.times[0] ?? null })
    if (byline !== '' && lead.byline !== null) {
      drawText(ctx, byline, at(ctx, lead.byline.x, lead.byline.y, lead.byline.w, lead.byline.h), {
        role: 'authors',
        size: 9,
        color: input.colours.ink,
        noBreak: true,
        minSize: 6,
        align: 'center',
      })
    }
    if (caption !== null && lead.caption !== null) {
      drawText(ctx, caption, at(ctx, lead.caption.x, lead.caption.y, lead.caption.w, lead.caption.h), {
        role: 'caption',
        size: 12.5,
        fit: true,
        minSize: 8,
        color: input.colours.ink,
        align: 'center',
      })
    }
  }
  if (lead.columns !== null) drawLeadColumns(ctx, lead.words, lead.columns)
}

/** The words under or beside the lead photograph, each followed by its author, a hairline between two. */
const drawLeadColumns = (
  ctx: DrawContext,
  words: readonly PlacedWord[],
  box: LeadColumns,
): void => {
  const { input } = ctx
  const columnW = (box.w - COLUMN_GUTTER_MM * (box.count - 1)) / box.count
  hairline(ctx, at(ctx, box.x, box.y, box.w, G.ruleLight))
  for (let column = 0; column < box.count; column += 1) {
    const x = box.x + column * (columnW + COLUMN_GUTTER_MM)
    let y = box.y + COLUMN_TOP_MM
    const set = words.filter((word) => word.column === column)
    for (const [i, word] of set.entries()) {
      const room = (h: number): Rect => at(ctx, x, y, columnW, h)
      y +=
        drawText(ctx, word.text, room(box.y + box.h - y), {
          role: 'body',
          size: box.size,
          color: input.colours.ink,
        }) / MM
      if (word.author !== null) {
        y += SIGNATURE_GAP_MM
        y +=
          drawText(ctx, `— ${word.author}`, room(box.y + box.h - y), {
            role: 'authors',
            size: box.signatureSize,
            color: input.colours.ink,
          }) / MM
      }
      if (i < set.length - 1) hairline(ctx, at(ctx, x, y + WORD_GAP_MM / 2, columnW, G.ruleLight))
      y += WORD_GAP_MM
    }
  }
}

const paragraphsOf = (words: PageTexts['messages']): string[] =>
  words.flatMap((word) => [
    ...word.text.split('\n').filter((line) => line.trim() !== ''),
    ...(word.author === null ? [] : [`— ${word.author}`]),
  ])


/** The readers' letters: a band, then the guest book flowing in two columns. */
export const drawLetters = (ctx: DrawContext, first: boolean): void => {
  const { input, texts } = ctx
  sectionBand(
    ctx,
    at(ctx, 12.6, 12.6, 184.8, 9),
    input.texts.gazette.letters,
    first ? `${input.plan.includedMessages.toLocaleString(input.language)} ${input.texts.statMessages}` : null,
  )
  doubleRule(ctx, at(ctx, 12.6, 24, 184.8, 2))
  const names = new Set(texts.messages.flatMap((message) => (message.author === null ? [] : [`— ${message.author}`])))
  drawColumns(ctx, paragraphsOf(texts.messages), at(ctx, 12.6, 30, 184.8, 165), {
    role: 'body',
    size: 10.5,
    minSize: input.style.minBodySize,
    color: input.colours.ink,
    columns: 2,
    gutter: G.gutter * MM,
    rule: input.colours.ink,
    lineGap: 1.5,
    paragraphGap: 5,
    keepWhole: (paragraph) => names.has(paragraph),
    keepWithPrevious: (paragraph) => names.has(paragraph),
  })
}

/** The last page but one: the thanks, then the masthead box ("l'ours") with its mentions in two columns. */
export const drawOurs = (ctx: DrawContext): void => {
  const { input, texts } = ctx
  const words = input.texts.gazette
  sectionBand(ctx, at(ctx, 12.6, 12.6, 184.8, 9), words.ours, null)
  doubleRule(ctx, at(ctx, 12.6, 24, 184.8, 2))
  const named = texts.photographers
  drawText(ctx, thanksHeading(ctx), at(ctx, 12.6, 30, 184.8, 30), {
    role: 'title',
    size: 28,
    fit: true,
    minSize: 14,
    color: input.colours.ink,
  })
  // One photographer per line, in columns filled top to bottom. Each line is drawn whole (never wrapped), so a name
  // and its count are never split, nor a compound name at its hyphen; the size is the one every line fits.
  const items = named.map((p) => `${p.name} (${p.photoCount})`)
  const list = at(ctx, 12.6, 64, 184.8, 84)
  const gutter = G.gutter * MM
  const max = body(ctx, 12)
  const min = body(ctx, 7)
  const gap = 3
  const rowsAt = (size: number): number => Math.floor((list.h + gap) / (size * 1.25 + gap))
  // Three columns; four, then five, for a very long guest list.
  let columns: number
  let cell = 0
  let size = max
  for (columns = 3; columns <= 5; columns += 1) {
    cell = (list.w - gutter * (columns - 1)) / columns
    size = max
    for (const item of items) size = Math.min(size, sizeFitting(ctx, item, 'body', cell, max, min))
    while (size > min && Math.ceil(items.length / columns) > rowsAt(size)) size -= 0.5
    if (Math.ceil(items.length / columns) <= rowsAt(size)) break
  }
  const rows = Math.max(1, Math.ceil(items.length / columns))
  items.forEach((item, i) => {
    const column = Math.floor(i / rows)
    drawText(ctx, item, { x: list.x + column * (cell + gutter), y: list.y + (i % rows) * (size * 1.25 + gap), w: cell, h: size * 1.25 + 2 }, {
      role: 'body',
      size,
      color: input.colours.ink,
      noBreak: true,
      minSize: size,
    })
  })
  closingRule(ctx, at(ctx, 12.6, 156, 184.8, 1.2))
  drawColumns(ctx, [words.made, words.circulation], at(ctx, 12.6, 162, 184.8, 30), {
    role: 'body',
    size: 10.5,
    minSize: body(ctx, 9),
    color: input.colours.ink,
    columns: 2,
    gutter: G.gutter * MM,
    rule: input.colours.ink,
  })
}

/** The closing page: the sign-off in the headline face, then the notes and the mention. */
export const drawSignoff = (ctx: DrawContext): void => {
  drawText(ctx, ctx.input.texts.gazette.signoff, at(ctx, 15, 30, 180, 24), {
    role: 'title',
    size: 30,
    fit: true,
    minSize: 16,
    color: ctx.input.colours.ink,
    align: 'center',
  })
  doubleRule(ctx, at(ctx, 60, 58, 90, 2))
  const endNote = ctx.input.host?.endNote ?? null
  if (endNote !== null) {
    const room = hostBoxMm('gazette', 'endNote')
    drawText(ctx, endNote, at(ctx, room.x, room.y, room.w, room.h), {
      role: 'body',
      size: 11,
      fit: true,
      minSize: Math.max(7, ctx.input.style.minBodySize),
      color: ctx.input.colours.ink,
      align: 'center',
      lineGap: 1,
    })
  }
}
