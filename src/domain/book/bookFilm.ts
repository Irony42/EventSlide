/**
 * The sprocket holes of the film strips on Planche-contact's cover, in millimetres of a strip: two rows of holes,
 * the same in the PDF and in the preview.
 */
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
