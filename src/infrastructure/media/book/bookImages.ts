import sharp, { type JpegOptions, type Sharp, type SharpOptions } from 'sharp'
import type { BookFocal } from '../../../domain/book/bookDraft'
import { extractRect } from '../../../domain/book/bookFocal'
import { printTarget } from '../../../domain/book/bookPrint'
import {
  type Finish,
  MEASURE_SIDE,
  MIN_GAMMA,
  NO_FINISH,
  OUTPUT_SHARPEN,
  OUTPUT_SHARPEN_KERNEL,
} from '../../../domain/book/bookRetouch'
import { NIGHT_MEAN, RISO_TOKENS, toneLevel } from '../../../domain/book/bookRiso'
import { KRAFT_FIBRE } from '../../../domain/book/bookKraft'

/**
 * What the book asks of `sharp`: one photograph at a time, never anything global (`concurrency`,
 * `cache` are process-wide and would slow the guests' uploads that share the process). The only
 * decoder this opens is `sharp`, on JPEGs the ingest pipeline re-encoded itself.
 */

export interface Prepared {
  readonly jpeg: Buffer
  readonly width: number
  readonly height: number
}

const MM_PER_INCH = 25.4
export const pixelsFor = (mm: number, dpi: number): number =>
  Math.max(1, Math.round((mm / MM_PER_INCH) * dpi))

const toPrepared = ({
  data,
  info,
}: {
  data: Buffer
  info: { width: number; height: number }
}): Prepared => ({ jpeg: data, width: info.width, height: info.height })

/**
 * How a prepared photograph is encoded. The printer's: one compression from the original, JPEG q92 with **no chroma
 * subsampling** (4:4:4, written explicitly: the default of `sharp` depends on the quality), `libjpeg-turbo` (faster than
 * `mozjpeg` for a small saving at q92), and never larger than the source (spec 48, A1). Not the printer's: as before.
 */
const jpegOf = (quality: number, print: boolean): JpegOptions =>
  print
    ? { quality, chromaSubsampling: '4:4:4', mozjpeg: false, optimiseCoding: true }
    : { quality }

const opening = (print: boolean): SharpOptions | undefined =>
  print ? { failOn: 'error' } : undefined

/** The pixels of a photograph once turned upright. */
const uprightSize = async (
  bytes: Uint8Array,
  print: boolean,
): Promise<{ width: number; height: number } | null> => {
  const meta = await sharp(bytes, opening(print)).metadata()
  const turned = (meta.orientation ?? 1) >= 5
  const width = turned ? meta.height : meta.width
  const height = turned ? meta.width : meta.height
  return width === undefined || height === undefined ? null : { width, height }
}

/**
 * The mean luminance (0 to 255, as encoded) of a photograph, measured on a thumbnail: the JPEG decodes at a fraction of its
 * size (`stats()` alone would decode all of it: it ignores a `resize`). The mean of the three bands weighed as Rec. 709 luma.
 */
export const meanLuminance = async (bytes: Uint8Array): Promise<number> => {
  const { data, info } = await sharp(bytes, { failOn: 'error' })
    .resize(MEASURE_SIDE, MEASURE_SIDE, { fit: 'inside' })
    .toColourspace('srgb')
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const pixels = info.width * info.height
  if (pixels === 0 || info.channels < 3) return 255
  let sum = 0
  for (let i = 0; i < pixels; i += 1) {
    sum += 0.2126 * data[i * 3]! + 0.7152 * data[i * 3 + 1]! + 0.0722 * data[i * 3 + 2]!
  }
  return sum / pixels
}

/**
 * The retouch of one photograph (spec 48, 4.3): the lift of a dark one (a gamma that raises the mid-tones, keeping black and
 * white where they are: `gamma(1, g)` is `x ** (1 / g)` after the resize, checked by `bookImages.test.ts`; `gamma(g, 1)` darkens), then the output sharpening.
 * `sharp` runs the steps in its own order whatever the order of the calls.
 */
