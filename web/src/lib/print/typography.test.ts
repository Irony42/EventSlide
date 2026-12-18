import { describe, expect, it } from 'vitest'
import { isValidElement, type ReactElement, type ReactNode } from 'react'
import { compoundPieces, frenchSpaces, keepCompounds, setText } from './typography'

const NBSP = '\u00a0'

/** The text a node carries, as a reader would read it: no character may have been added. */
const textOf = (node: ReactNode): string => {
  if (typeof node === 'string') return node
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (isValidElement(node))
    return textOf((node as ReactElement<{ children?: ReactNode }>).props.children)
  return ''
}

describe('compound names', () => {
  it('keeps a name joined by a hyphen in one piece that cannot be broken', () => {
    expect(compoundPieces('12 rue de la Mairie, Saint-Aubin')).toEqual([
      { text: '12 rue de la Mairie, ', nb: false },
      { text: 'Saint-Aubin', nb: true },
    ])
    expect(compoundPieces('Famille Okafor-Lefèvre')).toEqual([
      { text: 'Famille ', nb: false },
      { text: 'Okafor-Lefèvre', nb: true },
    ])
  })

  it('keeps a name of several hyphens whole, accents included', () => {
    expect(compoundPieces('Jean-Michel-Édouard')).toEqual([
      { text: 'Jean-Michel-Édouard', nb: true },
    ])
  })

  it('leaves a dash that is not between two letters alone', () => {
    expect(compoundPieces('10 - 12 h, a- b, -x')).toEqual([
      { text: '10 - 12 h, a- b, -x', nb: false },
    ])
  })

  it('answers the text itself when there is no compound name, and nothing for no text', () => {
    expect(keepCompounds('Les 18 ans de Maël', 'nb')).toBe('Les 18 ans de Maël')
    expect(compoundPieces('')).toEqual([])
  })

  it('wraps each compound name in a span of the given class and adds no character', () => {
    const node = keepCompounds('Jean-Michel Dupuis', 'nb')
    expect(isValidElement(node)).toBe(true)
    expect(textOf(node)).toBe('Jean-Michel Dupuis')
    expect(textOf(node)).not.toMatch(/[\u2060\u2011\u00ad]/)
    const spans = (node as ReactElement<{ children: ReactNode[] }>).props.children.filter(
      isValidElement,
    ) as ReactElement<{ className: string; children: string }>[]
    expect(spans.map((span) => [span.props.className, span.props.children])).toEqual([
      ['nb', 'Jean-Michel'],
    ])
  })
})

describe('French spacing', () => {
  it('puts a no-break space before : ; ! ? and », and after «', () => {
    expect(frenchSpaces('Prêts ? Scannez : envoyez ! « Salut » ; vite', 'fr')).toBe(
      `Prêts${NBSP}? Scannez${NBSP}: envoyez${NBSP}! «${NBSP}Salut${NBSP}»${NBSP}; vite`,
    )
  })

  it('binds a number to its unit', () => {
    expect(frenchSpaces('19 h, 12 mm, 20 cm, 50 %, 18 ans', 'fr')).toBe(
      `19${NBSP}h, 12${NBSP}mm, 20${NBSP}cm, 50${NBSP}%, 18${NBSP}ans`,
    )
    expect(frenchSpaces('3 hommes', 'fr')).toBe('3 hommes')
  })

  it('leaves a space that is already non-breaking, and an empty text, alone', () => {
    expect(frenchSpaces(`Salut${NBSP}!`, 'fr')).toBe(`Salut${NBSP}!`)
    expect(frenchSpaces('', 'fr')).toBe('')
  })

  it('applies to French only: English and German come back unchanged', () => {
    const text = 'Hello ! Really ? « Yes » at 10 h : 50 %'
    expect(frenchSpaces(text, 'en')).toBe(text)
    expect(frenchSpaces(text, 'de')).toBe(text)
    expect(frenchSpaces(text, 'nl')).toBe(text)
    expect(frenchSpaces(text, 'fr-CA')).not.toBe(text)
  })

  it('composes with the compound names', () => {
    expect(textOf(setText('Saint-Aubin à 19 h !', 'fr', 'nb'))).toBe(
      `Saint-Aubin à 19${NBSP}h${NBSP}!`,
    )
    expect(textOf(setText('Saint-Aubin à 19 h !', 'en', 'nb'))).toBe('Saint-Aubin à 19 h !')
  })
})
