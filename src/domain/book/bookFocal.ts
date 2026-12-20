import type { BookFocal } from './bookDraft'

/**
 * Spec 47, 4.10: the crop of a photograph the host aimed. The region a box takes is the largest one of the box's shape that
 * fits in the image, shrunk by the zoom (1 to 3, absent = 1), centred as near the focal point as the image allows (never past
 * its edge): the frame never leaves the photograph. Without a point the book keeps its own crop (`attention`). The PDF extracts
 * this region; the browser shows the same one (`focalObjectPosition` at zoom 1, `focalViewBox` zoomed, mirrored in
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

/**
 * The region as CSS `object-view-box` insets, in percent of the image (top, right, bottom, left): what a browser shows when the
 * crop is zoomed (the box then shows the view box with a plain `cover`, the region having the box's own shape).
 */
export const focalViewBox = (
  image: PixelSize,
  boxAspect: number,
  focal: BookFocal,
): {
  readonly top: number
  readonly right: number
  readonly bottom: number
  readonly left: number
} => {
  const region = focalRegion(image, boxAspect, focal)
  return {
    top: (region.top / image.height) * 100,
    right: ((image.width - region.left - region.width) / image.width) * 100,
    bottom: ((image.height - region.top - region.height) / image.height) * 100,
    left: (region.left / image.width) * 100,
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