const retouched = (pipeline: Sharp, finish: Finish): Sharp => {
  const isLifted = finish.gamma >= MIN_GAMMA
  const lifted = isLifted ? pipeline.gamma(1, finish.gamma) : pipeline
  if (!finish.sharpen) return lifted
  // A convolution after the lift breaks the levels in `sharp`: a lifted photograph (rare) takes the slower `sharpen`.
  return !isLifted
    ? lifted.convolve({ width: 3, height: 3, kernel: [...OUTPUT_SHARPEN_KERNEL] })
    : lifted.sharpen(OUTPUT_SHARPEN)
}

/**
 * A photograph filling a box (`cover`, the interesting part kept: `attention`), at the box's own
 * pixel size, or with `print` at the box's size **unless the photograph has fewer pixels** (then at its own). `sharp` rotates
 * by the EXIF orientation first (the ingest baked it in already; the `rotate()` is a no-op there and a seat belt otherwise).
 */
export const prepareCover = async (
  bytes: Uint8Array,
  width: number,
  height: number,
  quality: number,
  focal?: BookFocal | null,
  print = false,
  finish: Finish = NO_FINISH,
): Promise<Prepared> => {
  const image = print || (focal !== undefined && focal !== null) ? await uprightSize(bytes, print) : null
  if (focal === undefined || focal === null) {
    const to =
      print && image !== null ? printTarget(image, { width, height }, 'cover') : { width, height }
    return toPrepared(
      await retouched(
          sharp(bytes, opening(print))
            .rotate()
            .resize(to.width, to.height, { fit: 'cover', position: 'attention' }),
          finish,
)
        .jpeg(jpegOf(quality, print))
        .toBuffer({ resolveWithObject: true }),
    )
  }
  // The host aimed the crop (spec 47, 4.10): the region of the box's shape nearest its point, then the box's size.
  const rect = extractRect(image ?? { width, height }, width / height, focal)
  const to = print ? printTarget(rect, { width, height }, 'cover') : { width, height }
  return toPrepared(
    await retouched(
        sharp(bytes, opening(print)).rotate().extract(rect).resize(to.width, to.height, { fit: 'cover' }),
        finish,
)
      .jpeg(jpegOf(quality, print))
      .toBuffer({ resolveWithObject: true }),
  )
}

/**
 * A photograph contained whole in a box, never cropped, never enlarged past its own pixels. One the host cropped is the region
 * they framed for the slot's `aspect` (the crop dialog's own: `extractRect`) and that region is what is contained: a mounted
 * print is the framed picture, whole (spec 47, 4.10).
 */
export const prepareContain = async (
  bytes: Uint8Array,
  width: number,
  height: number,
  quality: number,
  print = false,
  finish: Finish = NO_FINISH,
  crop: { readonly focal: BookFocal; readonly aspect: number } | null = null,
): Promise<Prepared> => {
  const upright = print || crop !== null ? await uprightSize(bytes, print) : null
  const rect =
    crop === null || upright === null ? null : extractRect(upright, crop.aspect, crop.focal)
  const image = rect ?? (print ? upright : null)
  const to = image === null ? { width, height } : printTarget(image, { width, height }, 'contain')
  const source = sharp(bytes, opening(print)).rotate()
  return toPrepared(
    await retouched(
        (rect === null ? source : source.extract(rect))
          .resize(to.width, to.height, { fit: 'inside', withoutEnlargement: true }),
        finish,
)
      .jpeg(jpegOf(quality, print))
      .toBuffer({ resolveWithObject: true }),
  )
}

/** A prepared photograph reduced to a smaller box of the same shape (the screen copy of a printer one). */
export const reduce = async (
  from: Prepared,
  width: number,
  height: number,
  quality: number,
): Promise<Prepared> =>
  toPrepared(
    await sharp(from.jpeg)
      .resize(width, height, { fit: 'fill' })
      .jpeg({ quality })
      .toBuffer({ resolveWithObject: true }),
  )

