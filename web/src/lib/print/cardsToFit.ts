import { graphemesOf } from '../invite/cardTexts'
import { cardNameOf } from '../rsvp/households'

/** What two cards of one print may differ by: whose it is, and the text it wears instead of the shared one. */
export interface FittedCard {
  readonly id: string
  readonly name: string
  readonly invitation?: unknown
}

/** As wide as it is tall, and a line may break on either side of it. */
const SQUARE =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Emoji_Presentation}]/u

/** A glyph's width against an ordinary lowercase letter's, in a common sans: enough to rank names. */
const glyphWidth = (glyph: string): number => {
  if (SQUARE.test(glyph)) return 1.9
  if (/[MWmw&@]/.test(glyph)) return 1.55
  if (/[iljtfrI\s.,;:'’!|()-]/.test(glyph)) return 0.6
  return /\p{Lu}/u.test(glyph) ? 1.25 : 1
}

const widthOf = (text: string): number =>
  graphemesOf(text).reduce((sum, glyph) => sum + glyphWidth(glyph), 0)

/** A name breaks at its spaces and never at a hyphen: its widest word is what a narrow box must hold. */
const widestWordOf = (name: string): number => {
  let widest = 0
  let word = 0
  for (const glyph of graphemesOf(name)) {
    const breaks = /\s/.test(glyph) || SQUARE.test(glyph)
    word = breaks ? 0 : word + glyphWidth(glyph)
    widest = Math.max(widest, word)
  }
  return widest
}

/**
 * How many cards are laid out for each rank. The estimate knows no face: on 400 lists of 60 French names it put the
 * widest one first in 82 to 90 % of them, depending on the design's face, and among the first three in 95 % or more.
 */
const RANKED = 3

const widestBy = <T>(items: readonly T[], width: (item: T) => number): readonly T[] =>
  items
    .map((item) => ({ item, width: width(item) }))
    .sort((a, b) => b.width - a.width)
    .slice(0, RANKED)
    .map(({ item }) => item)

/**
 * The cards of a print that must be laid out to know whether **all** of them fit, beyond the `shown`
 * first ones, which already are. The cards of a print share everything but the household's name and its
 * own moments, so a list of 500 is judged on a handful: for each different text the cards with the widest
 * names, and the cards with the widest single words. A form has four moments at most, hence sixteen texts.
 *
 * Pure, and an estimate for the names only: the measure itself is the page's (`useFitText`).
 */
export const cardsToFit = <T extends FittedCard>(
  cards: readonly T[],
  shown: number,
): readonly T[] => {
  if (cards.length <= shown) return []
  const byText = new Map<string, T[]>()
  for (const card of cards) {
    const text = JSON.stringify(card.invitation ?? null)
    const same = byText.get(text)
    if (same === undefined) byText.set(text, [card])
    else same.push(card)
  }
  const needed = new Set<string>()
  for (const same of byText.values()) {
    for (const { id } of widestBy(same, (card) => widthOf(cardNameOf(card.name)))) needed.add(id)
  }
  for (const { id } of widestBy(cards, (card) => widestWordOf(cardNameOf(card.name))))
    needed.add(id)
  return cards.slice(shown).filter((card) => needed.has(card.id))
}
