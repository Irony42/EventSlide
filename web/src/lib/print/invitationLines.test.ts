import { describe, expect, it } from 'vitest'
import { bareLink, capital, oneLine, placeOf, splitOccasion, startOf } from './invitationLines'
import type { PrintCardInvitation } from './cardInvitation'

const OCCASIONS =
  'Crémaillère, Anniversaire, Fête, Soirée, Réunion, Pot, Repas, Brunch, Barbecue, Cuvée'

describe('splitOccasion', () => {
  it('splits a title at its occasion, as the label of the jar says it', () => {
    expect(splitOccasion('Crémaillère chez Inès et Malo', OCCASIONS, 'Fête maison')).toEqual([
      'Crémaillère',
      'chez Inès et Malo',
    ])
    expect(splitOccasion('anniversaire de Léa', OCCASIONS, 'Fête maison')).toEqual([
      'Anniversaire',
      'de Léa',
    ])
  })

  it('knows an occasion that ends in an accented letter (a word boundary of the ASCII kind would not)', () => {
    expect(splitOccasion('Fête de l’asso Les Joyeux Pédaleurs', OCCASIONS, 'Fête maison')).toEqual([
      'Fête',
      'de l’asso Les Joyeux Pédaleurs',
    ])
  })

  it('wraps a title with no known occasion, or that is only one, in the default occasion', () => {
    expect(splitOccasion('Les 18 ans de Maël', OCCASIONS, 'Fête maison')).toEqual([
      'Fête maison',
      'Les 18 ans de Maël',
    ])
    expect(splitOccasion('Soirée', OCCASIONS, 'Fête maison')).toEqual(['Fête maison', 'Soirée'])
  })

  it('does not take the start of a longer word for an occasion', () => {
    expect(splitOccasion('Potager partagé', OCCASIONS, 'Fête maison')).toEqual([
      'Fête maison',
      'Potager partagé',
    ])
  })

  it('takes a list with a regular-expression character in it as plain text', () => {
    expect(splitOccasion('Pot (au feu) chez nous', 'Pot (au feu), Pot', 'X')).toEqual([
      'Pot (au feu)',
      'chez nous',
    ])
  })

  it('gives the default occasion when the language has no list', () => {
    expect(splitOccasion('Party at Sam’s', '', 'House party')).toEqual([
      'House party',
      'Party at Sam’s',
    ])
  })
})

describe('the lines of an invitation', () => {
  const invitation = {
    venue: 'La Guinguette',
    address: '12 quai de la Loire\n44000 Nantes',
    link: 'Infos et mur photo : evtsl.fr/lea40',
  } as PrintCardInvitation

  it('takes the start of the hours, the first letter in capital, an address on one line', () => {
    expect(startOf('19 h – 23 h')).toBe('19 h')
    expect(startOf('')).toBe('')
    expect(capital('samedi 13 mars')).toBe('Samedi 13 mars')
    expect(oneLine('12 quai\n  44000 Nantes')).toBe('12 quai, 44000 Nantes')
  })

  it('joins the place and the address, whichever is missing', () => {
    expect(placeOf(invitation)).toBe('La Guinguette, 12 quai de la Loire, 44000 Nantes')
    expect(placeOf({ ...invitation, venue: null })).toBe('12 quai de la Loire, 44000 Nantes')
    expect(placeOf({ ...invitation, address: null })).toBe('La Guinguette')
    expect(placeOf({ ...invitation, venue: null, address: null })).toBe('')
  })

  it('reads the bare link out of its sentence', () => {
    expect(bareLink(invitation)).toBe('evtsl.fr/lea40')
  })
})
