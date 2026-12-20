import { describe, expect, it } from 'vitest'
import { BOOK_STYLES } from '../../../../domain/book/bookOptionsV2'
import { album, drawAll, renderInputOf } from '../testing/renderFixtures'

/** Spec 49, PR 3: the three endpapers, drawn in each of the eight styles. */
describe.each(BOOK_STYLES)('%s: the endpapers', { timeout: 60_000 }, (style) => {
  it.each(['colour', 'pattern', 'mosaic'] as const)('draws %s on four faces, whole, with no text', async (kind) => {
    const input = await renderInputOf({ photos: album(30), options: { style, endpapers: kind } })
    const pages = await drawAll(input, { strict: true })
    const faces = pages.filter((page) => page.name.endsWith(':endpaper'))
    expect(faces).toHaveLength(4)
    for (const face of faces) {
      expect(face.trace).toEqual([])
      expect(face.pdf.length).toBeGreaterThan(500)
    }
    const images = (pdf: Buffer): number => (pdf.toString('latin1').match(/\/Subtype \/Image/g) ?? []).length
    // The paper's own texture (kraft, fibres) is a raster too: a flat or marbled face carries only that, a mosaic adds its 30 tiles.
    const base = await drawAll(await renderInputOf({ photos: album(30), options: { style, endpapers: 'colour' } }))
    const paper = images(base.find((page) => page.name.endsWith(':endpaper'))!.pdf)
    expect(images(faces[0]!.pdf)).toBe(kind === 'mosaic' ? paper + 30 : paper)
  })
})