/**
 * Makes a value once and keeps it, **unless the making fails**: a rejected promise is dropped, so
 * the next book tries again instead of failing for as long as the process lives.
 */
export const once = <T>(make: () => Promise<T>): (() => Promise<T>) => {
  let kept: Promise<T> | null = null
  return () => {
    kept ??= make().catch((error: unknown) => {
      kept = null
      throw error
    })
    return kept
  }
}

/** A soft shadow under a polaroid: a blurred black square on transparency, made once. */
export const shadowImage = once(() =>
  sharp({
    create: { width: 240, height: 240, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([
      {
        input: {
          create: {
            width: 160,
            height: 160,
            channels: 4,
            background: { r: 0, g: 0, b: 0, alpha: 0.55 },
          },
        },
        left: 40,
        top: 40,
      },
    ])
    .blur(14)
    .png()
    .toBuffer(),
)

/**
 * The kraft paper of the Souvenir style: a square of fine fibres from a seeded generator, so it is
 * the same every time, made once and tiled by the renderer.
 */
export const kraftTexture = once(async () => {
  const size = 256
  const raw = Buffer.alloc(size * size * 3)
  let state = 0x2545f491
  for (let i = 0; i < size * size; i += 1) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    const grain = (state >>> 24) % KRAFT_FIBRE.spread
    const [red, green, blue] = KRAFT_FIBRE.base
    raw[i * 3] = red - grain
    raw[i * 3 + 1] = green - grain
    raw[i * 3 + 2] = blue - grain
  }
  return sharp(raw, { raw: { width: size, height: size, channels: 3 } })
    .blur(0.8)
    .jpeg({ quality: 80 })
    .toBuffer()
})

/**
 * The black book cloth of Album noir's cover: a square of woven threads (the weft lighter, the warp
 * darker) with a little seeded noise, so it is the same every time; made once and tiled by the renderer.
 */
export const clothTexture = once(async () => {
  const size = 192
  const pitch = 3
  const raw = Buffer.alloc(size * size * 3)
  let state = 0x9e3779b1
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0
      const noise = (state >>> 24) % 5
      const weft = y % (2 * pitch) < 1 ? 14 : 0
      const warp = x % (2 * pitch) < 1.4 ? -9 : 0
      const i = (y * size + x) * 3
      raw[i] = Math.max(0, 24 + weft + warp + noise)
      raw[i + 1] = Math.max(0, 23 + weft + warp + noise)
      raw[i + 2] = Math.max(0, 28 + weft + warp + noise)
    }
  }
  return sharp(raw, { raw: { width: size, height: size, channels: 3 } })
    .jpeg({ quality: 85 })
    .toBuffer()
})

/**
 * The uncoated paper of Riso: a square of faint fibres from a seeded generator, the same every time, made once and
 * tiled by the renderer. It is **opaque** and already the paper's colour (no blend, so no transparency in the printer
 * version): the grain is in the pixels, not laid over them.
 */
export const grainTexture = once(async () => {
  const size = 256
  const raw = Buffer.alloc(size * size * 3)
  const paper = [0xef, 0xee, 0xe8] as const
  let state = 0x6d2b79f5
  for (let i = 0; i < size * size; i += 1) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    const grain = (state >>> 24) % 9
    raw[i * 3] = paper[0] - grain
    raw[i * 3 + 1] = paper[1] - grain
    raw[i * 3 + 2] = paper[2] - grain
  }
  return sharp(raw, { raw: { width: size, height: size, channels: 3 } })
    .blur(0.5)
    .jpeg({ quality: 85 })
    .toBuffer()
})

const channelsOf = (hex: string): [number, number, number] => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
]

