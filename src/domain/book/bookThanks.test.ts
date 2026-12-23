import { describe, expect, it } from 'vitest'
import {
  layoutThanks,
  sortedNames,
  thankedItems,
  thanksSpecOf,
  type ThanksSpec,
} from './bookThanks'
import { BOOK_STYLE_DEFS } from './bookStyles'
import { BOOK_STYLES } from './bookOptionsV2'

/** A face whose glyphs are all half their size wide. */
const widthAt = (text: string, size: number): number => text.length * size * 0.5

const plain: ThanksSpec = thanksSpecOf(BOOK_STYLE_DEFS.classique)
const gazette: ThanksSpec = thanksSpecOf(BOOK_STYLE_DEFS.gazette)

const many = (count: number): string[] =>
  Array.from({ length: count }, (_, i) => `Invité ${String(i).padStart(3, '0')}`)

/** Every item is found whole on one line. */
const wholeOn = (lines: readonly { text: string }[], items: readonly string[]): boolean =>
  items.every((item) => lines.some((line) => line.text.includes(item)))

describe('the names of the thanks page (spec 53, P8)', () => {
  it('sorts them as the language of the book does, not by code point', () => {
    expect(sortedNames(['Zoé', 'Émile', 'alice', 'Emma'], 'fr')).toEqual([
      'alice',
      'Émile',
      'Emma',
      'Zoé',
    ])
    // Spanish puts the ñ after every n.
    expect(sortedNames(['Ñaki', 'Nuria', 'Oscar'], 'es')).toEqual(['Nuria', 'Ñaki', 'Oscar'])
  })

  it('keeps one order for two names that differ by case only, whatever the order they came in', () => {
    expect(sortedNames(['léa', 'Léa'], 'fr')).toEqual(sortedNames(['Léa', 'léa'], 'fr'))
  })

  it('says the guests without a first name last, after the sorted names', () => {
    expect(thankedItems(['Zoé', 'Alice'], 3, 'fr')).toEqual([
      'Alice',
      'Zoé',
      'un invité sans prénom',
    ])
    expect(thankedItems(['Alice'], 4, 'de')).toEqual(['Alice', '3 Gäste ohne Vornamen'])
    expect(thankedItems(['Alice'], 1, 'fr')).toEqual(['Alice'])
  })

  it('says nobody when no name is shown', () => {
    expect(thankedItems([], 12, 'fr')).toEqual([])
    expect(layoutThanks([], 'fr', plain, widthAt).lines).toEqual([])
  })

  it('joins a short list into a sentence at the largest size, in one column', () => {
    const laid = layoutThanks(['Alice', 'Bob', 'Zoé'], 'fr', plain, widthAt)

    expect(laid.size).toBe(plain.max)
    expect(laid.columns).toBe(1)
    expect(laid.lines.map((line) => line.text).join(' ')).toBe('Alice, Bob et Zoé')
  })

  it('never breaks a name, even one with spaces, a comma or an "et" of its own', () => {
    const names = ['Jean-Baptiste de La Rochefoucauld', 'Paul et Virginie', 'Marie, la sœur', 'Zoé']

    const laid = layoutThanks([...names, ...many(20)], 'fr', plain, widthAt)

    expect(wholeOn(laid.lines, names)).toBe(true)
  })

  it('sets a long list smaller, then in two columns, and keeps every name', () => {
    const sizes = [3, 30, 200].map((count) => {
      const items = many(count)
      const laid = layoutThanks(items, 'fr', plain, widthAt)
      expect(wholeOn(laid.lines, items)).toBe(true)
      return { size: laid.size, columns: laid.columns }
    })

    expect(sizes[0]).toEqual({ size: plain.max, columns: 1 })
    expect(sizes[1]!.size).toBeLessThan(plain.max)
    expect(sizes[1]!.columns).toBe(1)
    expect(sizes[2]!.columns).toBe(2)
  })

  it('stays inside its box, whatever the number of guests', () => {
    for (const style of BOOK_STYLES) {
      const spec = thanksSpecOf(BOOK_STYLE_DEFS[style])
      for (const count of [1, 40, 300]) {
        const items = many(count)
        const laid = layoutThanks(items, 'fr', spec, widthAt)
        expect(wholeOn(laid.lines, items), `${style} ${count}`).toBe(true)
        for (const line of laid.lines) {
          expect(line.x + line.w).toBeLessThanOrEqual(spec.box.x + spec.box.w + 0.01)
          // The step between two lines is 1.25 times the size: the last one ends inside the box.
          const end = line.y + (laid.size * 1.25 * 25.4) / 72
          expect(end, `${style} ${count}`).toBeLessThanOrEqual(spec.box.y + spec.box.h + 0.01)
          expect(widthAt(line.text, laid.size)).toBeLessThanOrEqual((line.w * 72) / 25.4 + 0.01)
        }
      }
    }
  })

  it('shrinks for a name too wide for its line, rather than breaking it', () => {
    const items = ['x'.repeat(60)]

    const laid = layoutThanks(items, 'fr', plain, widthAt)

    expect(laid.lines.map((line) => line.text)).toEqual(items)
    expect(laid.size).toBeLessThan(plain.max)
  })

  it('sets no line at all rather than a cut one, for a name no size can hold', () => {
    expect(layoutThanks(['x'.repeat(5000)], 'fr', plain, widthAt).lines).toEqual([])
  })

  it("keeps La Gazette's one name per line, without the sentence", () => {
    const laid = layoutThanks(['Alice', 'Bob', 'Zoé'], 'fr', gazette, widthAt)

    expect(laid.lines.map((line) => line.text)).toEqual(['Alice', 'Bob', 'Zoé'])
  })

  it("keeps La Gazette's columns when the names are too long for three across", () => {
    const items = Array.from({ length: 14 }, (_, i) => `Marie-Charlotte-Antoinette de la Tour ${i}`)

    const laid = layoutThanks(items, 'fr', gazette, widthAt)

    expect(laid.lines.map((line) => line.text)).toEqual(items)
    expect(laid.columns).toBe(2)
  })
})
