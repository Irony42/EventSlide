import { describe, expect, it } from 'vitest'
import { digitBaseline, digitOf, digitSize, digitX } from './placeDigits'

describe('the figure of the Grille card', () => {
  it('says the first number of the title', () => {
    expect(digitOf('Soirée des 10 ans de l’atelier')).toBe('10')
    expect(digitOf('Les 40 ans de Léa')).toBe('40')
  })

  it('says one letter when the title has no number, skipping the little words', () => {
    expect(digitOf('Camille et Sacha')).toBe('C')
    expect(digitOf('Chez les Joyeux Pédaleurs')).toBe('J')
    expect(digitOf('élodie')).toBe('É')
  })

  it.each([
    ['Mariage de Camille & Sacha', 'C'],
    ['Hochzeit von Anna und Tom', 'A'],
    ['Boda de Ana y Juan', 'A'],
    ["Mariage d'Anne", 'A'],
    ['Mariage', 'M'],
  ])('takes the person « %s » names, not the word for the day', (title, figure) => {
    expect(digitOf(title)).toBe(figure)
  })

  it('keeps a very long number to four signs and answers a star for no letter at all', () => {
    expect(digitOf('Le 123456789 club')).toBe('1234')
    expect(digitOf('!!!')).toBe('★')
    expect(digitOf('')).toBe('★')
  })

  it('sizes the figure by its signs so that it stays 63 units tall at most', () => {
    expect(digitSize(1)).toBe(88)
    expect(digitSize(2)).toBe(78)
    expect(digitSize(3)).toBeCloseTo(172 / 3)
    expect(digitSize(4)).toBe(46)
    expect(digitSize(4) * 0.727).toBeLessThan(63)
    expect(digitSize(1) * 0.727).toBeLessThan(64.1)
    expect(digitBaseline(88)).toBeCloseTo(91.976)
  })

  it('pushes a number past the right edge but leaves 75 % of its last sign in view', () => {
    // Two signs of 20 units: the box is 40 wide, the last sign is cut by a quarter of itself.
    const x = digitX(40, 2, true)
    const visibleOfLast = 90.4 - (x + 20)
    expect(visibleOfLast).toBeCloseTo(20 * 0.75)
  })

  it('sits a letter inside the edge, and never left of 8', () => {
    expect(digitX(40, 1, false)).toBeCloseTo(90.4 - 40 - 1.5)
    expect(digitX(200, 2, true)).toBe(8)
  })
})
