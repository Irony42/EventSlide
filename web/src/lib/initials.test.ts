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

  // What hosts really type, in the seven languages: the initials are the couple's.
  it.each([
    ['Mariage de Camille & Sacha', 'CS'],
    ['Mariage de Camille et Sacha', 'CS'],
    ["Mariage d'Anne et Paul", 'AP'],
    ['Mariage d’Anne & Paul', 'AP'],
    ['Hochzeit von Anna und Tom', 'AT'],
    ['Hochzeit von Friederike-Charlotte und Maximilian Schwarzenberger', 'FM'],
    ['Boda de Ana y Juan', 'AJ'],
    ['Casamento de Ana e João', 'AJ'],
    ['Matrimonio di Anna e Luca', 'AL'],
    ['Bruiloft van Anna en Tom', 'AT'],
    ["Anna & Tom's wedding", 'AT'],
    ['The wedding of Anna and Tom', 'AT'],
    ['Camille + Sacha', 'CS'],
    ['Camille&Sacha', 'CS'],
    ['CAMILLE ET SACHA', 'CS'],
    ['mariage de camille et sacha', 'CS'],
  ])('takes the two people of « %s »', (title, initials) => {
    expect(initialsOf(title)).toBe(initials)
  })

  it('takes the first names of a couple given with their surnames', () => {
    expect(initialsOf('Léa Martin & Hugo Durand')).toBe('LH')
    expect(
      initialsOf('Noces de Marie-Charlotte de La Rochefoucauld & Jean-Christophe Vandenbroek 💍'),
    ).toBe('MJ')
  })

  it('takes the word beside the joiner when other words lead to it', () => {
    expect(initialsOf('Le grand jour de Camille & Sacha')).toBe('CS')
    expect(initialsOf('Soirée chez Camille et Sacha')).toBe('CS')
    expect(initialsOf('Les 40 ans de Léa et Hugo')).toBe('LH')
  })

  it('passes over the word for the occasion when someone is named', () => {
    expect(initialsOf('L’anniversaire de Léa')).toBe('L')
    expect(initialsOf('Hochzeit von Anna')).toBe('A')
    expect(initialsOf("Tom's birthday")).toBe('T')
    expect(initialsOf('Mariage 2027')).toBe('M')
  })

  it('does not make a couple of words that are not two names', () => {
    expect(initialsOf('Fiesta en Madrid')).toBe('FM')
    expect(initialsOf('Léa fête ses 40 ans et demi')).toBe('LF')
    expect(initialsOf('Camille chez Sacha, pain et vin')).toBe('CS')
  })
})

describe('the hard titles of a couple', () => {
  it.each([
    ['💍 Camille & Sacha', 'CS'],
    ['Camille & 💍 Sacha', 'CS'],
    ['Mariage 💍 Camille & Sacha', 'CS'],
    ['❤️ Camille & Sacha ❤️', 'CS'],
  ])('never takes an emoji for a person: « %s »', (title, initials) => {
    expect(initialsOf(title)).toBe(initials)
  })

  it.each([
    ['Anna van den Berg en Tom de Vries', 'AT'],
    ['João dos Santos & Ana', 'JA'],
    ['Ana da Silva e João', 'AJ'],
    ['Marie de La Roche & Paul', 'MP'],
    ['Camille de La Tour & Sacha', 'CS'],
    ['Anna von Stein und Tom', 'AT'],
  ])('takes the first name before a surname with a particle: « %s »', (title, initials) => {
    expect(initialsOf(title)).toBe(initials)
  })

  it('does not take « de » for the particle of a surname', () => {
    expect(initialsOf('Amitié de Camille & Sacha')).toBe('CS')
  })

  it.each([
    ['Week-end en Normandie', 'WN'],
    ['Retraite en Bretagne', 'RB'],
    ['Séjour en Italie', 'SI'],
    ['Rock en Seine', 'RS'],
    ['Noche en Blanco', 'NB'],
    ['Voyage en Italie de Camille et Sacha', 'CS'],
  ])('does not read « en » as « and » in « %s »', (title, initials) => {
    expect(initialsOf(title)).toBe(initials)
  })

  it('reads any other joiner before « en »', () => {
    expect(initialsOf('Dîner en Provence de Camille & Sacha')).toBe('CS')
  })

  it.each([
    ['Our wedding', 'OW'],
    ['Notre mariage', 'NM'],
    ['Unsere Hochzeit', 'UH'],
    ['Nuestra boda', 'NB'],
    ['Happy Birthday', 'HB'],
    ['Joyeux anniversaire', 'JA'],
    ['Onze bruiloft', 'OB'],
  ])('keeps both letters of « %s », which names nobody', (title, initials) => {
    expect(initialsOf(title)).toBe(initials)
  })

  it.each([
    ['Joyeux anniversaire Léa', 'L'],
    ["Tom's birthday party", 'T'],
    ['Huwelijk Anna & Tom', 'AT'],
    ['Hochzeitsfeier Anna & Tom', 'AT'],
    ['Taufe Anna & Tom', 'AT'],
    ['Mariage Religieux de Camille & Sacha', 'CS'],
    ['Boda Civil Ana y Juan', 'AJ'],
  ])('finds who is named in « %s »', (title, initials) => {
    expect(initialsOf(title)).toBe(initials)
  })

  it('looks for the two names between the neighbouring joiners only', () => {
    expect(initialsOf('Recherche et développement & Camille et Sacha')).toBe('CS')
    expect(initialsOf('Mariage Paul et ses amis + Léa Martin et Hugo')).toBe('LH')
  })
})

describe('a lone « Y » or « E »', () => {
  it('is an initial in a title written with capitals and lower case, not « and »', () => {
    // An « and » there would pair the first name with the surname: « M » and « D ».
    expect(initialsOf('Marie Lou E Durand')).toBe('ML')
  })

  it('is « and » in a title written in capitals', () => {
    expect(initialsOf('ANA Y JUAN')).toBe('AJ')
  })
})
