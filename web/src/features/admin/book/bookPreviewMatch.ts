/**
 * Drawing rules the preview shares with the PDF. Mirrors of `src/domain/book/bookTextFit.ts`, `bookPolaroid.ts` and
 * `bookFilm.ts` (the web app does not import `src/domain`): `bookPreviewMatch.test.ts` and the domain's
 * `bookTextFit.test.ts` pin the same vectors, so a change on one side fails on the other.
 */

/** A text that does not fit shrinks by this step down to the floor; past it, it is shown whole, never cut. */
export const TEXT_FIT_STEP_PT = 0.5
export const TEXT_FIT_FLOOR_PT = 6

export interface BandLine {
  readonly top: number
  readonly h: number
}

export const POLAROID_MISSION = { size: 9, floor: 5 } as const

export const POLAROID_NAME = { size: 11, floor: 9, h: 14 } as const

export const polaroidNameRoom = (hasName: boolean, bandIsUsed: boolean): number =>
  hasName && bandIsUsed ? POLAROID_NAME.h : 0

export const polaroidNameLine = (band: number, extra: number): BandLine => ({
  top: extra > 0 ? band : (band - POLAROID_NAME.h) / 2,
  h: POLAROID_NAME.h,
})

export const frameCaptionSpan = (
  slot: { readonly x: number; readonly w: number },
  photoX: number,
  large: boolean,
): { readonly x: number; readonly w: number } => {
  const w = Math.max(slot.x + slot.w - photoX, (large ? 0.75 : 0.9) * slot.w)
  return { x: slot.x + slot.w - w, w }
}

export const polaroidBandLines = (
  band: number,
  hasCaption: boolean,
  hasMission: boolean,
): { readonly caption: BandLine; readonly mission: BandLine | null } => {
  if (!hasMission) return { caption: { top: 0.1 * band, h: 0.8 * band }, mission: null }
  if (!hasCaption) return { caption: { top: 0, h: 0 }, mission: { top: 0.3 * band, h: 0.4 * band } }
  return {
    caption: { top: 0.04 * band, h: 0.6 * band },
    mission: { top: 0.64 * band, h: 0.34 * band },
  }
}

export const ROLL_STRIP = { w: 168, h: 34 } as const
export const ROLL_HOLE = { w: 2.2, h: 1.6, radius: 0.4 } as const
const PITCH = 4.2
const MARGIN = 5

export const rollHoles = (): readonly { readonly x: number; readonly y: number }[] => {
  const holes: { x: number; y: number }[] = []
  for (const y of [0.7, 31.7])
    for (let i = 0; MARGIN + i * PITCH < ROLL_STRIP.w - MARGIN; i += 1)
      holes.push({ x: MARGIN + i * PITCH + 1, y })
  return holes
}
