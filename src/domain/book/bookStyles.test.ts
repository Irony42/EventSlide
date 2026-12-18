import { describe, expect, it } from 'vitest'
import { BOOK_STYLES } from './bookOptionsV2'
import { slotForStyle, isContained } from './bookSlots'
import { BOOK_STYLE_DEFS } from './bookStyles'
import { BOOK_TEMPLATES } from './bookTemplates'

/**
 * Spec 46, B1: the renderer and the slots read these fields instead of testing the style's id. The
 * values below are what the three first styles did when the id was tested, so a field changed here
 * changes a book that is already printed.
 */
describe('the first three styles, as the fields the renderer reads', () => {
  it.each([
    [
      'classique',
      {
        loud: false,
        heartsBadge: false,
        missionOverlay: false,
        mount: 'none',
        paperKind: 'plain',
        cover: 'plain',
        fullTemplate: 'single',
      },
    ],
    [
      'magazine',
      {
        loud: true,
        heartsBadge: true,
        missionOverlay: true,
        mount: 'none',
        paperKind: 'plain',
        cover: 'photoFull',
        fullTemplate: 'page',
      },
    ],
    [
      'souvenir',
      {
        loud: false,
        heartsBadge: false,
        missionOverlay: false,
        mount: 'polaroid',
        paperKind: 'kraft',
        cover: 'plain',
        fullTemplate: 'inset',
      },
    ],
  ] as const)('%s', (style, fields) => {
    expect(BOOK_STYLE_DEFS[style]).toMatchObject(fields)
  })

  it('has a definition under its own id for every style', () => {
    for (const style of BOOK_STYLES) expect(BOOK_STYLE_DEFS[style].id).toBe(style)
  })
})

describe('where a full page goes', () => {
  it('is a single in a style that lays it as one, contained whole', () => {
    const classique = BOOK_STYLE_DEFS.classique
    const slot = slotForStyle(classique, 'full', 0)

    expect(slot).toEqual(BOOK_TEMPLATES.single.slots[0])
    expect(isContained(classique, 'full', slot)).toBe(true)
  })

  it('is inset by 8 % in a style that lays it inset', () => {
    expect(slotForStyle(BOOK_STYLE_DEFS.souvenir, 'full', 0)).toEqual({
      x: 8,
      y: 8,
      w: 84,
      h: 84,
      role: 'hero',
    })
  })

  it('is the template as it is in a style that runs it to the cut, and not contained', () => {
    const magazine = BOOK_STYLE_DEFS.magazine
    const slot = slotForStyle(magazine, 'full', 0)

    expect(slot).toEqual(BOOK_TEMPLATES.full.slots[0])
    expect(isContained(magazine, 'full', slot)).toBe(false)
  })
})
