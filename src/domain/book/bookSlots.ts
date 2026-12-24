import type { BookStyleDef } from './bookStyles'
import { FOLIO_CLEAR_Y } from './bookFolio'
import { PRINT_TRIM_MM } from './bookPrint'
import { isHeroTemplate, onSharedLines } from './bookHeroPage'
import { BANDEAU_SLOT, BOOK_TEMPLATES, type TemplateId, type TemplateSlot } from './bookTemplates'

/**
 * The slot a template gives a photograph in a style: `full` is a `single` (`fullTemplate: 'single'`, Classique) or inset
 * (`'inset'`, Souvenir), and the grids of a style that bleeds (Magazine) have hairline gutters, each cell growing
 * by 0.7 % on every side
 * (but the foot of the lowest row, which leaves the folio's line clear: spec 53, P6). In percent of the cut page (a double page for `wide`).
 *
 * Shared by the PDF drawing and by the host's preview, so a photograph sits where the book puts it.
 */
export const slotForStyle = (
  style: Pick<BookStyleDef, 'fullTemplate' | 'fullBleed' | 'heroPages'>,
  template: TemplateId,
  index: number,
): TemplateSlot => {
  if (template === 'chapter') return BANDEAU_SLOT
  if (template === 'full' && style.fullTemplate === 'single') {
    const single = BOOK_TEMPLATES.single.slots[0]!
    return style.heroPages ? onSharedLines('single', single) : single
  }
  if (template === 'full' && style.fullTemplate === 'inset') {
    return { x: 8, y: 8, w: 84, h: 84, role: 'hero' }
  }
  const slot = BOOK_TEMPLATES[template].slots[index]!
  // Spec 53, P12: in the styles with whole pages, facing photographs share their top and foot lines.
  if (style.heroPages) return onSharedLines(template, slot)
  if (style.fullBleed && BOOK_TEMPLATES[template].slots.length > 1 && template !== 'favourites') {
    const lowest = slot.y + slot.h + 0.7 > FOLIO_CLEAR_Y
    return {
      ...slot,
      x: slot.x - 0.7,
      y: slot.y - 0.7,
      w: slot.w + 1.4,
      h: slot.h + (lowest ? 0.7 : 1.4),
    }
  }
  return slot
}

/** The box a photograph covers at its place, in mm of the cut page(s): what its resolution is measured over. */
export const slotBoxMm = (template: TemplateId, slot: TemplateSlot): { w: number; h: number } => ({
  w: (slot.w / 100) * PRINT_TRIM_MM * BOOK_TEMPLATES[template].span,
  h: (slot.h / 100) * PRINT_TRIM_MM,
})

/** Is the photograph of this slot contained whole (never cropped) rather than filling it? */
export const isContained = (
  style: Pick<BookStyleDef, 'fullTemplate' | 'mount'>,
  template: TemplateId,
  slot: TemplateSlot,
): boolean =>
  slot.contain === true ||
  // A whole page of P12 is shown to the edge or whole by its own rule, whatever the mount.
  (!isHeroTemplate(template) && isMounted(style, template))

const isMounted = (
  style: Pick<BookStyleDef, 'fullTemplate' | 'mount'>,
  template: TemplateId,
): boolean =>
  (template === 'full' && style.fullTemplate === 'single') ||
  // A frame, a white frame and a sticker hold the print whole (spec 46): they never crop it.
  style.mount === 'frame' ||
  style.mount === 'whiteFrame' ||
  style.mount === 'sticker'

/**
 * Does the page hold this photograph **whole** (spec 53, P2)? Then only the host's point recrops it, never the automatic
 * one. Every mount but Riso's holds its print whole, whatever the slot says; a contact sheet's frames and a double page
 * always crop, and so does Riso's full page.
 */
export const holdsWhole = (
  style: Pick<BookStyleDef, 'fullTemplate' | 'mount'>,
  template: TemplateId,
  slot: TemplateSlot,
): boolean => {
  if (template === 'contactSheet' || template === 'wide') return false
  if (isHeroTemplate(template)) return slot.contain === true
  if (style.mount === 'duotone' && template === 'full') return false
  if (style.mount !== 'none' && style.mount !== 'duotone') return true
  return isContained(style, template, slot)
}
