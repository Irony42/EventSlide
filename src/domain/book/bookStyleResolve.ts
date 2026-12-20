import type { BookDesignOptions } from './bookOptionsV2'
import {
  BOOK_STYLE_DEFS,
  type BookCover,
  type BookChapterOpener,
  type BookStyleDef,
} from './bookStyles'

/**
 * Spec 49, 5.3: the style that a book is drawn with. A style supplies the value of `auto`; an option the host chose
 * replaces it. The drawing and the preview read this and nothing else, so an absent option is the style as it always was.
 * The three tests that hold to the style's own identity (`loud`, kraft paper, full bleed) stay on `style.id`.
 */

const COVER_OF_CHOICE: Readonly<
  Record<Exclude<NonNullable<BookDesignOptions['cover']>, 'auto'>, BookCover>
> = {
  plain: 'plain',
  photoFull: 'photoFull',
  cloth: 'cloth',
  masthead: 'masthead',
  typeBig: 'typeBig',
  cahier: 'cahier',
  roll: 'roll',
}

const OPENER_OF_CHOICE: Readonly<
  Record<Exclude<NonNullable<BookDesignOptions['opener']>, 'auto'>, BookChapterOpener>
> = {
  hour: 'hour',
  contact: 'contact',
  bandeau: 'bandeau',
  glassine: 'glassine',
  tab: 'tab',
  flat: 'flat',
}

export const resolveStyleDef = (
  style: BookStyleDef | BookStyleDef['id'],
  options: Pick<BookDesignOptions, 'cover' | 'opener'>,
): BookStyleDef => {
  const def = typeof style === 'string' ? BOOK_STYLE_DEFS[style] : style
  const cover =
    options.cover === undefined || options.cover === 'auto'
      ? def.cover
      : COVER_OF_CHOICE[options.cover]
  const chapterOpener =
    options.opener === undefined || options.opener === 'auto'
      ? def.chapterOpener
      : OPENER_OF_CHOICE[options.opener]
  if (cover === def.cover && chapterOpener === def.chapterOpener) return def
  return { ...def, cover, chapterOpener }
}
