import type { AutoFocal } from '../photos/autoFocal'
import type { BookFocal } from './bookDraft'

/**
 * Spec 47, 4.10: the crop of a photograph the host aimed. The region a box takes is the largest one of the box's shape that
 * fits in the image, shrunk by the zoom (1 to 3, absent = 1), centred as near the focal point as the image allows (never past
 * its edge): the frame never leaves the photograph. Without a point of the host's the book crops around the photograph's automatic point (`usedFocal`). The PDF extracts
 * this region; the browser shows the same one (`focalObjectPosition` at zoom 1, a scale and clip of it zoomed, mirrored in
 * `web/src/features/admin/book/bookGeometry.ts` and held equal by a contract test).
 */

export interface PixelSize {
  readonly width: number
  readonly height: number
}

export interface CropRegion {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max)

export const MIN_ZOOM = 1
export const MAX_ZOOM = 3

/** The zoom of a crop: absent means 1 (the whole of the box's largest region), so older drafts crop as they always did. */
export const zoomOf = (focal: BookFocal): number => clamp(focal.zoom ?? 1, MIN_ZOOM, MAX_ZOOM)

/** The region of the image a box of `boxAspect` (width over height) shows, centred on `focal`. In pixels, real numbers. */
export const focalRegion = (image: PixelSize, boxAspect: number, focal: BookFocal): CropRegion => {
  const wide = image.width / image.height > boxAspect
  const zoom = zoomOf(focal)
  const width = (wide ? image.height * boxAspect : image.width) / zoom
  const height = (wide ? image.height : image.width / boxAspect) / zoom
  return {
    left: clamp(focal.x * image.width - width / 2, 0, image.width - width),
    top: clamp(focal.y * image.height - height / 2, 0, image.height - height),
    width,
    height,
  }
}

/**
 * What a photograph is once the host cropped it: the region they framed for a box of `boxAspect`, as a photograph of its own.
 * A mounted or contained print (corners, frames, sticker, a whole page) is this region held whole, so it fills the box the way
 * the crop dialog's « Aperçu dans la page » shows it; without a crop it is the photograph itself.
 */
export const framedPhoto = (
  image: PixelSize,
  boxAspect: number,
  focal: BookFocal | null | undefined,
): PixelSize => {
  if (focal === null || focal === undefined) return image
  const { width, height } = focalRegion(image, boxAspect, focal)
  return { width, height }
}

/** The same region as CSS `object-position` percentages (what a browser needs for `object-fit: cover`). */
export const focalObjectPosition = (
  image: PixelSize,
  boxAspect: number,
  focal: BookFocal,
): { readonly x: number; readonly y: number } => {
  const region = focalRegion(image, boxAspect, { x: focal.x, y: focal.y })
  const roomX = image.width - region.width
  const roomY = image.height - region.height
  return {
    x: roomX < 1e-9 ? 50 : (region.left / roomX) * 100,
    y: roomY < 1e-9 ? 50 : (region.top / roomY) * 100,
  }
}

/** The pixel rectangle `sharp.extract` takes: whole pixels, inside the image, never empty. */
export const extractRect = (image: PixelSize, boxAspect: number, focal: BookFocal): CropRegion => {
  const region = focalRegion(image, boxAspect, focal)
  const width = clamp(Math.round(region.width), 1, image.width)
  const height = clamp(Math.round(region.height), 1, image.height)
  return {
    left: clamp(Math.round(region.left), 0, image.width - width),
    top: clamp(Math.round(region.top), 0, image.height - height),
    width,
    height,
  }
}

/** The centre: what a photograph with no point is cropped around. */
export const CENTRE_FOCAL: BookFocal = { x: 0.5, y: 0.5 }

/**
 * The stored automatic point as the book uses it (spec 53, P2). The raw point is often the brightest patch (the floor
 * under a dancer, the glasses under a bottle) and would cut heads off: it is followed only half way from the centre, and
 * never **below** the middle of the photograph.
 */
export const temperedFocal = (auto: AutoFocal): BookFocal => ({
  x: 0.5 + (auto.x - 0.5) / 2,
  y: 0.5 + Math.min(0, auto.y - 0.5) / 2,
})

/**
 * The point a photograph is cropped around, the same in the preview and the PDF: the host's, else the automatic one, else
 * none (the centre). A photograph held whole (`contained`: a mount, a polaroid, a lone page) is never recropped by the
 * automatic point, only by the host's.
 */
export const usedFocal = (
  host: BookFocal | null | undefined,
  auto: AutoFocal | null | undefined,
  contained: boolean,
): BookFocal | null =>
  host ?? (contained || auto === null || auto === undefined ? null : temperedFocal(auto))
