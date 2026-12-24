import { describe, expect, it } from 'vitest'
import { holdsWhole, isContained, slotForStyle } from './bookSlots'
import { BOOK_STYLE_DEFS } from './bookStyles'
import { BANDEAU_SLOT, BOOK_TEMPLATES } from './bookTemplates'

const { classique, magazine, souvenir } = BOOK_STYLE_DEFS

describe('slotForStyle', () => {
  it('gives a chapter opener the banner slot, whatever the style', () => {
    for (const style of [classique, magazine, souvenir]) {
      expect(slotForStyle(style, 'chapter', 0)).toBe(BANDEAU_SLOT)
    }
  })

  it('gives a full page the single slot in Classique and an inset one in Souvenir', () => {
    expect(slotForStyle(classique, 'full', 0)).toEqual({
      ...BOOK_TEMPLATES.single.slots[0],
      y: 9,
      h: 70,
    })
    expect(slotForStyle(souvenir, 'full', 0)).toEqual({ x: 8, y: 8, w: 84, h: 84, role: 'hero' })
    expect(slotForStyle(magazine, 'full', 0)).toEqual(BOOK_TEMPLATES.full.slots[0])
  })

  it('leaves a lone photograph of a style that bleeds to the edge, and grows the cells of a grid', () => {
    expect(slotForStyle(magazine, 'wide', 0)).toEqual(BOOK_TEMPLATES.wide.slots[0])
    const cell = BOOK_TEMPLATES.grid4.slots[0]!
    expect(slotForStyle(magazine, 'grid4', 0)).toMatchObject({
      x: cell.x - 0.7,
      y: cell.y - 0.7,
      w: cell.w + 1.4,
      h: cell.h + 1.4,
    })
    expect(slotForStyle(BOOK_STYLE_DEFS.planche, 'grid4', 0)).toEqual(cell)
  })

  it('starts and ends the photographs of facing pages on the same lines, without reshaping them', () => {
    for (const style of [classique, BOOK_STYLE_DEFS.noir]) {
      for (const template of [
        'twoStack',
        'heroTwo',
        'grid4',
        'portraitHero',
        'grid4Portrait',
      ] as const) {
        const slots = BOOK_TEMPLATES[template].slots.map((_, i) => slotForStyle(style, template, i))
        expect(Math.min(...slots.map((s) => s.y)), template).toBeCloseTo(9)
        expect(Math.max(...slots.map((s) => s.y + s.h)), template).toBeCloseTo(88)
        slots.forEach((slot, i) => {
          const was = BOOK_TEMPLATES[template].slots[i]!
          expect(slot.w / slot.h, template).toBeCloseTo(was.w / was.h)
        })
      }
      expect(slotForStyle(style, 'twoSide', 0)).toEqual(BOOK_TEMPLATES.twoSide.slots[0])
      expect(slotForStyle(style, 'favourites', 0)).toEqual(BOOK_TEMPLATES.favourites.slots[0])
    }
  })

  it('never grows the cells of the favourites page, even in Magazine', () => {
    expect(slotForStyle(magazine, 'favourites', 1)).toEqual(BOOK_TEMPLATES.favourites.slots[1])
  })
})

describe('isContained', () => {
  it('contains a slot that says so, and a full page of Classique only', () => {
    expect(isContained(classique, 'single', BOOK_TEMPLATES.single.slots[0]!)).toBe(true)
    expect(isContained(classique, 'full', BOOK_TEMPLATES.single.slots[0]!)).toBe(true)
    expect(isContained(souvenir, 'full', slotForStyle(souvenir, 'full', 0))).toBe(false)
    expect(isContained(magazine, 'grid4', BOOK_TEMPLATES.grid4.slots[0]!)).toBe(false)
  })

  it('contains every slot held in a frame, a white frame or a sticker, and none held on corners or in a polaroid', () => {
    const slot = BOOK_TEMPLATES.grid4.slots[0]!
    for (const mount of ['frame', 'whiteFrame', 'sticker'] as const)
      expect(isContained({ ...magazine, mount }, 'grid4', slot), mount).toBe(true)
    for (const mount of ['none', 'corners', 'polaroid'] as const)
      expect(isContained({ ...magazine, mount }, 'grid4', slot), mount).toBe(false)
  })
})

describe('a print held whole (spec 53, P2)', () => {
  const { noir, planche, gazette, collection, riso } = BOOK_STYLE_DEFS
  const cell = (style: typeof classique, template: 'grid4' | 'full' | 'single') =>
    holdsWhole(style, template, slotForStyle(style, template, 0))

  it.each([souvenir, noir, planche, gazette, collection])(
    'is every print of $id, whatever its slot says',
    (style) => {
      expect(cell(style, 'grid4')).toBe(true)
    },
  )

  it('is a lone print of Classique, never a cell of a grid', () => {
    expect(cell(classique, 'single')).toBe(true)
    expect(cell(classique, 'grid4')).toBe(false)
    expect(cell(magazine, 'grid4')).toBe(false)
  })

  it('is never a double page nor a contact sheet’s frame', () => {
    for (const style of [classique, souvenir, noir, planche]) {
      expect(holdsWhole(style, 'wide', BOOK_TEMPLATES.wide.slots[0]!)).toBe(false)
      expect(holdsWhole(style, 'contactSheet', BOOK_TEMPLATES.contactSheet.slots[0]!)).toBe(false)
    }
  })

  it('follows the slot in Riso, but its full page runs to the cut', () => {
    expect(cell(riso, 'full')).toBe(false)
    expect(cell(riso, 'grid4')).toBe(isContained(riso, 'grid4', slotForStyle(riso, 'grid4', 0)))
  })
})
