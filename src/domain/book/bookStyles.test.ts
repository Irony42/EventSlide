import { describe, expect, it } from 'vitest'
import { BOOK_STYLES } from './bookOptionsV2'
import { slotForStyle, isContained } from './bookSlots'
import { contrastOfHex, MIN_TEXT_CONTRAST } from './bookColours'
import { BOOK_STYLE_DEFS, NOIR_TOKENS, resolveBookColours } from './bookStyles'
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
    [
      'noir',
      {
        loud: false,
        heartsBadge: false,
        missionOverlay: false,
        mount: 'corners',
        paperKind: 'darkMatte',
        cover: 'cloth',
        fullTemplate: 'single',
        captionStyle: 'gel',
        chapterOpener: 'glassine',
        paper: '#16151a',
        ink: '#f2efe6',
        photoMarginPct: 11,
        fullBleed: false,
        wide: false,
        minBodySize: 10.5,
      },
    ],
    [
      'planche',
      {
        loud: false,
        heartsBadge: false,
        missionOverlay: false,
        mount: 'frame',
        paperKind: 'barytaMatte',
        cover: 'roll',
        fullTemplate: 'single',
        captionStyle: 'frameNo',
        chapterOpener: 'contact',
        completionPage: false,
        paper: '#f1f0ec',
        ink: '#121212',
        titleFont: 'Archivo Narrow',
        photoMarginPct: 7,
        fullBleed: false,
        wide: true,
        minBodySize: 9,
      },
    ],
    [
      'collection',
      {
        loud: false,
        heartsBadge: false,
        missionOverlay: false,
        mount: 'sticker',
        paperKind: 'coatedMatte',
        cover: 'flatColour',
        fullTemplate: 'single',
        captionStyle: 'stickerNo',
        chapterOpener: 'series',
        completionPage: true,
        paper: '#e8ecf1',
        ink: '#14213d',
        titleFont: 'Barlow Condensed',
        bodyFont: 'Barlow',
        photoMarginPct: 6,
        fullBleed: false,
        wide: false,
        minBodySize: 9,
      },
    ],
  ] as const)('%s', (style, fields) => {
    expect(BOOK_STYLE_DEFS[style]).toMatchObject(fields)
  })

  it('has a definition under its own id for every style', () => {
    for (const style of BOOK_STYLES) expect(BOOK_STYLE_DEFS[style].id).toBe(style)
  })
})

describe('Album noir', () => {
  it('keeps the three first styles on plain captions and centred chapters', () => {
    for (const style of ['classique', 'magazine', 'souvenir'] as const) {
      expect(BOOK_STYLE_DEFS[style].captionStyle).toBe('plain')
      expect(BOOK_STYLE_DEFS[style].chapterOpener).toBe('centered')
    }
  })

  it('reads the theme accent on the tracing paper at 4.5:1, for every hue of the wheel', () => {
    for (let hue = 0; hue < 360; hue += 5) {
      const { accentOnGlass } = resolveBookColours('noir', hue)
      expect(contrastOfHex(accentOnGlass, NOIR_TOKENS.glass), String(hue)).toBeGreaterThanOrEqual(
        MIN_TEXT_CONTRAST,
      )
    }
  })

  it('reads the accent text (the stats kicker) on the black paper at 4.5:1, for every hue', () => {
    for (let hue = 0; hue < 360; hue += 5) {
      const { accentText, paper } = resolveBookColours('noir', hue)
      expect(contrastOfHex(accentText, paper), String(hue)).toBeGreaterThanOrEqual(
        MIN_TEXT_CONTRAST,
      )
    }
  })

  it('has light ink on its black paper: every caption is at least 7:1', () => {
    const { paper, ink } = BOOK_STYLE_DEFS.noir
    expect(contrastOfHex(ink, paper)).toBeGreaterThanOrEqual(7)
    expect(contrastOfHex(NOIR_TOKENS.soft, paper)).toBeGreaterThanOrEqual(7)
    expect(contrastOfHex(NOIR_TOKENS.glassInk, NOIR_TOKENS.glass)).toBeGreaterThanOrEqual(7)
    expect(contrastOfHex(NOIR_TOKENS.glassSoft, NOIR_TOKENS.glass)).toBeGreaterThanOrEqual(7)
  })
})

describe('where a full page goes', () => {
  it('is a single in a style that lays it as one, contained whole', () => {
    const classique = BOOK_STYLE_DEFS.classique
    const slot = slotForStyle(classique, 'full', 0)

    expect(slot).toEqual({ ...BOOK_TEMPLATES.single.slots[0], y: 9, h: 70 })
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
