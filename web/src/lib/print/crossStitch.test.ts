import { describe, expect, it } from 'vitest'
import { de } from '../i18n/de'
import { en } from '../i18n/en'
import { es } from '../i18n/es'
import { fr } from '../i18n/fr'
import { it as italian } from '../i18n/it'
import { nl } from '../i18n/nl'
import { pt } from '../i18n/pt'
import {
  ACCENT_ROWS,
  GLYPH_COLUMNS,
  GLYPH_ROWS,
  stitchLayout,
  stitchPath,
  undrawnLetters,
} from './crossStitch'

const WORDS = [fr, en, de, es, italian, nl, pt].map(
  (language) => language.printKit.tableKit.marche.stitchedMenu,
)

describe('the cross-stitched word', () => {
  it('draws every letter of the word of each of the 7 print languages', () => {
    expect(WORDS).toHaveLength(7)
    for (const word of WORDS) expect(undrawnLetters(word), word).toEqual([])
  })

  it('names a letter it cannot draw, instead of dropping it', () => {
    expect(undrawnLetters('MENÜ')).toEqual([])
    expect(undrawnLetters('MEN1')).toEqual(['1'])
    expect(undrawnLetters('MEÇU')).toEqual(['Ç'])
    expect(undrawnLetters('MENU MENU')).toEqual([])
  })

  it('draws the whole alphabet and the accents the 7 words need', () => {
    for (const letter of 'ABCDEFGHIJKLMNOPQRSTUVWXYZÀÁÂÃÄÈÉÊËÌÍÎÏÒÓÔÖÙÚÛÜ') {
      expect(undrawnLetters(letter), letter).toEqual([])
    }
  })

  it('is as wide as its letters and their gaps, and seven rows tall without an accent', () => {
    const layout = stitchLayout('MENU')
    expect(layout.columns).toBe(4 * GLYPH_COLUMNS + 3)
    expect(layout.rows).toBe(GLYPH_ROWS)
    expect(Math.max(...layout.crosses.map((cross) => cross.column))).toBeLessThan(layout.columns)
    expect(Math.max(...layout.crosses.map((cross) => cross.row))).toBe(GLYPH_ROWS - 1)
  })

  it('adds two rows above for an accent, and draws it over the letter', () => {
    const plain = stitchLayout('MENU')
    const umlaut = stitchLayout('MENÜ')
    expect(umlaut.rows).toBe(GLYPH_ROWS + ACCENT_ROWS)
    expect(Math.min(...umlaut.crosses.map((cross) => cross.row))).toBe(ACCENT_ROWS - 1)
    // The same capitals, only moved down, plus the two dots.
    expect(umlaut.crosses.length).toBe(plain.crosses.length + 2)
  })

  it('tells the acute from the grave', () => {
    expect(stitchLayout('Ú').crosses).not.toEqual(stitchLayout('Ù').crosses)
  })

  it('makes two stitches per cross', () => {
    const layout = stitchLayout('I')
    const path = stitchPath(layout)
    expect(path.match(/M/g)).toHaveLength(layout.crosses.length * 2)
    expect(stitchPath(stitchLayout(''))).toBe('')
  })
})
