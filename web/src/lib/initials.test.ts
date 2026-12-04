import { describe, expect, it } from 'vitest'
import { initialsOf } from './initials'

describe('initialsOf', () => {
  it('keeps the first letter of a one-word name', () => {
    expect(initialsOf('Mariage')).toBe('M')
  })

  it('keeps the first letters of the first two words and ignores the rest', () => {
    expect(initialsOf('Léa fête ses 40 ans')).toBe('LF')
  })

  it('upper-cases an accented letter instead of dropping its accent', () => {
    expect(initialsOf('élodie épaule')).toBe('ÉÉ')
  })

  it('takes a whole emoji, not half of it', () => {
    expect(initialsOf('🎉 Fête')).toBe('🎉F')
  })

  it('reads through the spaces around and between the words', () => {
    expect(initialsOf('   noces   de  jade ')).toBe('NJ')
  })

  it('is empty for an empty or blank name', () => {
    expect(initialsOf('')).toBe('')
    expect(initialsOf('   ')).toBe('')
  })

  it('skips a word with no letter, digit or emoji', () => {
    expect(initialsOf('Camille & Sacha')).toBe('CS')
    expect(initialsOf('Soirée + after')).toBe('SA')
  })

  it('takes the first letter or digit inside a word, past punctuation', () => {
    expect(initialsOf('(Léa) « fête »')).toBe('LF')
    expect(initialsOf("l'équipe Lyon")).toBe('ÉL')
  })

  it('falls back to the first character for a name of only symbols, never an empty ring', () => {
    expect(initialsOf('&&')).toBe('&')
    expect(initialsOf('+ & -')).toBe('+')
  })

  it('keeps a whole flag, not half of it', () => {
    expect(initialsOf('🇫🇷 France')).toBe('🇫🇷F')
    expect(initialsOf('🇫🇷')).toBe('🇫🇷')
  })

  it('still stops at two initials once the symbol-only words are skipped', () => {
    expect(initialsOf('& & Léa fête ses')).toBe('LF')
  })

  it('skips the small words a title carries: « Soirée de l’équipe » is SÉ, not SD', () => {
    expect(initialsOf('Soirée de l’équipe')).toBe('SÉ')
    expect(initialsOf('Les amis du lac')).toBe('AL')
    expect(initialsOf('Night of the Comets')).toBe('NC')
  })

  it('skips a word that is only a number: « Les 40 ans de Léa » is AL, not L4', () => {
    expect(initialsOf('Les 40 ans de Léa')).toBe('AL')
    expect(initialsOf('Léa 40 ans')).toBe('LA')
  })

  it('skips a word that opens on a digit: « 40e », « 1er »', () => {
    expect(initialsOf('Mon 40e anniversaire')).toBe('A')
    expect(initialsOf('Léa 40e')).toBe('L')
  })

  it('reads past the elided article of a word: « l’équipe » starts with É', () => {
    expect(initialsOf('d’Artagnan l’ami')).toBe('AA')
  })

  it('falls back to the numbers and small words when the name has nothing else', () => {
    expect(initialsOf('2024')).toBe('2')
    expect(initialsOf('Les 40')).toBe('L4')
    expect(initialsOf('de la')).toBe('DL')
  })
})
