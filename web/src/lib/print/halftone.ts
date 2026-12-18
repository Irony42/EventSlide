/**
 * The halftone of Fanzine's photograph (spec 46 §5.4): a grid of luminances in, a list of discs
 * out. Pure: the browser only supplies the grid (a canvas read, in `useHalftone`), and the result is
 * drawn as **vector** SVG, so the dots stay sharp on an A3 poster and print as ink, not as a bitmap.
 *
 * The arithmetic is the mock-up's (`halftone` in `cartes.html`): 100 columns on a staggered grid
 * of 9-unit cells; each disc's radius is `sqrt(1 - l) x cell x 0.6`, where `l` mixes the pixel's
 * luminance, stretched between the 2nd and 98.5th percentiles, with its rank among all pixels
 * (35 % / 65 %), which spreads a flat photograph over the whole range of dots.
 */

export const HALFTONE_COLUMNS = 100
export const HALFTONE_CELL = 9
/** Rows are spaced by this much of a cell, as the rows of a hex grid. */
const ROW_PITCH = 0.866
/** The smallest disc worth drawing, in units. */
const MIN_RADIUS = 0.5

export interface HalftoneSize {
  readonly columns: number
  readonly rows: number
  readonly width: number
  readonly height: number
}

/** The grid and the drawing's size for a frame of this width over height. */
export const halftoneSize = (aspect: number): HalftoneSize => {
  const width = HALFTONE_COLUMNS * HALFTONE_CELL
  const height = Math.round(width / aspect)
  return {
    columns: HALFTONE_COLUMNS,
    rows: Math.round(height / (HALFTONE_CELL * ROW_PITCH)),
    width,
    height,
  }
}

export interface Disc {
  readonly x: number
  readonly y: number
  readonly r: number
}

/** Luminance of an RGBA pixel buffer, 0 to 1, one value per pixel. */
export const luminanceOf = (rgba: ArrayLike<number>): number[] => {
  const grid: number[] = []
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    grid.push(
      (0.2126 * (rgba[i] ?? 0) + 0.7152 * (rgba[i + 1] ?? 0) + 0.0722 * (rgba[i + 2] ?? 0)) / 255,
    )
  }
  return grid
}

/** The discs of a luminance grid (`columns x rows`, row by row). Empty for an empty grid. */
export const halftoneDiscs = (
  luminance: readonly number[],
  columns: number,
  rows: number,
): readonly Disc[] => {
  if (luminance.length === 0 || luminance.length < columns * rows) return []
  const sorted = [...luminance].sort((a, b) => a - b)
  const rankOf = (value: number): number => {
    let low = 0
    let high = sorted.length
    while (low < high) {
      const middle = (low + high) >> 1
      if ((sorted[middle] ?? 0) < value) low = middle + 1
      else high = middle
    }
    return low / sorted.length
  }
  const dark = sorted[Math.floor(sorted.length * 0.02)] ?? 0
  const light = sorted[Math.floor(sorted.length * 0.985)] ?? 1
  const discs: Disc[] = []
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const value = luminance[row * columns + column] ?? 1
      const stretched = Math.min(1, Math.max(0, (value - dark) / Math.max(0.15, light - dark)))
      const lightness = 0.35 * stretched + 0.65 * rankOf(value)
      const r = Math.sqrt(1 - lightness) * HALFTONE_CELL * 0.6
      if (r < MIN_RADIUS) continue
      discs.push({
        x: (column + 0.25 + (row % 2 === 1 ? 0.5 : 0)) * HALFTONE_CELL + HALFTONE_CELL * 0.25,
        y: (row + 0.5) * HALFTONE_CELL * ROW_PITCH,
        r,
      })
    }
  }
  return discs
}

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value))

const round1 = (value: number): string => String(Math.round(value * 10) / 10)

/**
 * The discs as the `d` of one SVG `<path>` (two arcs each): the same vector shapes as as many
 * `<circle>` elements, in a fraction of the DOM.
 */
export const discsPath = (discs: readonly Disc[]): string =>
  discs
    .map(({ x, y, r }) => {
      const radius = round1(r)
      return `M${round1(x - r)} ${round1(y)}a${radius} ${radius} 0 1 0 ${round1(2 * r)} 0a${radius} ${radius} 0 1 0 -${round1(2 * r)} 0z`
    })
    .join('')

/**
 * The part of an image the frame shows: `cover`, anchored like `object-position` at (`focusX`,
 * `focusY`) in 0..1, so the drag-to-frame of the print page frames the dots as it frames any other
 * photograph.
 */
export const coverCrop = (
  image: { readonly width: number; readonly height: number },
  aspect: number,
  focusX: number,
  focusY: number,
): { readonly x: number; readonly y: number; readonly width: number; readonly height: number } => {
  const imageAspect = image.width / image.height
  if (imageAspect > aspect) {
    const width = image.height * aspect
    const x = clamp01(focusX) * (image.width - width)
    return { x, y: 0, width, height: image.height }
  }
  const height = image.width / aspect
  const y = clamp01(focusY) * (image.height - height)
  return { x: 0, y, width: image.width, height }
}
