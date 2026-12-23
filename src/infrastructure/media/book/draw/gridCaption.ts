import {
  creditLineOf,
  layoutUnderGrid,
  writesUnderGrid,
  type GridCell,
} from '../../../../domain/book/bookGridCaption'
import type { PlanPage } from '../../../../domain/book/bookPlan'
import { slotForStyle } from '../../../../domain/book/bookSlots'
import { fitText, type DrawContext } from './context'

/** Spec 53, P9: the cells of a page of several photographs that writes its words under them, or `null`. */
export const underGridOf = (ctx: DrawContext, page: PlanPage): readonly GridCell[] | null => {
  const { input, texts, doc } = ctx
  const style = input.style
  if (!writesUnderGrid(style.id, page.template)) return null
  return layoutUnderGrid(
    page.slots.map((_, i) => slotForStyle(style, page.template, i)),
    page.slots.map((_, i) => {
      const mission = style.missionOverlay ? (texts.missions[i] ?? null) : null
      return {
        caption: texts.captions[i] ?? (mission === null ? null : input.texts.mission(mission)),
        credit: creditLineOf(texts.authors[i] ?? null, texts.times[i] ?? null),
      }
    }),
    // The measure of `drawText` itself.
    (role, text, width, size) => {
      const { height } = fitText(ctx, text, { w: width, h: Number.MAX_SAFE_INTEGER }, {
        role,
        size,
        color: input.colours.ink,
      })
      return { height, lineHeight: doc.currentLineHeight(true) }
    },
  )
}
