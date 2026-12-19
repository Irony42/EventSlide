import type { BookFocal } from './bookDraft'

/**
 * Spec 47, 4.10: the crop of a photograph the host aimed. The region a box takes is the largest one of the box's shape that
 * fits in the image, centred as near the focal point as the image allows (never past its edge). Without a point the book keeps
 * its own crop (`attention`). The PDF extracts this region; the browser shows the same one with `object-position`
 * (`focalObjectPosition`, mirrored in `web/src/features/admin/book/bookGeometry.ts` and held equal by a contract test).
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

/** The region of the image a box of `boxAspect` (width over height) shows, centred on `focal`. In pixels, real numbers. */
export const focalRegion = (image: PixelSize, boxAspect: number, focal: BookFocal): CropRegion => {
  const wide = image.width / image.height > boxAspect
  const width = wide ? image.height * boxAspect : image.width
  const height = wide ? image.height : image.width / boxAspect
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
  const region = focalRegion(image, boxAspect, focal)
  const roomX = image.width - region.width
  const roomY = image.height - region.height
  return {
    x: roomX < 1e-9 ? 50 : (region.left / roomX) * 100,
    y: roomY < 1e-9 ? 50 : (region.top / roomY) * 100,
  }
}

/** The pixel rectangle `sharp.extract` takes: whole pixels, inside the image, never empty. */
export const extractRect = (
  image: PixelSize,
  boxAspect: number,
  focal: BookFocal,
): CropRegion => {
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
