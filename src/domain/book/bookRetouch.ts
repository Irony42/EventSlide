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
export const DARK_MEAN = 80
/** Under `DARK_MEAN` by this much the lift is complete: between the two it eases in, so two near-identical photographs are not treated differently. */
export const DARK_EASE = 20
/** The mean luminance a lifted photograph is aimed at. */
export const TARGET_MEAN = 95
/** The strongest lift, however dark the photograph. */
export const MAX_GAMMA = 1.4
/** A lift under this is not worth a pass over the pixels. */
export const MIN_GAMMA = 1.02

/** The side, in pixels, of the thumbnail the mean luminance is measured on (the JPEG decodes at 1/8 scale: a few milliseconds). */
export const MEASURE_SIDE = 64

/**
 * The output sharpening of the printer version: a light unsharp mask (`sigma` in pixels at the printer's resolution),
 * little in the flat areas, more on the edges. Tuned on the bench of PR 2 against dark party photographs.
 */
export const OUTPUT_SHARPEN = { sigma: 0.6, m1: 0.3, m2: 1.2 } as const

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
  /** Measure the photograph and lift it if it is dark. */
  readonly lift: boolean
  /** The output sharpening (the printer version only). */
  readonly sharpen: boolean
}

export const NO_FINISH: Finish = { lift: false, sharpen: false }
