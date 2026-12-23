import type { PlanPage } from '../../../../domain/book/bookPlan'
import {
  MISSION_OPEN,
  MISSION_SHEET,
  missionCells,
  missionHeadSlot,
} from '../../../../domain/book/bookMissions'
import { MISSION_TEXTS, missionCountsOf } from '../../../../domain/book/bookMissionTexts'
import { body, drawText, noteOrnament, toRect, MM, type DrawContext, type Rect } from './context'
import { pastille } from './collection'
import { doubleRule, sectionBand } from './gazette'
import { NOIR_TOKENS } from '../../../../domain/book/bookStyles'
import { giltRule } from './noir'
import { drawDoubledTitle } from './riso'
import { drawPhotoIn } from './photos'
import { rule } from './furniture'

/**
 * The two pages of a mission (spec 49, D3): an opening (label, prompt, how many answered, the most loved answer) and a
 * sheet (the label and the prompt again, small, over the answers as a contact sheet). Each of the eight styles speaks its own
 * way through the same boxes (`MISSION_OPEN`, `MISSION_SHEET`); the photographs are mounted by the style's own mount, in the
 * cells of `missionCells`. The prompt is the guests' content: it is fitted (down to a floor), never cut, never ellipsised.
 */

interface Words {
  readonly kicker: string
  readonly prompt: string | null
  readonly answers: string
  readonly others: string | null
}

const wordsOf = (ctx: DrawContext, page: PlanPage): Words => {
  const texts = MISSION_TEXTS[ctx.input.language]
  const counts = missionCountsOf(ctx.input.plan, page.missionId)
  return {
    kicker: texts.kicker,
    prompt: ctx.texts.missions.find((prompt) => prompt !== null) ?? null,
    answers: texts.answers(counts.total),
    others: counts.others > 0 ? texts.others(counts.others) : null,
  }
}

const box = (ctx: DrawContext, at: { x: number; y: number; w: number; h: number }): Rect => toRect(ctx, at)

/** The style's way to write the label and the prompt in their boxes; answers the height under which the page goes on. */
const heading = (
  ctx: DrawContext,
  words: Words,
  boxes: { readonly kicker: Rect; readonly prompt: Rect },
  big: boolean,
): void => {
  const { input } = ctx
  const style = input.style
  const colours = input.colours
  const align = style.loud ? 'left' : 'center'
  const centre = boxes.kicker.x + boxes.kicker.w / 2
  const size = big ? (style.loud ? 36 : 30) : style.loud ? 22 : 18
  const minSize = big ? 12 : 9
  const label = (color: string, at: Rect = boxes.kicker): void => {
    drawText(ctx, words.kicker, at, {
      role: 'authors',
      kicker: true,
      size: 10,
      color,
      align,
      noBreak: true,
      minSize: 6,
    })
  }
  const prompt = (color: string, at: Rect = boxes.prompt): void => {
    if (words.prompt === null) return
    drawText(ctx, words.prompt, at, {
      role: 'title',
      size,
      fit: true,
      minSize,
      color,
      align,
      valign: big ? 'middle' : 'top',
    })
  }
  switch (style.id) {
    case 'gazette': {
      // A section band of the paper, then the headline under a double rule.
      const band: Rect = { ...boxes.kicker, h: 6.5 * MM }
      sectionBand(ctx, band, words.kicker, big ? words.answers : null)
      doubleRule(ctx, { ...band, y: band.y + band.h + 1.5 * MM, h: 2 * MM })
      prompt(colours.ink, { ...boxes.prompt, y: boxes.prompt.y + 4 * MM, h: boxes.prompt.h - 4 * MM })
      return
    }
    case 'collection': {
      // The yellow pastille of the series, the title under it.
      const width = Math.min(boxes.kicker.w, 34 * MM)
      pastille(ctx, { x: centre - width / 2, y: boxes.kicker.y - 1.5 * MM, w: width, h: 6 * MM }, words.kicker.toUpperCase(), 8)
      prompt(colours.ink, { ...boxes.prompt, y: boxes.prompt.y + 3 * MM, h: boxes.prompt.h - 3 * MM })
      return
    }
    case 'riso': {
      label(colours.accentText)
      // The double print blurs a small title: only from 18 pt on, the sheet's small heading is printed once.
      if (big && words.prompt !== null) {
        drawDoubledTitle(ctx, words.prompt, boxes.prompt, { big: size, small: 24 })
      } else prompt(colours.ink)
      return
    }
    case 'noir': {
      // The accent is too pale in thin letters on black.
      label(NOIR_TOKENS.soft)
      giltRule(ctx, centre, boxes.kicker.y + boxes.kicker.h + 2 * MM, boxes.kicker.w * 0.18)
      prompt(colours.ink, { ...boxes.prompt, y: boxes.prompt.y + 2 * MM, h: boxes.prompt.h - 2 * MM })
      return
    }
    case 'planche': {
      // Marks of a contact sheet: a hairline over the label and one under the prompt, as a frame's edge.
      const { doc } = ctx
      for (const y of [boxes.kicker.y - 1.5 * MM, boxes.prompt.y + boxes.prompt.h + 1 * MM]) {
        doc.save().rect(boxes.kicker.x, y, boxes.kicker.w, 0.5).fill(colours.ink).restore()
        noteOrnament(ctx, 'hairline', { x: boxes.kicker.x, y, w: boxes.kicker.w, h: 0.5 })
      }
      label(colours.accentText)
      prompt(colours.ink)
      return
    }
    case 'magazine': {
      label(colours.accentStrong)
      prompt(colours.ink)
      return
    }
    case 'souvenir': {
      label(colours.accentText)
      prompt(colours.ink)
      return
    }
    default: {
      label(colours.accentText)
      rule(ctx, centre, boxes.kicker.y + boxes.kicker.h + 3 * MM, boxes.kicker.w * 0.12)
      prompt(colours.ink, { ...boxes.prompt, y: boxes.prompt.y + 3 * MM, h: boxes.prompt.h - 3 * MM })
    }
  }
}

