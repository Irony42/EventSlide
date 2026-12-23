/**
 * The white band under a Polaroid print, shared by the PDF and the preview. A photograph that answers a mission writes
 * it there, under its caption, never over the photograph.
 */

/** A line of the band, in points from the bottom edge of the photograph. */
export interface BandLine {
  readonly top: number
  readonly h: number
}

export const POLAROID_MISSION = { size: 9, floor: 5 } as const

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
