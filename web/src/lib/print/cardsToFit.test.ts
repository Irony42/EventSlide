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

  it('adds three cards for each text the first ones do not wear, whatever the length of the list', () => {
    const cards = [
      ...Array.from({ length: 4 }, (_, i) => card(`first-${i}`, 'Foyer', SHORT)),
      ...Array.from({ length: 200 }, (_, i) => card(`long-${i}`, 'Foyer', LONG)),
      ...Array.from({ length: 200 }, (_, i) => card(`shared-${i}`, 'Foyer')),
    ]
    expect(idsOf(cardsToFit(cards, 4))).toEqual([
      ...['long-0', 'long-1', 'long-2'],
      ...['shared-0', 'shared-1', 'shared-2'],
    ])
  })

  it('takes, for each text, the cards with the three widest names: the estimate knows no face', () => {
    const cards = [
      card('a', 'Foyer', SHORT),
      card('b', 'Roux', LONG),
      card('c', 'Famille Castelnau', LONG),
      card('d', 'Les Durand', LONG),
      card('e', 'Petit', LONG),
      card('f', 'Famille Lemoine', LONG),
    ]
    expect(idsOf(cardsToFit(cards, 1))).toEqual(['c', 'd', 'f'])
  })

  it('ranks the names by their width, not by their number of letters', () => {
    const cards = [
      card('a'),
      card('small', 'Lili et Juliette Tillier'),
      card('big-1', 'FAMILLE MWAMBA WAGNER'),
      card('big-2', 'FAMILLE WAGNER MWAMBA'),
      card('big-3', 'FAMILLE MWAMBA MAWEMA'),
    ]
    expect(idsOf(cardsToFit(cards, 1))).toEqual(['big-1', 'big-2', 'big-3'])
    const scripts = [
      card('a'),
      card('latin', 'Lili et Tilli'),
      card('han-1', '山田太郎と花子のご家族'),
      card('han-2', '田中太郎と花子のご家族'),
      card('han-3', '鈴木太郎と花子のご家族'),
    ]
    expect(idsOf(cardsToFit(scripts, 1))).toEqual(
      expect.arrayContaining(['han-1', 'han-2', 'han-3']),
    )
  })

  it('adds the card with the widest word too: a name wraps at its spaces, never inside a word', () => {
    const cards = [
      card('a'),
      card('words-1', 'Les Durand et les Martin et les Petit'),
      card('words-2', 'Les Petit et les Martin et les Durand'),
      card('words-3', 'Les Martin et les Petit et les Durand'),
      card('word', 'Montmorency-Castelnau'),
    ]
    expect(idsOf(cardsToFit(cards, 1))).toContain('word')
  })

  it('does not take a Japanese name for one long word: it wraps between any two characters', () => {
    const cards = [
      card('a'),
      card('han-1', '山田太郎と花子のご家族とご友人'),
      card('han-2', '田中太郎と花子のご家族とご友人'),
      card('han-3', '鈴木太郎と花子のご家族とご友人'),
      card('word', 'Montmorency-Castelnau'),
    ]
    expect(idsOf(cardsToFit(cards, 1))).toContain('word')
  })

  it('judges a name as the card prints it, cut at its limit', () => {
    const cards = [
      card('a'),
      card('cut', 'il '.repeat(40)),
      card('whole-1', 'Famille Castelnau-Durand et Roux'),
      card('whole-2', 'Famille Castelnau-Martin et Roux'),
      card('whole-3', 'Famille Castelnau-Lemoine et Roux'),
    ]
    expect(idsOf(cardsToFit(cards, 1))).toEqual(['whole-1', 'whole-2', 'whole-3'])
  })

  it('has nothing to add to an empty list', () => {
    expect(cardsToFit([], 4)).toEqual([])
  })
})
