import { guestbookLayoutOf, guestbookObjectOf } from '../../../../domain/book/bookGuestbook'
import type { FolioEntry } from '../../../../domain/book/bookFolio'
import type { PlanPage } from '../../../../domain/book/bookPlan'
import type { DrawContext } from './context'
import { drawEndpaper } from './endpapers'
import { drawHeroPage } from './bleed'
import { drawChapter } from './chapters'
import { drawQuote } from './guestbook'
import { drawPlainMessages, drawPlainQuote } from './guestbookPlain'
import { drawGuestbookObject } from './guestbookObjects'
import { drawLetters } from './gazette'
import { drawHourFoot } from './furniture'
import { drawMissionOpen, drawMissionSheet } from './missions'
import { drawPaper } from './paper'
import { drawTimeline } from './timeline'
import { drawContactSheet } from './planche'
import { dayPageOf, drawDayPage } from './day'
import { drawStickerPage } from './collection'
import { drawFavourites, drawPhoto, drawWideHalf } from './photos'
import { underGridOf } from './gridCaption'
import { drawFolio } from './folio'
import { folioSideOf, hasFolio } from '../../../../domain/book/bookFolio'
import { drawDedication, drawEnd, drawStats, drawTextPage, drawThanks, drawTitlePage } from './textPages'

// ------------------------------------------------------------- one page --

/** Draws one page of the plan, or of its printer version, on the page `ctx.doc` just opened. */
export const drawPage = async (
  ctx: DrawContext,
  page: PlanPage,
  options: {
    readonly firstMessages: boolean
    readonly half?: 'left' | 'right'
    readonly leaf?: number
    /** Spec 53, P6: the page's number in the plan and the name of its part of the book. */
    readonly folio?: FolioEntry | undefined
  },
): Promise<void> => {
  await drawPaper(ctx)
  const number = options.folio?.number
  const numbered = number !== undefined && hasFolio(page.template, ctx.input.style)
  const footMarkSide = numbered && folioSideOf(number) === 'right' ? 'left' : 'right'
  // Spec 53: a caption the facing opening quotes is not written under its photograph too.
  const quoted = ctx.quoted?.get(page)
  const texts =
    quoted === undefined
      ? ctx.texts
      : {
          ...ctx.texts,
          captions: ctx.texts.captions.map((caption, i) =>
            quoted.has(page.slots[i]!.photoId) ? null : caption,
          ),
        }
  await drawBody({ ...ctx, texts, footMarkSide }, page, options)
  // Spec 49, PR 5: the hour of the page's first photograph, when the host asked for it.
  drawHourFoot(ctx, page, options.folio?.number)
  // Spec 53, P10: a photograph over the whole page carries no number.
  if (options.folio !== undefined && dayPageOf(ctx, page)?.photo == null) drawFolio(ctx, page, options.folio)
}

const guestbookOf = ({ input }: DrawContext) =>
  input.guestbook ?? guestbookObjectOf(input.style.id, undefined)

const drawBody = async (
  ctx: DrawContext,
  page: PlanPage,
  options: {
    readonly firstMessages: boolean
    readonly half?: 'left' | 'right'
    readonly leaf?: number
    readonly folio?: FolioEntry | undefined
  },
): Promise<void> => {
  const { texts, input } = ctx
  switch (page.template) {
    case 'title':
      return drawTitlePage(ctx)
    case 'contents':
    case 'stats': {
      // Spec 53, P10: the two halves of the day's timeline; a stats page it leaves alone shows the figures.
      const day = dayPageOf(ctx, page)
      if (day !== null) return drawDayPage(ctx, day)
      return page.template === 'stats' ? drawStats(ctx) : undefined
    }
    case 'chapter':
      return drawChapter(ctx, page, false)
    case 'quote':
      return guestbookOf(ctx) === 'plain' ? drawPlainQuote(ctx) : drawQuote(ctx)
    case 'messages': {
      const layout = guestbookLayoutOf(guestbookOf(ctx))
      if (layout !== null) return drawGuestbookObject(ctx, layout, options.firstMessages)
      return ctx.input.style.columns ? drawLetters(ctx, options.firstMessages) : drawPlainMessages(ctx, page, options.folio?.number, options.firstMessages)
    }
    case 'thanks':
      return drawThanks(ctx)
    case 'end':
      return drawEnd(ctx)
    case 'favourites':
      return drawFavourites(ctx, page)
    case 'blank':
      return
    case 'timeline':
      return drawTimeline(ctx)
    case 'missionOpen':
      return drawMissionOpen(ctx, page)
    case 'missionSheet':
      return drawMissionSheet(ctx, page)
    case 'endpaper':
      return drawEndpaper(ctx, options.leaf ?? 0)
    case 'dedication':
      return drawDedication(ctx)
    case 'textPage':
      return drawTextPage(ctx, page.id ?? '')
    case 'contactSheet':
      return drawContactSheet(ctx, page)
    case 'sticker6':
      return drawStickerPage(ctx, page)
    case 'bleedPage':
    case 'bleedSpread':
      return drawHeroPage(ctx, page, options.half)
    case 'wide': {
      const id = page.slots[0]!.photoId
      await drawWideHalf(ctx, id, options.half ?? 'left', {
        caption: texts.captions[0] ?? null,
        author: texts.authors[0] ?? null,
        mission: texts.missions[0] ?? null,
        hearts: input.plan.hearts[id] ?? 0,
      })
      if (options.half !== 'right') await drawChapter(ctx, page, true)
      return
    }
    default: {
      const under = underGridOf(ctx, page)
      for (const [i, slot] of page.slots.entries()) {
        await drawPhoto(ctx, slot.photoId, page.template, i, {
          caption: texts.captions[i] ?? null,
          author: texts.authors[i] ?? null,
          mission: texts.missions[i] ?? null,
          time: texts.times[i] ?? null,
          hearts: input.plan.hearts[slot.photoId] ?? 0,
          ...(under === null ? {} : { under: under[i]! }),
        })
      }
    }
  }
}
