import { describe, expect, it } from 'vitest'
import { BOOK_GUESTBOOKS, BOOK_STYLES } from '../../../../domain/book/bookOptionsV2'
import { guestbookLayoutOf, smallCapacity } from '../../../../domain/book/bookGuestbook'
import { BOOK_STYLE_DEFS } from '../../../../domain/book/bookStyles'
import { makeMessage } from '../../../../domain/book/testing/bookFixtures'
import { album, drawAll, facesShipped, renderInputOf } from '../testing/renderFixtures'

/**
 * Spec 49, PR 4: the guest book drawn as objects. Every style x every object, strict (a text that does not fit throws), with a
 * 500-character message, a long one in the wider fallback face and a composed author name: nothing is cut, nothing is dropped.
 */
const OBJECTS = BOOK_GUESTBOOKS.filter((o) => o !== 'auto')
const LENGTHS = [500, 100, 500, 60, 300, 20, 280]
const phrase = 'Une phrase assez longue pour remplir la place. '.repeat(20)

const book = async (style: (typeof BOOK_STYLES)[number], guestbook: (typeof OBJECTS)[number], long: boolean) => {
  const messages = LENGTHS.map((length, i) => makeMessage({ n: i + 1, length }))
  const wide = facesShipped(BOOK_STYLE_DEFS[style])
  const texts = Object.fromEntries(
    messages.map((m, i) => {
      const body = (long && i === 0 ? 'Ĳsselmeer, ' + phrase : phrase).slice(0, LENGTHS[i]! - 1).trim()
      return [m.id, wide || !long ? body : body.slice(0, 100)]
    }),
  )
  const input = await renderInputOf({
    photos: album(12),
    messages,
    options: { style, includeGuestbook: true, guestbook },
    author: 'Jean-Michel Okafor-Lefèvre',
    photographerName: () => 'Jean-Michel Okafor-Lefèvre',
    messageTexts: texts,
  })
  return { input, texts }
}

describe.each(BOOK_STYLES)('guest book objects, %s', (style) => {
  it.each(OBJECTS)('draws %s whole, strict, with every message on a page', async (guestbook) => {
    const { input, texts } = await book(style, guestbook, true)
    const pages = await drawAll(input, { strict: true })
    const messagePages = pages.filter((p) => p.name.includes(':messages'))
    expect(messagePages.length).toBeGreaterThan(0)
    const drawn = messagePages.flatMap((p) => p.trace)
    expect(drawn.every((t) => !t.overflowed && t.h <= t.boxH + 0.5)).toBe(true)
    // Nothing dropped: the words of every message of the plan are printed (a quote page takes one).
    const printed = pages.flatMap((p) => p.trace).map((t) => t.text).join('\n').replaceAll(/\s+/g, ' ')
    const onPages = new Set(input.plan.pages.flatMap((p) => p.messageIds ?? []))
    for (const id of onPages) {
      const words = (texts[id] as string).split(/\s+/).slice(0, 4).join(' ')
      expect(printed).toContain(words)
    }
    if (guestbook !== 'columns') {
      const sheets = messagePages.flatMap((p) => p.ornaments.filter((o) => o.kind === 'sheet'))
      expect(sheets.length).toBeGreaterThan(0)
      for (const t of drawn.filter((x) => x.text.length > 30)) {
        expect(sheets.some((o) => t.x >= o.x - 0.5 && t.x + t.w <= o.x + o.w + 0.5 && t.y >= o.y - 0.5 && t.y + t.h <= o.y + o.h + 0.5)).toBe(true)
      }
    }
  })
})

describe('guest book objects, the ink on the sheet', () => {
  const darkInk = /0\.12\d* 0\.11\d* 0\.10?\d* (rg|scn?)\b/
  const messagePdf = async (style: (typeof BOOK_STYLES)[number]): Promise<string> => {
    const { input } = await book(style, 'cards', false)
    const pages = await drawAll(input)
    return pages.find((p) => p.name.includes(':messages'))!.pdf.toString('latin1')
  }

  it('writes in a dark ink on the cream sheets of a dark page (Album noir), not in the page’s own light ink', async () => {
    expect(await messagePdf('noir')).toMatch(darkInk)
  })

  it('keeps the style’s own ink on the sheets of a light page', async () => {
    expect(await messagePdf('classique')).not.toMatch(darkInk)
  })
})

describe('guest book objects, a message that just fits a small place', () => {
  it.each(BOOK_STYLES)('is drawn whole in capitals, in every small place, %s', { timeout: 120000 }, async (style) => {
    for (const guestbook of OBJECTS.filter((o) => o !== 'columns')) {
      const layout = guestbookLayoutOf(guestbook)!
      const length = smallCapacity(layout)
      const messages = [1, 2, 3, 4].map((n) => makeMessage({ n, length }))
      const caps = ('LONGUE VIE AUX MARIÉS, MERCI POUR CETTE SOIRÉE À JAMAIS GRAVÉE. '.repeat(20)).slice(0, length).trim()
      const input = await renderInputOf({
        photos: album(12),
        messages,
        options: { style, includeGuestbook: true, guestbook },
        author: 'Jean-Christophe Okafor-Lefèvre de la Tour',
        messageTexts: Object.fromEntries(messages.map((m) => [m.id, caps])),
      })
      // Strict: a text that does not fit its place at the style's floor throws.
      await drawAll(input, { strict: true })
    }
  })
})
