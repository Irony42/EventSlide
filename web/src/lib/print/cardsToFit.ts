import { graphemesOf } from '../invite/cardTexts'
import { cardNameOf } from '../rsvp/households'

/** What two cards of one print may differ by: whose it is, and the text it wears instead of the shared one. */
export interface FittedCard {
  readonly id: string
  readonly name: string
  readonly invitation?: unknown
}

/** A glyph's width against an ordinary lowercase letter's, in a common sans: enough to rank names. */
const glyphWidth = (glyph: string): number => {
  if (
    /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Emoji_Presentation}]/u.test(
      glyph,
    )
  )
    return 1.9
  if (/[MWmw&@]/.test(glyph)) return 1.55
  if (/[iljtfrI\s.,;:'’!|()-]/.test(glyph)) return 0.6
  return /\p{Lu}/u.test(glyph) ? 1.25 : 1
}

const widthOf = (text: string): number =>
  graphemesOf(text).reduce((sum, glyph) => sum + glyphWidth(glyph), 0)

/** A name breaks at its spaces and never at a hyphen: its widest word is what a narrow box must hold. */
const widestWordOf = (name: string): number => Math.max(...name.split(/\s+/).map(widthOf))

const widestBy = <T>(items: readonly T[], width: (item: T) => number): T | undefined =>
  items.reduce<T | undefined>(
    (best, item) => (best === undefined || width(item) > width(best) ? item : best),
    undefined,
  )

/**
 * The cards of a print that must be laid out to know whether **all** of them fit, beyond the `shown`
 * first ones, which already are. The cards of a print share everything but the household's name and its
 * own moments, so a list of 500 is judged on a handful: for each different text the card with the widest
 * name, and the card with the widest single word. A form has four moments at most, hence sixteen texts.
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
    const widest = widestBy(same, (card) => widthOf(cardNameOf(card.name)))
    if (widest !== undefined) needed.add(widest.id)
  }
  const word = widestBy(cards, (card) => widestWordOf(cardNameOf(card.name)))
  if (word !== undefined) needed.add(word.id)
  return cards.slice(shown).filter((card) => needed.has(card.id))
}
