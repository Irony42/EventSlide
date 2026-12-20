import { describe, expect, it } from 'vitest'
import { THEME_AMBIANCES } from '../events/eventTheme'
import {
  autoRetouchOf,
  BOOK_COVERS,
  BOOK_ENDPAPERS,
  BOOK_GUESTBOOKS,
  BOOK_OPENERS,
  BOOK_SELECTION_TARGETS,
  BOOK_STYLES,
  defaultBookStyle,
  designOptionsOf,
  legacyBookOptions,
} from './bookOptionsV2'

describe('defaultBookStyle', () => {
  it('suggests the style that looks like the wall', () => {
    expect(Object.fromEntries(THEME_AMBIANCES.map((a) => [a, defaultBookStyle(a)]))).toEqual({
      noces: 'classique',
      flocons: 'noir',
      champagne: 'classique',
      champs: 'classique',
      eventslide: 'classique',
      custom: 'classique',
      riviera: 'magazine',
      cabaret: 'magazine',
      minuit: 'noir',
      guinguette: 'riso',
      bivouac: 'souvenir',
      veillee: 'souvenir',
      billetdoux: 'riso',
      sortilege: 'noir',
    })
  })
})

describe('closed lists', () => {
  it('name eight styles and three lengths', () => {
    expect([...BOOK_STYLES]).toEqual([
      'classique',
      'magazine',
      'souvenir',
      'noir',
      'planche',
      'gazette',
      'collection',
      'riso',
    ])
    expect([...BOOK_SELECTION_TARGETS]).toEqual([60, 120, 200])
  })
})

describe('legacyBookOptions', () => {
  it('turns a v1 request into a Classique book with every photo, no guest book, no printer version', () => {
    expect(
      legacyBookOptions({
        title: 'Noces',
        subtitle: 'Juin',
        language: 'de',
        layout: 'four',
        showAuthors: false,
        showCaptions: true,
      }),
    ).toEqual({
      title: 'Noces',
      subtitle: 'Juin',
      language: 'de',
      style: 'classique',
      selection: { kind: 'all' },
      showAuthors: false,
      showCaptions: true,
      includeGuestbook: false,
      printVersion: false,
      timeZone: 'Europe/Paris',
    })
  })
})

describe('designOptionsOf (spec 46)', () => {
  it('keeps the choices that were made and leaves the others out, so a stored object stays small', () => {
    expect(designOptionsOf({ cover: undefined, opener: 'hour', timeline: false })).toEqual({
      opener: 'hour',
      timeline: false,
    })
    expect(Object.keys(designOptionsOf({ cover: undefined }))).toEqual([])
  })

  it('carries all eight', () => {
    const all = {
      cover: 'roll',
      opener: 'tab',
      endpapers: 'colour',
      guestbook: 'cards',
      timeline: true,
      hourFooter: true,
      emptyCases: true,
      autoRetouch: false,
    } as const

    expect(designOptionsOf(all)).toEqual(all)
  })

  it('keeps the printer preset only once the host chose it', () => {
    expect(designOptionsOf({ printPreset: 'layflat' })).toEqual({ printPreset: 'layflat' })
    expect(Object.keys(designOptionsOf({ printPreset: undefined }))).toEqual([])
  })

  it('reads an absent retouch as on, and only an explicit false as off (spec 48, question 1)', () => {
    expect(autoRetouchOf({})).toBe(true)
    expect(autoRetouchOf({ autoRetouch: undefined })).toBe(true)
    expect(autoRetouchOf({ autoRetouch: true })).toBe(true)
    expect(autoRetouchOf({ autoRetouch: false })).toBe(false)
    expect(designOptionsOf({ autoRetouch: undefined })).toEqual({})
  })

  it('keeps the missions flag only once the host chose it', () => {
    expect(designOptionsOf({ missions: false })).toEqual({ missions: false })
    expect(designOptionsOf({ missions: true })).toEqual({ missions: true })
    expect(Object.keys(designOptionsOf({ missions: undefined }))).toEqual([])
  })

  it('lists the values of section 8.3 of the spec', () => {
    expect(BOOK_COVERS).toEqual([
      'auto',
      'plain',
      'photoFull',
      'cloth',
      'masthead',
      'typeBig',
      'cahier',
      'roll',
    ])
    expect(BOOK_OPENERS).toEqual(['auto', 'hour', 'contact', 'bandeau', 'glassine', 'tab', 'flat'])
    expect(BOOK_ENDPAPERS).toEqual(['none', 'colour', 'mosaic', 'pattern'])
    expect(BOOK_GUESTBOOKS).toEqual([
      'auto',
      'postcards',
      'letters',
      'columns',
      'cards',
      'pencil',
      'back',
    ])
  })
})
