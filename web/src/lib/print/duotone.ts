import { coverRect } from './coverRect'

/**
 * The photograph of a Ronéo invitation, thresholded into two inks (spec 46 §6.2): the host's ink
 * where the picture is dark, a wash of it (the ink thinned to a third, on white) elsewhere, as a
 * duplicator's master prints a photograph. A pure pixel pass, plus the canvas that feeds it.
 *
 * The threshold is the picture's 40th percentile of luminance, tempered by the luminance of its
 * neighbourhood (a blur of the picture) so a dark corner keeps its detail instead of going solid.
 * The canvas is sized from what the picture is printed at (`duotoneWidth`): never the photograph's
 * full resolution, never an iOS-breaking surface (16 Mpx), and the same for the A6 as for a story.
 */

export type Rgb = readonly [number, number, number]

/** The share of the darkest pixels the global threshold turns to ink (the mock-up's 36 %; spec: the 40th percentile). */
export const DUOTONE_PERCENTILE = 0.4
/** How much of the local mean the threshold follows (the rest is the global one). */
export const LOCAL_WEIGHT = 0.55
/** A pixel must be this much darker than the threshold to take the ink: it keeps flat greys clean. */
export const INK_MARGIN = 4

/** The most pixels a duotone canvas holds, whatever the card: iOS refuses a surface over 16 Mpx. */
export const MAX_DUOTONE_PIXELS = 2_000_000
/** What the picture needs on the sheet: 300 dpi on the widest paper (A5), 1080 px on an image. */
const PAPER_CARD_PX = 1748
const IMAGE_CARD_PX = 1080

/** The width in pixels of the canvas for a picture that spans `shareCqw` of the card (in cqw). */
export const duotoneWidth = (surface: 'paper' | 'square' | 'story', shareCqw: number): number =>
  Math.max(64, Math.round(((surface === 'paper' ? PAPER_CARD_PX : IMAGE_CARD_PX) * shareCqw) / 100))

/** The canvas size for a box of the given ratio: capped so that it never passes the pixel budget. */
export const duotoneSize = (
  width: number,
  ratio: number,
): { readonly width: number; readonly height: number } => {
  const wide = Math.max(1, Math.round(width))
  const high = Math.max(1, Math.round(wide / ratio))
  if (wide * high <= MAX_DUOTONE_PIXELS) return { width: wide, height: high }
  const scale = Math.sqrt(MAX_DUOTONE_PIXELS / (wide * high))
  return {
    width: Math.max(1, Math.floor(wide * scale)),
    height: Math.max(1, Math.floor(high * scale)),
  }
}

export const luminance = (r: number, g: number, b: number): number =>
  Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b)

/** The luminance (0 to 255) under which `share` of the pixels lie. */
export const percentileOf = (luma: Uint8Array, share: number): number => {
  const histogram = new Array<number>(256).fill(0)
  for (const value of luma) histogram[value] = (histogram[value] ?? 0) + 1
  const goal = luma.length * share
  let seen = 0
  for (let level = 0; level < 256; level++) {
    seen += histogram[level] ?? 0
    if (seen >= goal) return level
  }
  return 255
}

/** A box blur of a plane, by an integral image: the mean of the square of `radius` round each pixel. */
export const boxBlur = (
  plane: Uint8Array,
  width: number,
  height: number,
  radius: number,
): Float32Array => {
  const stride = width + 1
  const sums = new Float64Array(stride * (height + 1))
  for (let y = 0; y < height; y++) {
    let row = 0
    for (let x = 0; x < width; x++) {
      row += plane[y * width + x] ?? 0
      sums[(y + 1) * stride + x + 1] = (sums[y * stride + x + 1] ?? 0) + row
    }
  }
  const out = new Float32Array(width * height)
  for (let y = 0; y < height; y++) {
    const top = Math.max(0, y - radius)
    const bottom = Math.min(height, y + radius + 1)
    for (let x = 0; x < width; x++) {
      const left = Math.max(0, x - radius)
      const right = Math.min(width, x + radius + 1)
      const total =
        (sums[bottom * stride + right] ?? 0) -
        (sums[top * stride + right] ?? 0) -
        (sums[bottom * stride + left] ?? 0) +
        (sums[top * stride + left] ?? 0)
      out[y * width + x] = total / ((right - left) * (bottom - top))
    }
  }
  return out
}

/**
 * Turns RGBA pixels into the two inks, in place: opaque `ink` where the pixel is darker than its
 * threshold, opaque `wash` elsewhere. `rgba` is `width * height * 4` long.
 */
