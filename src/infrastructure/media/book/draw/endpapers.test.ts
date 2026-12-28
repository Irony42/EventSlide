import { describe, expect, it } from 'vitest'
import { BOOK_STYLES, type BookStyle } from '../../../../domain/book/bookOptionsV2'
import { album, drawAll, renderInputOf } from '../testing/renderFixtures'
import { onceBy } from '../testing/sharedDraws'

/** Spec 49, PR 3: the three endpapers, drawn in each of the eight styles. */
const books = onceBy(async (key: `${BookStyle} ${'colour' | 'pattern' | 'mosaic'}`) => {
  const [style, kind] = key.split(' ') as [BookStyle, 'colour' | 'pattern' | 'mosaic']
  return drawAll(await renderInputOf({ photos: album(30), options: { style, endpapers: kind } }), { strict: true })
})

describe.each(BOOK_STYLES)('%s: the endpapers', { timeout: 60_000 }, (style) => {
  it.each(['colour', 'pattern', 'mosaic'] as const)('draws %s on four faces, whole, with no text', async (kind) => {
    const pages = await books(`${style} ${kind}`)
    const faces = pages.filter((page) => page.name.endsWith(':endpaper'))
    expect(faces).toHaveLength(4)
    for (const face of faces) {
      expect(face.trace).toEqual([])
      expect(face.pdf.length).toBeGreaterThan(500)
    }
    const images = (pdf: Buffer): number => (pdf.toString('latin1').match(/\/Subtype \/Image/g) ?? []).length
    // The paper's own texture (kraft, fibres) is a raster too: a flat or marbled face carries only that, a mosaic adds its 30 tiles.
    // For `colour` it is the same book: that case states what the two others are counted from.
    const base = await books(`${style} colour`)
    const paper = images(base.find((page) => page.name.endsWith(':endpaper'))!.pdf)
    expect(images(faces[0]!.pdf)).toBe(kind === 'mosaic' ? paper + 30 : paper)
  })
})
