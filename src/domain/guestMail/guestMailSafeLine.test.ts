import { describe, expect, it } from 'vitest'
import { guestMailSafeLine } from './guestMailSafeLine'

describe('guestMailSafeLine', () => {
  it('keeps a plain title as it is', () => {
    expect(guestMailSafeLine('Mariage de Léa et Sacha')).toBe('Mariage de Léa et Sacha')
  })

  it.each([null, undefined, '', '   ', '\n\t'])('has nothing to say of %j', (text) => {
    expect(guestMailSafeLine(text)).toBeNull()
  })

  it('folds a line break to a space: one line', () => {
    expect(guestMailSafeLine('Chez\nLéa')).toBe('Chez Léa')
  })

  it('cuts at 80 characters, by code point, and drops the space it leaves', () => {
    const long = `${'a'.repeat(79)} bcd`

    expect(guestMailSafeLine(long)).toBe('a'.repeat(79))
    expect([...(guestMailSafeLine('😀'.repeat(100)) ?? '')]).toHaveLength(80)
  })

  it('keeps exactly 80', () => {
    expect(guestMailSafeLine('b'.repeat(80))).toBe('b'.repeat(80))
  })

  it.each([
    'Venez sur https://exemple.fr/photos',
    'http://x.test',
    'www.exemple.fr',
    'Photos sur exemple.fr',
    'Photos sur exemple.fr/album',
    'Chez lea@exemple.fr',
    'a@b',
    'ftp://hote',
    'Bit.ly arrive',
    'Photos sur exemple。fr',
    'Photos sur exemple．fr',
    'Photos sur exemple｡fr',
    'Photos sur ｅｘｅｍｐｌｅ.ｆｒ',
    'Chez lea＠exemple.fr',
    'Chez lea＠hote',
    'ｈｔｔｐｓ：／／hote',
    'ｈｔｔｐｓ：／／x.test',
  ])('is null when %s holds a web address or a domain', (text) => {
    expect(guestMailSafeLine(text)).toBeNull()
  })

  it.each(['Fête 2.0', 'Chez M. Dupont', 'Salle des fêtes n°3.5', 'Le 1er mai : vers 19 h'])(
    'is not fooled by %s, which is no address',
    (text) => {
      expect(guestMailSafeLine(text)).toBe(text)
    },
  )

  it.each([
    'Paiement refusé, appelez le 01 23 45 67 89',
    'Salle +33.6.12.34.56.78',
    'Appelez ０１ ２３ ４５ ６７ ８９',
  ])('is null when %s holds a number to call', (text) => {
    expect(guestMailSafeLine(text)).toBeNull()
  })

  it.each(['Mariage 2025-2026', 'Le 12/06/2026', '12 rue de la Paix, 75002 Paris'])(
    'keeps %s, whose digits are not a number to call',
    (text) => {
      expect(guestMailSafeLine(text)).toBe(text)
    },
  )

  it('looks at the whole text before it cuts', () => {
    expect(guestMailSafeLine(`${'a'.repeat(100)} exemple.fr`)).toBeNull()
    expect(guestMailSafeLine(`${'a'.repeat(100)} 0123456789`)).toBeNull()
  })
})
