import { describe, expect, it } from 'vitest'
import {
  PLACES_PER_PRINT_MAX,
  REFERENCE_LINK_MODULES,
  TABLE_COLLECTIONS,
  TABLE_COLLECTION_COLOURS,
  TABLE_MIN_MODULE_MM,
  TABLE_OBJECTS,
  isTableQrTooSmall,
  onColourOf,
  placeBatchesOf,
  tableFaceOf,
  tableFloorCqw,
  tableObjectsWithSmallQr,
  tableQrMm,
  defisFaceOf,
  type DefisFace,
} from './tableDesigns'

const FORMATS: readonly DefisFace[] = ['a6', 'a5', 'door', 'board']

describe('the QR of a table object', () => {
  it.each(TABLE_OBJECTS.flatMap((object) => FORMATS.map((format) => [object, format] as const)))(
    '%s (%s) prints at least 0.6 mm per module for a link of 37 characters in level M',
    (object, format) => {
      expect(tableQrMm(object, format) / REFERENCE_LINK_MODULES).toBeGreaterThanOrEqual(
        TABLE_MIN_MODULE_MM,
      )
      expect(isTableQrTooSmall(object, REFERENCE_LINK_MODULES, format)).toBe(false)
    },
  )

  it('warns for the objects that a longer link would shrink under the readable size', () => {
    expect(tableObjectsWithSmallQr(37)).toEqual([])
    // A version 5 code (45 modules, a link of 60 characters or a level H) is too fine for a card and a menu.
    expect(tableObjectsWithSmallQr(45)).toEqual(['cartes', 'menu'])
    expect(isTableQrTooSmall('cartes', 45)).toBe(true)
    expect(isTableQrTooSmall('places', 45)).toBe(false)
  })

  it('draws the cards of a challenge with the largest share, as their face is the smallest', () => {
    expect(tableFaceOf('cartes').qrShare).toBeGreaterThan(tableFaceOf('menu').qrShare)
  })
})

describe('the challenges of a collection', () => {
  it("are drawn on the host's format, except where a collection has an object of its own", () => {
    expect(defisFaceOf('essentiel', 'a5')).toBe('a5')
    expect(defisFaceOf('hotel', 'a5')).toBe('door')
    expect(defisFaceOf('jeux', 'a6')).toBe('board')
  })

  it('are a door hanger of 95 x 200 mm, three to a landscape A4, and a board of 287 x 200 mm, one', () => {
    expect(tableFaceOf('defis', 'door')).toMatchObject({
      widthMm: 95,
      heightMm: 200,
      perSheet: 3,
      qrShare: 0.28,
      landscape: true,
    })
    expect(tableFaceOf('defis', 'board')).toMatchObject({
      widthMm: 287,
      heightMm: 200,
      perSheet: 1,
      qrShare: 0.185,
      landscape: true,
    })
  })

  it("keep the board's text floor at 0.8 cqw (spec 52 §6.2)", () => {
    expect(tableFloorCqw('defis', 'board')).toBeCloseTo(0.8, 1)
  })
})

describe('the text floor', () => {
  it('is the same 2.3 mm on every face, in cqw of its width', () => {
    expect(tableFloorCqw('cartes')).toBeCloseTo(3.65, 1)
    expect(tableFloorCqw('menu')).toBeCloseTo(2.42, 1)
    expect(tableFloorCqw('defis', 'a5')).toBeLessThan(tableFloorCqw('defis', 'a6'))
  })
})

describe('the sheets', () => {
  it('lays each object on the A4 without overflowing it', () => {
    for (const object of TABLE_OBJECTS) {
      for (const format of FORMATS) {
        const face = tableFaceOf(object, format)
        const [sheetW, sheetH] = face.landscape ? [297, 210] : [210, 297]
        const columns = Math.floor(sheetW / face.widthMm)
        const rows = Math.floor(sheetH / face.heightMm)
        expect(columns * rows, `${object} ${format}`).toBeGreaterThanOrEqual(face.perSheet)
      }
    }
  })

  it('cuts a list into batches of at most 300 places', () => {
    expect(PLACES_PER_PRINT_MAX).toBe(300)
    expect(placeBatchesOf(0)).toEqual([])
    expect(placeBatchesOf(300)).toEqual([{ from: 1, to: 300 }])
    expect(placeBatchesOf(301)).toEqual([
      { from: 1, to: 300 },
      { from: 301, to: 301 },
    ])
    expect(placeBatchesOf(650).at(-1)).toEqual({ from: 601, to: 650 })
  })
})

describe('the collections', () => {
  it('has a colour for each', () => {
    for (const collection of TABLE_COLLECTIONS) {
      expect(TABLE_COLLECTION_COLOURS[collection]).toMatch(/^#[0-9a-f]{6}$/)
    }
  })

  it('puts black ink on a light colour and white on a dark one', () => {
    expect(onColourOf('#ffe08a')).toBe('#141414')
    expect(onColourOf('#1c2f58')).toBe('#ffffff')
    expect(onColourOf('nonsense')).toBe('#ffffff')
  })
})

describe('the smallest module a code may have', () => {
  it('is too small strictly below the line, and fine on it', () => {
    // A code whose module is exactly the minimum is readable: only less than it is refused.
    const modules = tableQrMm('places') / TABLE_MIN_MODULE_MM
    expect(isTableQrTooSmall('places', modules + 0.01)).toBe(true)
    expect(isTableQrTooSmall('places', modules - 0.01)).toBe(false)
    expect(isTableQrTooSmall('places', tableQrMm('places') / 0.6)).toBe(false)
  })
})
