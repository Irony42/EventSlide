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
    expect(initialsOf('   noces   de  jade ')).toBe('ND')
  })

  it('is empty for an empty or blank name', () => {
    expect(initialsOf('')).toBe('')
    expect(initialsOf('   ')).toBe('')
  })
})
