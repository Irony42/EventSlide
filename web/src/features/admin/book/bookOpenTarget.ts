import type { BookPreviewDto } from '../../../lib/api/dto'
import { faceOfText, placementsOf, type PhotoPlace } from './bookEditorModel'

/**
 * What the host chose on the workshop's preview (spec 53, P16). The automatic plan's pages carry no id, so a target is
 * named by what stays the same in the draft made from it: the photograph (and the page number it was touched on, for
 * the photographs a mission repeats) or the text's key.
 */
export type OpenTarget =
  | { readonly kind: 'photo'; readonly photoId: string; readonly number: number }
  | { readonly kind: 'text'; readonly textKey: string }

export interface FoundTarget {
  readonly face: number
  /** Set for a photograph: the place to open in the draft. */
  readonly place: PhotoPlace | null
}

/** Where the target is in the draft's own plan, or `null` when that plan does not draw it. */
export const findTarget = (preview: BookPreviewDto, target: OpenTarget): FoundTarget | null => {
  if (target.kind === 'text') {
    const found = faceOfText(preview, target.textKey)
    return found === null ? null : { face: found.face, place: null }
  }
  const places = placementsOf(preview).filter((place) => place.photo.id === target.photoId)
  const place = places.find((candidate) => candidate.number === target.number) ?? places[0]
  return place === undefined ? null : { face: place.face, place }
}
