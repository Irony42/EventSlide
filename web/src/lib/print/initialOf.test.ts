import { describe, expect, it } from 'vitest'
import { initialOf, tableMarkOf, tableNumberOf } from './initialOf'

describe('initialOf', () => {
  it('skips the little words and takes the first capitalised word', () => {
    expect(initialOf('Les 40 ans de Claire')).toBe('C')
    expect(initialOf('Fête de la musique')).toBe('M')
    expect(initialOf('chez Marcel')).toBe('M')
  })

  it('falls back to the first word, then to E', () => {
    expect(initialOf('anniversaire')).toBe('A')
    expect(initialOf('')).toBe('E')
    expect(initialOf('   ')).toBe('E')
    expect(initialOf('de la')).toBe('E')
  })

  it('keeps an accented capital whole, in upper case', () => {
    expect(initialOf('école des Roses')).toBe('R')
    expect(initialOf('Éloïse')).toBe('É')
    expect(initialOf('élodie')).toBe('É')
  })
})

describe('the initial of an evening', () => {
  it.each([
    ['Mariage de Camille & Sacha', 'C'],
    ['Noces de Marie & Paul', 'M'],
    ['Hochzeit von Anna und Tom', 'A'],
    ['Boda de Ana y Juan', 'A'],
    ['Casamento de Ana e João', 'A'],
    ["Mariage d'Anne", 'A'],
  ])('is that of the person « %s » names, not of the word for the day', (title, initial) => {
    expect(tableMarkOf('', title)).toBe(initial)
  })
})

describe('tableNumberOf', () => {
  it('reads a number from 1 to 99 and nothing else', () => {
    expect(tableNumberOf('4')).toBe(4)
    expect(tableNumberOf(' 12 ')).toBe(12)
    expect(tableNumberOf('0')).toBeNull()
    expect(tableNumberOf('100')).toBeNull()
    expect(tableNumberOf('4b')).toBeNull()
    expect(tableNumberOf('')).toBeNull()
  })
})

describe('tableMarkOf', () => {
  it('is the number when the table is one', () => {
    expect(tableMarkOf('7', 'Les 40 ans de Claire')).toBe('7')
  })

  it('is the initial of the table, then the initial of the event', () => {
    expect(tableMarkOf('Famille Martin', 'Les 40 ans de Claire')).toBe('F')
    expect(tableMarkOf('', 'Les 40 ans de Claire')).toBe('C')
    expect(tableMarkOf('150', 'Les 40 ans de Claire')).toBe('E')
  })
})
