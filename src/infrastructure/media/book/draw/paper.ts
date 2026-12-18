import { grainTexture, kraftTexture } from '../bookImages'
import { TRIM_PT, origin, type DrawContext } from './context'
import { sharedImage } from './images'

export const drawPaper = async (ctx: DrawContext): Promise<void> => {
  const { doc, input, mode } = ctx
  const size = TRIM_PT + 2 * origin(mode)
  doc.rect(0, 0, size, size).fill(input.colours.paper)
  if (input.style.paperKind === 'uncoated') {
    // Opaque fibres in the paper's own colour: the same in the printer version, which has no transparency.
    const tile = await grainTexture()
    const edge = 256 * 0.5
    for (let x = 0; x < size; x += edge) {
      for (let y = 0; y < size; y += edge) {
        doc.image(sharedImage(doc, 'grain', tile) as never, x, y, { width: edge, height: edge })
      }
    }
  }
  if (input.style.paperKind === 'kraft') {
    const tile = await kraftTexture()
    const edge = 256 * 0.6
    for (let x = 0; x < size; x += edge) {
      for (let y = 0; y < size; y += edge) {
        doc.image(sharedImage(doc, 'kraft', tile) as never, x, y, { width: edge, height: edge })
      }
    }
  }
}
