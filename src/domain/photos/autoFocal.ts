/**
 * The point of interest of a photograph (spec 53, P2): where `sharp`'s attention strategy found its most interesting
 * region, as shares (0 to 1) of the photograph's width and height. Computed once on the server from the thumbnail and
 * stored on the row; the book turns it into a crop point (`domain/book/bookFocal.ts`, `usedFocal`).
 */
export interface AutoFocal {
  readonly x: number
  readonly y: number
}

const share = (at: number, size: number): number => Math.min(Math.max(at / size, 0), 1)

/**
 * The point `at` (pixels) of an image of `size` (pixels) as shares of it, or `null` when either is not a usable number:
 * libvips answers nothing when it had nothing to crop.
 */
export const autoFocalFrom = (
  at: { readonly x: number | undefined; readonly y: number | undefined },
  size: { readonly width: number; readonly height: number },
): AutoFocal | null => {
  const { x, y } = at
  if (x === undefined || y === undefined || !Number.isFinite(x) || !Number.isFinite(y)) return null
  if (!(size.width > 0) || !(size.height > 0)) return null
  return { x: share(x, size.width), y: share(y, size.height) }
}