/** A disc to be printed over a photograph, in the photograph's own pixels. */
export interface DiscPixels {
  readonly cx: number
  readonly cy: number
  readonly r: number
  /** The ink of the disc, multiplied into the photograph where they overlap. */
  readonly color: string
}

export interface DuotoneOptions {
  readonly blue: string
  readonly paper: string
  /** Pixels per millimetre of the print, to size the halftone dots. */
  readonly pixelsPerMm: number
  /** The disc to pre-merge into the photograph (the printer version); `null` leaves the overlap to the blend mode. */
  readonly disc: DiscPixels | null
  readonly quality: number
}

/** The share of paper let into the lattice between two dots of the halftone (the mock-up's 0.18). */
const SCREEN_LIGHTEN = 0.18
/** The dot's radius, in pitches: outside it the paper shows through a little. */
const DOT_RADIUS_SQUARED = 0.27 * 0.27

/**
 * A photograph printed in one ink: its grey, brought to 0 to 92 % with a gamma of 0.95 (0.65 when its mean grey says it was
 * taken at night), becomes the blend from the blue (shadows) to the paper (highlights); a halftone lattice lightens the
 * space between dots (indicative: 60 lpi is the printer's). With a `disc`, the printer's version multiplies the disc's
 * ink into the pixels it covers (edges anti-aliased), so the overlap is drawn as the third tone and no blend is needed.
 */
export const duotone = async (
  from: Prepared,
  options: DuotoneOptions,
): Promise<Prepared & { readonly night: boolean }> => {
  const { data, info } = await sharp(from.jpeg).greyscale().raw().toBuffer({ resolveWithObject: true })
  const { width, height } = info
  let sum = 0
  for (let i = 0; i < data.length; i += 1) sum += data[i]!
  const night = sum / data.length / 255 < NIGHT_MEAN
  const levels = new Float32Array(256)
  for (let v = 0; v < 256; v += 1) levels[v] = toneLevel(v / 255, night)
  const [br, bg, bb] = channelsOf(options.blue)
  const [pr, pg, pb] = channelsOf(options.paper)
  const out = Buffer.alloc(width * height * 3)
  const pitch = Math.max(2, RISO_TOKENS.dotPitchMm * options.pixelsPerMm)
  const disc = options.disc === null ? null : { ...options.disc, rgb: channelsOf(options.disc.color) }
  for (let y = 0; y < height; y += 1) {
    const fy = ((y + 0.5) / pitch) % 1 - 0.5
    for (let x = 0; x < width; x += 1) {
      const level = levels[data[y * width + x]!]!
      let r = br + (pr - br) * level
      let g = bg + (pg - bg) * level
      let b = bb + (pb - bb) * level
      const fx = ((x + 0.5) / pitch) % 1 - 0.5
      if (fx * fx + fy * fy > DOT_RADIUS_SQUARED) {
        r += (pr - r) * SCREEN_LIGHTEN
        g += (pg - g) * SCREEN_LIGHTEN
        b += (pb - b) * SCREEN_LIGHTEN
      }
      if (disc !== null) {
        const reach = disc.r - Math.hypot(x + 0.5 - disc.cx, y + 0.5 - disc.cy) + 0.5
        const cover = reach <= 0 ? 0 : reach >= 1 ? 1 : reach
        if (cover > 0) {
          r += (r * (disc.rgb[0] / 255) - r) * cover
          g += (g * (disc.rgb[1] / 255) - g) * cover
          b += (b * (disc.rgb[2] / 255) - b) * cover
        }
      }
      const at = (y * width + x) * 3
      out[at] = Math.round(r)
      out[at + 1] = Math.round(g)
      out[at + 2] = Math.round(b)
    }
  }
  const { data: jpeg, info: result } = await sharp(out, { raw: { width, height, channels: 3 } })
    .jpeg({ quality: options.quality })
    .toBuffer({ resolveWithObject: true })
  return { jpeg, width: result.width, height: result.height, night }
}
