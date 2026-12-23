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

/**
 * Spec 53, P9: the first name in the white margin, at the bottom right. In points at 21 cm. A name too long for the
 * print shrinks to the floor, then takes several lines and the margin grows: it never leaves the frame.
 */
export const POLAROID_NAME = { size: 11, floor: 9, h: 14, leading: 1.3 } as const

/** Glyphs are measured one by one: this much is kept for what a shaped run adds. */
const NAME_SLACK = 1.02

export interface PolaroidName {
  readonly size: number
  readonly lines: readonly string[]
  /** The height of the lines, in points. */
  readonly h: number
}

/** Cuts after a space or a hyphen, else between two letters. `advances`: the width of each code point at 1 pt. */
const cutName = (chars: readonly string[], advances: readonly number[], room: number): string[] => {
  const lines: string[] = []
  let start = 0
  let width = 0
  let cut = 0
  for (let i = 0; i < chars.length; i += 1) {
    width += advances[i] ?? 0
    if (width > room && i > start && chars[i] !== ' ') {
      const end = cut > start ? cut : i
      lines.push(chars.slice(start, end).join('').trim())
      start = end
      width = advances.slice(start, i + 1).reduce((sum, a) => sum + a, 0)
    }
    if (chars[i] === ' ' || chars[i] === '-') cut = i + 1
  }
  lines.push(chars.slice(start).join('').trim())
  return lines.filter((line) => line !== '')
}

export const layoutPolaroidName = (
  name: string,
  advances: readonly number[],
  width: number,
): PolaroidName => {
  const total = advances.reduce((sum, a) => sum + a, 0) * NAME_SLACK
  let size: number = POLAROID_NAME.size
  while (size > POLAROID_NAME.floor && total * size > width) size -= 0.5
  if (total * size <= width) return { size, lines: [name], h: POLAROID_NAME.h }
  const lines = cutName(Array.from(name), advances, width / (size * NAME_SLACK))
  return { size, lines, h: Math.max(POLAROID_NAME.h, lines.length * size * POLAROID_NAME.leading) }
}

/**
 * What the name adds under the band: its whole height when the band holds a caption or a mission, else only what does
 * not fit in the band.
 */
export const polaroidNameRoom = (h: number, bandIsUsed: boolean, band: number): number => {
  if (h === 0) return 0
  return bandIsUsed ? h : Math.max(0, h - band)
}

/** The name's lines, from the bottom edge of the photograph. */
export const polaroidNameLine = (band: number, bandIsUsed: boolean, h: number): BandLine => ({
  top: bandIsUsed ? band : (Math.max(band, h) - h) / 2,
  h,
})

/**
 * The room and the lines of a name, on a print whose width depends on that room: a taller name narrows the photograph,
 * so the two are settled together (the height only grows).
 */
export const settlePolaroidName = (
  name: string | null,
  advances: readonly number[],
  bandIsUsed: boolean,
  band: number,
  photoWidth: (room: number) => number,
): { readonly room: number; readonly name: PolaroidName | null } => {
  if (name === null) return { room: 0, name: null }
  let h: number = POLAROID_NAME.h
  for (let turn = 0; ; turn += 1) {
    const room = polaroidNameRoom(h, bandIsUsed, band)
    const laid = layoutPolaroidName(name, advances, photoWidth(room))
    if (laid.h <= h + 0.01 || turn === 8) return { room, name: { ...laid, h } }
    h = laid.h
  }
}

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
