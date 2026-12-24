import { describe, expect, it } from 'vitest'
import { folioEntriesOf, folioSideOf } from '../../../domain/book/bookFolio'
import { BOOK_STYLES } from '../../../domain/book/bookOptionsV2'
import { BOOK_STYLE_DEFS } from '../../../domain/book/bookStyles'
import { makeMessage } from '../../../domain/book/testing/bookFixtures'
import { album, drawAll, renderInputOf } from './testing/renderFixtures'

/** Spec 53, P7: the plain guest book drawn strict, with the real faces and the longest words. */

const GERMAN =
  'Liebe Frau Schwiegermutter, herzlichen Glückwunsch zur Hochzeitsgesellschaft und zur wunderschönen Festtagsstimmung. '
const sentence = (n: number): string => GERMAN.repeat(8).slice(0, n).trim()

const TEXTS = [sentence(500), sentence(225), 'Oui', sentence(225), sentence(225), sentence(225), 'Santé !']

const PLAIN = BOOK_STYLES.filter((style) => !BOOK_STYLE_DEFS[style].columns)

describe.each(PLAIN)('%s, the plain guest book', (style) => {
  it('draws every message whole at a size no smaller than the style allows', async () => {
    const messages = TEXTS.map((text, i) => makeMessage({ n: i + 1, length: text.length }))
    const input = await renderInputOf({
      photos: album(12),
      messages,
      options: { style, includeGuestbook: true },
      messageTexts: Object.fromEntries(messages.map((m, i) => [m.id, TEXTS[i]!])),
    })

    const pages = await drawAll(input, {
      strict: true,
      only: (page) => page.template === 'messages' || page.template === 'quote',
    })

    const drawn = pages.flatMap((page) => page.trace).filter((t) => TEXTS.includes(t.text))
    expect(drawn.map((t) => t.text).sort()).toEqual([...TEXTS].sort())
    expect(drawn.every((t) => t.size >= BOOK_STYLE_DEFS[style].minBodySize)).toBe(true)
    // A message is read at 12 pt or more: the 9 pt of before is gone.
    expect(Math.min(...drawn.map((t) => t.size))).toBeGreaterThanOrEqual(12)
  })
})

describe('facing pages of the plain guest book', () => {
  it('start their messages at the same height (spec 53)', async () => {
    const words = [225, 225, 225, 225, 225, 225, 3, 3, 3, 3, 3, 3].map(sentence)
    const messages = words.map((text, i) => makeMessage({ n: i + 1, length: text.length }))
    const input = await renderInputOf({
      photos: album(12),
      messages,
      options: { style: 'classique', includeGuestbook: true },
      messageTexts: Object.fromEntries(messages.map((m, i) => [m.id, words[i]!])),
    })
    const pages = await drawAll(input, { strict: true })
    const tops = pages
      .filter((page) => page.name.endsWith(':messages'))
      .map((page) => ({
        number: Number(page.name.split(':')[0]),
        top: Math.min(
          ...page.trace.filter((t) => words.includes(t.text)).map((t) => t.y),
        ),
      }))
    const folios = folioEntriesOf(input.plan, input.language, input.host, input.programme)
    const spreads = tops.filter(
      (page, at) =>
        folioSideOf(folios[page.number]!.number) === 'left' &&
        tops[at + 1]?.number === page.number + 1,
    )

    expect(spreads.length).toBeGreaterThan(0)
    for (const left of spreads) {
      expect(tops.find((page) => page.number === left.number + 1)!.top).toBeCloseTo(left.top, 3)
    }
  })
})