export const duotonePixels = (
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  ink: Rgb,
  wash: Rgb,
): void => {
  const count = width * height
  const luma = new Uint8Array(count)
  for (let i = 0; i < count; i++) {
    luma[i] = luminance(rgba[i * 4] ?? 0, rgba[i * 4 + 1] ?? 0, rgba[i * 4 + 2] ?? 0)
  }
  const global = percentileOf(luma, DUOTONE_PERCENTILE)
  const local = boxBlur(luma, width, height, Math.max(1, Math.round(width / 12)))
  for (let i = 0; i < count; i++) {
    const threshold = LOCAL_WEIGHT * (local[i] ?? 0) + (1 - LOCAL_WEIGHT) * global
    const colour = (luma[i] ?? 0) < threshold - INK_MARGIN ? ink : wash
    rgba[i * 4] = colour[0]
    rgba[i * 4 + 1] = colour[1]
    rgba[i * 4 + 2] = colour[2]
    rgba[i * 4 + 3] = 255
  }
}

/** `n` of the way from a colour to white (0 keeps it, 1 is white): the wash of an ink. */
export const washOf = (ink: Rgb, towardWhite: number): Rgb => [
  Math.round(ink[0] + (255 - ink[0]) * towardWhite),
  Math.round(ink[1] + (255 - ink[1]) * towardWhite),
  Math.round(ink[2] + (255 - ink[2]) * towardWhite),
]

/** How far the wash is from white: the ink thinned to 40 %. */
export const WASH_TOWARD_WHITE = 0.6

export interface DuotoneRequest {
  readonly url: string
  /** Width over height of the box the picture fills. */
  readonly ratio: number
  /** Where the framing sits, in percent (as the card's `--fx` and `--fy`). */
  readonly focusX: number
  readonly focusY: number
  /** Canvas width in pixels: see {@link duotoneWidth}. */
  readonly width: number
  readonly ink: Rgb
}

const cache = new Map<string, Promise<string>>()
const CACHE_MAX = 12

/** A short hash of a string (FNV-1a), so a cache key names the whole picture and not only its tail. */
export const hashOf = (text: string): string => {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return `${text.length}-${(hash >>> 0).toString(36)}`
}

const keyOf = (request: DuotoneRequest): string =>
  [
    hashOf(request.url),
    request.ratio.toFixed(3),
    request.focusX,
    request.focusY,
    request.width,
    request.ink.join(','),
  ].join('|')

/**
 * The duotone of a picture, as a PNG `data:` URL: cropped to the box (cover, at the host's framing),
 * thresholded at the size the box is printed at. Rejects where there is no canvas to draw on; the
 * caller then shows the plain photograph in grey. Kept per request, so a re-render does not redo it.
 */
export const duotoneOf = (request: DuotoneRequest): Promise<string> => {
  const key = keyOf(request)
  const known = cache.get(key)
  if (known !== undefined) return known
  const made = new Promise<string>((resolve, reject) => {
    const image = new Image()
    image.onload = () => {
      try {
        const { width, height } = duotoneSize(request.width, request.ratio)
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const context = canvas.getContext('2d', { willReadFrequently: true })
        if (context === null) throw new Error('no 2d canvas')
        const where = coverRect(
          { width: image.naturalWidth, height: image.naturalHeight },
          { x: 0, y: 0, width, height },
          request.focusX,
          request.focusY,
        )
        context.fillStyle = '#fff'
        context.fillRect(0, 0, width, height)
        context.drawImage(image, where.x, where.y, where.width, where.height)
        const pixels = context.getImageData(0, 0, width, height)
        duotonePixels(
          pixels.data,
          width,
          height,
          request.ink,
          washOf(request.ink, WASH_TOWARD_WHITE),
        )
        context.putImageData(pixels, 0, 0)
        resolve(canvas.toDataURL('image/png'))
      } catch (error) {
        reject(error instanceof Error ? error : new Error('duotone failed'))
      }
    }
    image.onerror = () => reject(new Error('the picture could not be read'))
    image.src = request.url
  })
  cache.set(key, made)
  if (cache.size > CACHE_MAX) {
    const oldest = cache.keys().next().value
    if (oldest !== undefined) cache.delete(oldest)
  }
  // A failure is not remembered: the next try may find a canvas.
  made.catch(() => cache.delete(key))
  return made
}

/** The colour a CSS colour resolves to, as sRGB, read through a one-pixel canvas; `null` with no canvas. */
export const rgbOfCss = (css: string): Rgb | null => {
  try {
    const canvas = document.createElement('canvas')
    canvas.width = 1
    canvas.height = 1
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (context === null) return null
    context.clearRect(0, 0, 1, 1)
    context.fillStyle = '#000'
    context.fillStyle = css
    context.fillRect(0, 0, 1, 1)
    const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data
    return a === 255 && r !== undefined && g !== undefined && b !== undefined ? [r, g, b] : null
  } catch {
    return null
  }
}
