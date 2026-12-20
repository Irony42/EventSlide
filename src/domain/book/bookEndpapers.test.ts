import { describe, expect, it } from 'vitest'
import { asPhotoId } from '../shared/ids'
import {
  ENDPAPER_LEAVES,
  MOSAIC_CELLS,
  dominoVariantOf,
  endpaperKindOf,
  endpaperLeaves,
  flatEndpaperOf,
  mosaicCells,
  mosaicTiles,
  resolveEndpapers,
} from './bookEndpapers'
import { BOOK_STYLES } from './bookOptionsV2'
import { resolveBookColours } from './bookStyles'

const photo = (n: number, minute = n) => ({
  id: asPhotoId(`p${String(n).padStart(4, '0')}`),
  createdAt: new Date(Date.UTC(2026, 5, 13, 18, minute)),
})
const photos = (count: number) => Array.from({ length: count }, (_, i) => photo(i + 1))
const colours = resolveBookColours('classique', 345)

describe('endpaper pages', () => {
  it('are two faces at each end when a kind is chosen, and none otherwise', () => {
    expect(endpaperLeaves(undefined)).toEqual([])
    expect(endpaperLeaves('none')).toEqual([])
    expect(endpaperLeaves('mosaic')).toHaveLength(ENDPAPER_LEAVES)
    expect(endpaperLeaves('colour').every((page) => page.template === 'endpaper')).toBe(true)
  })

  it('name no kind for `none` or an absent choice', () => {
    expect(endpaperKindOf(undefined)).toBeNull()
    expect(endpaperKindOf('none')).toBeNull()
    expect(endpaperKindOf('pattern')).toBe('pattern')
  })
})

describe('the flat endpaper of each style', () => {
  it.each(BOOK_STYLES)(
    '%s has a ground and marks that are not the same colour when it prints a texture',
    (style) => {
      const flat = flatEndpaperOf(style, resolveBookColours(style, 345))
      expect(flat.ground).toMatch(/^#[0-9a-f]{6}$/i)
      if (flat.texture !== 'plain') expect(flat.mark).not.toBe(flat.ground)
    },
  )

  it('is tracing paper with creases for Album noir, newsprint dots for La Gazette, film for Planche', () => {
    expect(flatEndpaperOf('noir', colours).texture).toBe('folds')
    expect(flatEndpaperOf('gazette', colours).texture).toBe('dots')
    expect(flatEndpaperOf('planche', colours).ground).toBe('#121212')
  })

  it('takes the theme accent elsewhere', () => {
    expect(flatEndpaperOf('riso', colours).ground).toBe(colours.accent)
  })
})

describe('the marbled paper', () => {
  it('has the same motif for the same seed and covers the three motifs across seeds', () => {
    expect(dominoVariantOf('event-1')).toBe(dominoVariantOf('event-1'))
    const seen = new Set(Array.from({ length: 60 }, (_, i) => dominoVariantOf(`event-${i}`)))
    expect([...seen].sort()).toEqual([0, 1, 2])
  })
})

describe('the mosaic', () => {
  it('holds the photographs it is given, each once, and nothing else', () => {
    const given = photos(30)
    const tiles = mosaicTiles(given, 's', null)
    expect([...tiles].sort()).toEqual(given.map((p) => p.id).sort())
  })

  it('is the same for the same seed and a different one for another', () => {
    const given = photos(50)
    expect(mosaicTiles(given, 'a', null)).toEqual(mosaicTiles([...given].reverse(), 'a', null))
    expect(mosaicTiles(given, 'a', null)).not.toEqual(mosaicTiles(given, 'b', null))
  })

  it('keeps 441 photographs at most, in a deterministic draw', () => {
    const tiles = mosaicTiles(photos(600), 's', null)
    expect(tiles).toHaveLength(MOSAIC_CELLS)
    expect(new Set(tiles).size).toBe(MOSAIC_CELLS)
  })

  it('puts the cover first, even when the draw left it out, and ignores a cover that is not given', () => {
    const given = photos(600)
    const cover = given[599]!.id
    expect(mosaicTiles(given, 's', cover)[0]).toBe(cover)
    expect(mosaicTiles(given, 's', cover)).toHaveLength(MOSAIC_CELLS)
    expect(mosaicTiles(given, 's', asPhotoId('gone'))).not.toContain('gone')
  })

  it('orders ties of arrival by id, so the draw never depends on the order of the rows', () => {
    const same = [photo(2, 5), photo(1, 5), photo(3, 5)]
    expect(mosaicTiles(same, 's', null)).toEqual(mosaicTiles([...same].reverse(), 's', null))
  })

  it('deals 441 cells with the first tile in the middle, a new deal for each face', () => {
    const cells = mosaicCells(40, 's', 0)
    expect(cells).toHaveLength(MOSAIC_CELLS)
    expect(cells[220]).toBe(0)
    expect(cells.every((cell) => cell >= 0 && cell < 40)).toBe(true)
    expect(mosaicCells(40, 's', 1)).not.toEqual(cells)
    expect(mosaicCells(40, 's', 0)).toEqual(cells)
  })

  it('repeats tiles when there are fewer than cells, and never puts a tile next to itself on a seam of deals', () => {
    const cells = mosaicCells(2, 's', 0)
    expect(new Set(cells)).toEqual(new Set([0, 1]))
    expect(mosaicCells(1, 's', 0).every((cell) => cell === 0)).toBe(true)
    for (let leaf = 0; leaf < 20; leaf += 1) {
      const dealt = mosaicCells(3, `seam-${leaf}`, 0)
      for (let at = 1; at < dealt.length; at += 1) {
        if (at === 220 || at === 221) continue
        expect(dealt[at]).not.toBe(dealt[at - 1])
      }
    }
  })

  it('has no cells for no tiles', () => {
    expect(mosaicCells(0, 's', 0)).toEqual([])
  })
})

describe('resolveEndpapers', () => {
  it('is null for none', () => {
    expect(resolveEndpapers('none', 'classique', colours, photos(3), 's', null)).toBeNull()
    expect(resolveEndpapers(undefined, 'classique', colours, photos(3), 's', null)).toBeNull()
  })

  it('carries tiles for a mosaic only, and the crystal ink on Album noir', () => {
    const mosaic = resolveEndpapers('mosaic', 'classique', colours, photos(3), 's', null)!
    expect(mosaic.tiles).toHaveLength(3)
    expect(resolveEndpapers('pattern', 'classique', colours, photos(3), 's', null)!.tiles).toEqual(
      [],
    )
    expect(resolveEndpapers('pattern', 'noir', colours, photos(3), 's', null)!.ink).toBe('#dcd9d0')
    expect(mosaic.ink).toBe(colours.ink)
  })
})
