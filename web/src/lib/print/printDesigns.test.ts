import { describe, expect, it } from 'vitest'
import {
  DEFAULT_PRINT_DESIGN,
  PRINT_DESIGNS,
  datePartOf,
  inkLoadOf,
  invitationInkLoadOf,
  isGrilleDisc,
  isPrintDesign,
  OFFERED_PRINT_DESIGNS,
  UNDRAWN_DESIGNS,
  monogramOf,
  qrShareOf,
} from './printDesigns'

describe('the designs of the printed card', () => {
  it('knows twenty, and opens on the plain one', () => {
    expect(PRINT_DESIGNS).toHaveLength(20)
    expect(new Set(PRINT_DESIGNS).size).toBe(20)
    expect(DEFAULT_PRINT_DESIGN).toBe('essentiel')
  })

  it('keeps every code at 4 cm or more on the A6 card, the size the single card had', () => {
    // An A6 card is 105 mm wide; printKit.qrMmOf multiplies the same two numbers.
    const smallest = Math.min(...PRINT_DESIGNS.map((design) => 105 * qrShareOf(design)))
    expect(smallest).toBeGreaterThanOrEqual(40)
  })

  it('never draws a code wider than half the card, which would crowd out the words', () => {
    for (const design of PRINT_DESIGNS) expect(qrShareOf(design)).toBeLessThanOrEqual(0.5)
  })

  it('names the designs that lay down a full background as heavy on ink', () => {
    const heavy = PRINT_DESIGNS.filter((design) => inkLoadOf(design) === 'high')
    expect(heavy).toEqual(['magazine', 'souvenir', 'affiche', 'nuit', 'conserve'])
  })

  it('gives the five designs of spec 46 their spec: the code share and the ink', () => {
    expect(qrShareOf('quine')).toBe(0.44)
    expect(qrShareOf('carreau')).toBe(0.441)
    expect(qrShareOf('conserve')).toBe(0.42)
    expect(qrShareOf('fanzine')).toBe(0.452)
    expect(qrShareOf('grille')).toBe(0.4)
    expect(
      ['quine', 'carreau', 'conserve', 'fanzine', 'grille'].map((d) => inkLoadOf(d as never)),
    ).toEqual(['medium', 'medium', 'high', 'low', 'low'])
  })

  it('offers only the designs that are drawn', () => {
    expect(OFFERED_PRINT_DESIGNS).toContain('quine')
    expect(OFFERED_PRINT_DESIGNS).toContain('grille')
    for (const design of UNDRAWN_DESIGNS) expect(OFFERED_PRINT_DESIGNS).not.toContain(design)
    expect(OFFERED_PRINT_DESIGNS.length + UNDRAWN_DESIGNS.length).toBe(PRINT_DESIGNS.length)
  })

  it('reads back only a disc it knows', () => {
    expect(isGrilleDisc('fill')).toBe(true)
    expect(isGrilleDisc('outline')).toBe(true)
    expect(isGrilleDisc('ring')).toBe(false)
  })

  it('reads back only a design it knows', () => {
    expect(isPrintDesign('guirlande')).toBe(true)
    expect(isPrintDesign('arche')).toBe(false)
    expect(isPrintDesign(3)).toBe(false)
  })
})

describe('the stand-in for a missing photograph', () => {
  it('gives a couple their two initials', () => {
    expect(monogramOf('Camille & Sacha')).toBe('C & S')
    expect(monogramOf('Léa et Hugo')).toBe('L & H')
  })

  it('gives a birthday its number', () => {
    expect(monogramOf('Les 40 ans de Léa')).toBe('40')
    expect(monogramOf('Les 50 ans de l’AS Saint-Romain')).toBe('50')
  })

  it('gives anything else the initials of its first two words that are not little words', () => {
    expect(monogramOf('Bivouac du Vercors')).toBe('BV')
    expect(monogramOf('Atelier Lumen')).toBe('AL')
  })

  it('never answers an empty string', () => {
    expect(monogramOf('')).toBe('★')
    expect(monogramOf('!!!')).toBe('★')
  })
})

describe('the date part of a "date · place" line', () => {
  it('keeps what comes before the first separator', () => {
    expect(datePartOf('14 juin 2026 · Domaine des Tilleuls')).toBe('14 juin 2026')
    expect(datePartOf('Samedi soir')).toBe('Samedi soir')
  })
})

describe('the ink of the invitation designs that have a variant', () => {
  it('prints Bocal’s eco mode as a light card, and its full colour as a medium one', () => {
    expect(invitationInkLoadOf('bocal', { eco: true })).toBe('low')
    expect(invitationInkLoadOf('bocal', { eco: false })).toBe('medium')
    expect(invitationInkLoadOf('bocal')).toBe('medium')
  })

  it('prints Cuvée’s full collar as a heavy card, and its hairline as a medium one', () => {
    expect(invitationInkLoadOf('cuvee', { collar: 'full' })).toBe('high')
    expect(invitationInkLoadOf('cuvee', { collar: 'line' })).toBe('medium')
  })

  it('ignores a variant of another design', () => {
    expect(invitationInkLoadOf('seyes', { eco: true, collar: 'full' })).toBe(
      invitationInkLoadOf('seyes'),
    )
    expect(invitationInkLoadOf('cuvee', { eco: true })).toBe('medium')
  })
})
