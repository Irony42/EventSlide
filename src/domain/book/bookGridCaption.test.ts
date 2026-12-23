import { describe, expect, it } from 'vitest'
import { PAGE_PT } from './bookCaptionLayout'
import { creditLineOf, layoutUnderGrid, writesUnderGrid } from './bookGridCaption'
import { BOOK_TEMPLATES } from './bookTemplates'

/** A measure of fixed advance: half the size per character, lines of 1.2 times the size. */
const measure = (_role: string, text: string, width: number, size: number) => {
  const perLine = Math.max(1, Math.floor(width / (size / 2)))
  const lineHeight = 1.2 * size
  return { height: Math.ceil(text.length / perLine) * lineHeight, lineHeight }
}

const slots = BOOK_TEMPLATES.grid4.slots
const nothing = { caption: null, credit: null }
const bottom = (box: { y: number; h: number }) => box.y + box.h

describe('words under a photograph of a grid (spec 53, P9)', () => {
  it('is for the pages of several photographs of Classique and Magazine only', () => {
    expect(writesUnderGrid('classique', 'grid4')).toBe(true)
    expect(writesUnderGrid('magazine', 'strip6')).toBe(true)
    expect(writesUnderGrid('magazine', 'full')).toBe(false)
    expect(writesUnderGrid('classique', 'single')).toBe(false)
    expect(writesUnderGrid('classique', 'favourites')).toBe(false)
    expect(writesUnderGrid('classique', 'missionSheet')).toBe(false)
    expect(writesUnderGrid('souvenir', 'grid4')).toBe(false)
  })

  it('writes the name and the hour, or whichever the book prints', () => {
    // Unbreakable spaces inside the hour: a narrow line breaks after the comma only.
    const hour = '18 h 12'.replaceAll(' ', String.fromCharCode(0xa0))
    expect(creditLineOf('Inès', '18 h 12')).toBe(`Inès, ${hour}`)
    expect(creditLineOf(null, '18 h 12')).toBe(hour)
    expect(creditLineOf('Inès', '')).toBe('Inès')
    expect(creditLineOf(null, null)).toBeNull()
  })

  it('leaves a cell with nothing to write as its slot', () => {
    const cells = layoutUnderGrid(
      slots,
      slots.map(() => nothing),
      measure,
    )
    expect(cells.map((c) => c.photo)).toEqual(slots.map(({ x, y, w, h }) => ({ x, y, w, h })))
  })

  it('writes under the photograph, inside the slot, and keeps the shape of the slot', () => {
    const cells = layoutUnderGrid(
      slots,
      slots.map(() => ({ caption: 'La table 4', credit: 'Karim' })),
      measure,
    )
    for (const [i, cell] of cells.entries()) {
      const slot = slots[i]!
      expect(cell.photo.w / cell.photo.h).toBeCloseTo(slot.w / slot.h)
      expect(cell.photo.x + cell.photo.w / 2).toBeCloseTo(slot.x + slot.w / 2)
      expect(cell.caption!.box.y).toBeGreaterThan(bottom(cell.photo))
      expect(cell.credit!.box.y).toBeGreaterThanOrEqual(bottom(cell.caption!.box))
      expect(bottom(cell.credit!.box)).toBeCloseTo(bottom(slot))
    }
  })

  it('gives the photographs of a row the same room, and not the other row', () => {
    const cells = layoutUnderGrid(
      slots,
      [{ caption: 'a'.repeat(100), credit: 'x' }, nothing, nothing, nothing],
      measure,
    )
    expect(cells[1]!.photo.h).toBeCloseTo(cells[0]!.photo.h)
    expect(cells[0]!.photo.h).toBeLessThan(slots[0]!.h)
    expect(cells[2]!.photo.h).toBe(slots[2]!.h)
  })

  it('shrinks a caption past three lines down to 9 pt, then gives it the lines it needs', () => {
    const width = (slots[0]!.w / 100) * PAGE_PT
    const sizeOf = (length: number) =>
      layoutUnderGrid([slots[0]!], [{ caption: 'a'.repeat(length), credit: null }], measure)[0]!
        .caption!
    expect(sizeOf(20).size).toBe(11)
    const threeLinesAtTen = 3 * Math.floor(width / 5)
    expect(sizeOf(threeLinesAtTen).size).toBe(10)
    const endless = sizeOf(600)
    expect(endless.size).toBe(9)
    expect(endless.box.h).toBeCloseTo(
      (measure('body', 'a'.repeat(600), width, 9).height / PAGE_PT) * 100,
    )
  })
})
