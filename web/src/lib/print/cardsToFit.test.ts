import { describe, expect, it } from 'vitest'
import { cardsToFit } from './cardsToFit'

const card = (id: string, name = 'Foyer', invitation?: unknown) => ({
  id,
  name,
  ...(invitation === undefined ? {} : { invitation }),
})
const idsOf = (cards: readonly { readonly id: string }[]) => cards.map(({ id }) => id)
const SHORT = { moments: ['Bal'] }
const LONG = { moments: ['Cérémonie', 'Dîner', 'Bal'] }

describe('cardsToFit', () => {
  it('adds nothing when every card is already laid out', () => {
    expect(cardsToFit([card('a'), card('b', 'Famille Montmorency', LONG)], 4)).toEqual([])
  })

  it('adds nothing when the later cards say what the first ones say', () => {
    const cards = Array.from({ length: 500 }, (_, i) => card(`h-${i}`))
    expect(cardsToFit(cards, 4)).toEqual([])
  })

  it('adds one card for each text the first cards do not wear, whatever the length of the list', () => {
    const cards = [
      ...Array.from({ length: 4 }, (_, i) => card(`first-${i}`, 'Foyer', SHORT)),
      ...Array.from({ length: 200 }, (_, i) => card(`long-${i}`, 'Foyer', LONG)),
      ...Array.from({ length: 200 }, (_, i) => card(`shared-${i}`, 'Foyer')),
    ]
    expect(idsOf(cardsToFit(cards, 4))).toEqual(['long-0', 'shared-0'])
  })

  it('takes, for each text, the card with the widest name', () => {
    const cards = [
      card('a', 'Foyer', SHORT),
      card('b', 'Roux', LONG),
      card('c', 'Famille Castelnau', LONG),
      card('d', 'Les Durand', LONG),
    ]
    expect(idsOf(cardsToFit(cards, 1))).toEqual(['c'])
  })

  it('ranks the names by their width, not by their number of letters', () => {
    const cards = [
      card('a'),
      card('small', 'Lili et Juliette Tillier'),
      card('big', 'FAMILLE MWAMBA WAGNER'),
    ]
    expect(idsOf(cardsToFit(cards, 1))).toEqual(['big'])
    const scripts = [
      card('a'),
      card('latin', 'Jean et Marie'),
      card('han', '山田太郎と花子のご家族'),
    ]
    expect(idsOf(cardsToFit(scripts, 1))).toEqual(['han'])
  })

  it('adds the card with the widest word too: a name wraps at its spaces, never inside a word', () => {
    const cards = [
      card('a'),
      card('words', 'Les Durand et les Martin et les Petit'),
      card('word', 'Montmorency-Castelnau'),
    ]
    expect(idsOf(cardsToFit(cards, 1))).toEqual(['words', 'word'])
  })

  it('judges a name as the card prints it, cut at its limit', () => {
    const cards = [
      card('a'),
      card('cut', 'il '.repeat(40)),
      card('whole', 'Famille Castelnau-Durand et Roux'),
    ]
    expect(idsOf(cardsToFit(cards, 1))).toEqual(['whole'])
  })

  it('has nothing to add to an empty list', () => {
    expect(cardsToFit([], 4)).toEqual([])
  })
})
