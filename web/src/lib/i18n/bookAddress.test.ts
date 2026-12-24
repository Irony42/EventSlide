import { describe, expect, it as test } from 'vitest'
import { it } from './it'
import { nl } from './nl'

/** Every sentence under a node, a phrase that takes parameters being read from its source. */
const sentences = (node: unknown): string[] => {
  if (typeof node === 'string') return [node]
  if (typeof node === 'function') return [String(node)]
  return Object.values(node as object).flatMap(sentences)
}

/*
 * One screen, one form of address: the console says « lei » in Italian and « je » in Dutch, and the book's editor and
 * its page do too. (A button's label stays the bare verb Italian interfaces use: « Riprova », « Ritaglia ».)
 */
describe('the form of address of the photo book', () => {
  const informal =
    /\b(puoi|stai|hai|tuo|tua|tuoi|tue|vostr[aeio]|toccate|scegli una|scegli quali|tocca la|scrivi sopra|rileggi il|non confermi|correggil[oi]|accorcial[aei]|convalidalo)\b/i
  const formal = /\b(u|uw)\b/i

  test('keeps « lei » in Italian', () => {
    const all = sentences([it.bookPage, it.bookEditor])
    expect(all.filter((sentence) => informal.test(sentence))).toEqual([])
  })

  test('keeps « je » in Dutch', () => {
    const all = sentences([nl.bookPage, nl.bookEditor])
    expect(all.filter((sentence) => formal.test(sentence))).toEqual([])
  })
})
