import { describe, expect, it } from 'vitest'
import { isScriptCovered } from './scriptCover'

describe('the Latin-only hand lettering', () => {
  it.each([
    'Claire Dupont',
    'Élodie Bernard',
    'Zoë Ångström',
    'Œdipe',
    'Jean-Michel',
    'N° 4',
    '1, 2…',
  ])('covers %s', (text) => expect(isScriptCovered(text)).toBe(true))

  it.each(['Łukasz', 'Şebnem', 'İpek', 'Μαρία', 'Анна', 'Nguyễn', 'Marie Łukasz'])(
    'does not cover %s, so the whole text falls back',
    (text) => expect(isScriptCovered(text)).toBe(false),
  )

  it('reads a decomposed letter as the letter it makes', () => {
    expect(isScriptCovered('Cle\u0301ment')).toBe(true)
    expect(isScriptCovered('S\u0327ebnem')).toBe(false)
  })

  it('covers an empty text', () => expect(isScriptCovered('')).toBe(true))
})
