import type { BookPreviewDto } from '../../../lib/api/dto'
import type { UiText } from '../../../lib/i18n/translations'
import type { Sheet, Spread } from './bookSpreads'

/** A run of miniatures of the strip, `[from, to[` in the spreads, under one name. */
export interface StripGroup {
  readonly name: string
  readonly from: number
  readonly to: number
}

const chapterOf = (sheet: Sheet | null): number | null =>
  sheet?.kind === 'page' ? sheet.page.chapter : null

/**
 * The strip gathered by chapter (spec 53, P15): the faces before the first chapter are the opening, each chapter
 * of the plan is a group, what follows the last one is the end. A spread where a chapter starts goes with the
 * chapter that starts; a page of no chapter between two of them stays with the one before.
 */
export const stripGroups = (
  spreads: readonly Spread[],
  preview: BookPreviewDto,
  text: UiText,
): readonly StripGroup[] => {
  const chapters = spreads.map((spread) => chapterOf(spread.right) ?? chapterOf(spread.left))
  const last = chapters.reduce<number>((at, chapter, i) => (chapter === null ? at : i), -1)
  let current: number | null = null
  let key = ''
  return chapters.reduce<StripGroup[]>((groups, chapter, i) => {
    if (chapter !== null) current = chapter
    const next = current === null ? 'start' : i > last ? 'end' : String(current)
    const open = groups[groups.length - 1]
    if (open !== undefined && next === key) return [...groups.slice(0, -1), { ...open, to: i + 1 }]
    key = next
    const name =
      next === 'start'
        ? text.bookPage.stripStart
        : next === 'end'
          ? text.bookPage.stripEnd
          : (preview.chapters[current ?? 0]?.title ?? '')
    return [...groups, { name, from: i, to: i + 1 }]
  }, [])
}
