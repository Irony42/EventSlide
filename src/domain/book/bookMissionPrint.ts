import type { BookStyleDef } from './bookStyles'
import { PHOTO_PAGE_TEMPLATES, type TemplateId } from './bookTemplates'

const PAGES_OF_SEVERAL: ReadonlySet<TemplateId> = new Set(
  Object.values(PHOTO_PAGE_TEMPLATES).flat(),
)

/**
 * Does a page of photographs write a mission's prompt beside the photograph that answers it, as `drawPhoto` draws it?
 * The mission's own pages write it too and are not asked about here. `captioned`: that photograph prints a caption.
 */
export const printsMissionBeside = (
  style: Pick<BookStyleDef, 'mount' | 'fullTemplate' | 'missionOverlay'>,
  template: TemplateId,
  captioned: boolean,
): boolean => {
  const several = PAGES_OF_SEVERAL.has(template)
  if (template !== 'single' && template !== 'full' && !several) return false
  // Corners and polaroids carry it in their own words; the other mounts have no place for it.
  if (style.mount !== 'none') return style.mount === 'corners' || style.mount === 'polaroid'
  if (template === 'single') return true
  if (template === 'full') return style.fullTemplate === 'single'
  return style.missionOverlay && !captioned
}
