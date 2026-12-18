/**
 * The drawing of one page (spec 26, section 6). **The renderer decides nothing**: it reads the plan
 * and the style and puts what they say where they say, in points.
 *
 * A page is a square: 210 mm to the cut. For the printer version the same page is drawn on 216 mm,
 * the cut inset by 3 mm, so that what bleeds runs into the extra millimetres and everything else is
 * where it is on screen. The geometry is the template's, in percent of the cut page.
 *
 * The drawing is split by surface (spec 46, B1), under `draw/`: `context` (geometry, text, the trace),
 * `images`, `paper`, `photos`, `textPages` (title, contents, stats, thanks, end), `chapters`,
 * `guestbook` (the quote and the messages), `covers` and `page` (which page draws what). This file
 * is the one door the rest of the server uses.
 */
export {
  AUTHOR_LINE,
  BLEED_PT,
  MESSAGE_FONT_SIZE,
  MM,
  QUOTE_FONT_SIZE,
  TRIM_PT,
  type DrawContext,
  type Mode,
  type TextTrace,
} from './draw/context'
export { drawBackCover, drawFrontCover } from './draw/covers'
export { drawPaper } from './draw/paper'
export { drawPage } from './draw/page'
export { polaroidFrame, polaroidRoom } from './draw/photos'
export { facesOf } from './bookFonts'
