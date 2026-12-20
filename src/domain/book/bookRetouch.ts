/**
 * The automatic retouch of a book's photographs (spec 48, 4.3), as numbers only: the decision is pure, the pixels are
 * `sharp`'s (`bookImages.ts`). Two gestures, both gentle:
 *
 * - **lifting dark photographs**: a party is taken in low light. A gamma (the white stays white, the black stays black, the
 *   mid-tones rise) applied to a photograph whose mean luminance, measured on a small thumbnail, is under a threshold, and
 *   never above `MAX_GAMMA`. A normal photograph is not touched at all.
 * - **sharpening the printer's output**: a light unsharp mask once, at the final size, after the lift.
 *
 * `clahe` and `normalise` were tried and left (bench of spec 48, PR 2): see `docs/` notes in the PR.
 */

/** Mean luminance (0 to 255) at and above which a photograph is left as it is. */
export const DARK_MEAN = 45
/** Under `DARK_MEAN` by this much the lift is complete: between the two it eases in, so two near-identical photographs are not treated differently. */
export const DARK_EASE = 15
/** The mean luminance a lifted photograph is aimed at. */
export const TARGET_MEAN = 95
/** The strongest lift, however dark the photograph. */
export const MAX_GAMMA = 1.4
/** A lift under this is not worth a pass over the pixels. */
export const MIN_GAMMA = 1.02

/** The side, in pixels, of the thumbnail the mean luminance is measured on (the JPEG decodes at 1/8 scale: a few milliseconds). */
export const MEASURE_SIDE = 64

/**
 * The output sharpening of the printer version: a light 3 x 3 unsharp kernel (the four neighbours at `-amount`, the centre at
 * `1 + 4 * amount`, so a flat area keeps its level) on the RGB pixels, once at the final size. It gives the edge energy of the
 * spec's `sharpen({ sigma: 0.6, m1: 0.3, m2: 1.2 })` on the bench photographs (+3 to +14 %) for a third of its time: `sharpen`
 * goes through the Lab colour space, which doubled the cost of every printer photograph.
 */
export const OUTPUT_SHARPEN_AMOUNT = 0.06

/**
 * The spec's own sharpening (through Lab), kept for a photograph that is lifted: in `sharp`, a `convolve` after a `gamma(1, g)`
 * breaks the levels (a 40 comes out 13), so a lifted photograph is sharpened the slower way. Same strength.
 */
export const OUTPUT_SHARPEN = { sigma: 0.6, m1: 0.3, m2: 1.2 } as const

/** The convolution kernel of `OUTPUT_SHARPEN_AMOUNT`, row by row. */
export const OUTPUT_SHARPEN_KERNEL: readonly number[] = [
  0,
  -OUTPUT_SHARPEN_AMOUNT,
  0,
  -OUTPUT_SHARPEN_AMOUNT,
  1 + 4 * OUTPUT_SHARPEN_AMOUNT,
  -OUTPUT_SHARPEN_AMOUNT,
  0,
  -OUTPUT_SHARPEN_AMOUNT,
  0,
]

/**
 * The gamma that lifts a photograph of this mean luminance (0 to 255, sRGB-encoded): 1 for no lift. The gamma that would
 * take the mean to `TARGET_MEAN`, capped at `MAX_GAMMA`, eased in over `DARK_EASE` levels under `DARK_MEAN`, and 1 when it is
 * under `MIN_GAMMA`. Always between 1 and `MAX_GAMMA`.
 */
export const liftFor = (mean: number): number => {
  if (!Number.isFinite(mean) || mean >= DARK_MEAN || mean <= 0) return 1
  const aimed = Math.log(mean / 255) / Math.log(TARGET_MEAN / 255)
  const ease = Math.min(1, (DARK_MEAN - mean) / DARK_EASE)
  const gamma = 1 + (Math.min(aimed, MAX_GAMMA) - 1) * ease
  return gamma < MIN_GAMMA ? 1 : gamma
}

/** What `bookImages.ts` does to a photograph once it is cut and resized. */
export interface Finish {
  /** The gamma that lifts it (`liftFor` of its measured luminance); 1 leaves it alone. */
  readonly gamma: number
  /** The output sharpening (the printer version only). */
  readonly sharpen: boolean
}

export const NO_FINISH: Finish = { gamma: 1, sharpen: false }