/** The opening: the heading, how many answered, and the most loved answer under the style's mount. */
export const drawMissionOpen = async (ctx: DrawContext, page: PlanPage): Promise<void> => {
  const words = wordsOf(ctx, page)
  heading(
    ctx,
    words,
    { kicker: box(ctx, MISSION_OPEN.kicker), prompt: box(ctx, MISSION_OPEN.prompt) },
    true,
  )
  // The gazette's band already carries the count.
  if (ctx.input.style.id !== 'gazette') {
    drawText(ctx, words.answers, box(ctx, MISSION_OPEN.count), {
      role: 'body',
      size: body(ctx, 13),
      fit: true,
      minSize: 7,
      color: ctx.input.colours.ink,
      align: ctx.input.style.loud ? 'left' : 'center',
    })
  }
  const head = page.slots[0]
  if (head === undefined) return
  await drawPhotoIn(ctx, head.photoId, 'grid4', missionHeadSlot(ctx.texts.headAspect ?? null), {
    caption: null,
    author: ctx.texts.authors[0] ?? null,
    mission: null,
    hearts: 0,
    time: ctx.texts.times[0] ?? null,
  })
}

/** The sheet: a small heading, how many more there were, and the answers in the cells of `missionCells`. */
export const drawMissionSheet = async (ctx: DrawContext, page: PlanPage): Promise<void> => {
  const words = wordsOf(ctx, page)
  heading(
    ctx,
    words,
    { kicker: box(ctx, MISSION_SHEET.kicker), prompt: box(ctx, MISSION_SHEET.prompt) },
    false,
  )
  if (words.others !== null) {
    drawText(ctx, words.others, box(ctx, MISSION_SHEET.others), {
      role: 'body',
      size: body(ctx, 9),
      fit: true,
      minSize: 7,
      color: ctx.input.colours.ink,
      align: ctx.input.style.loud ? 'left' : 'center',
      noBreak: true,
    })
  }
  const cells = missionCells(page.slots.length)
  for (const [index, slot] of page.slots.entries()) {
    await drawPhotoIn(ctx, slot.photoId, 'grid4', cells[index]!, {
      caption: null,
      author: ctx.texts.authors[index] ?? null,
      mission: null,
      hearts: 0,
      time: ctx.texts.times[index] ?? null,
    })
  }
}

