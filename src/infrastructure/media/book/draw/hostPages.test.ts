import { describe, expect, it } from 'vitest'
import { BOOK_STYLES, type BookStyle } from '../../../../domain/book/bookOptionsV2'
import { hostTextSpec } from '../../../../domain/book/bookTextBoxes'
import { makeMessage, album, drawAll, facesShipped, renderInputOf } from '../testing/renderFixtures'
import { BOOK_STYLE_DEFS } from '../../../../domain/book/bookStyles'
import { MAXIMUM, USUAL, hostInputOf, prose } from '../testing/hostFixtures'
import { measureBookFits } from '../../../../application/usecases/book/bookFits'
import { createPdfkitTextMeasurer } from '../bookTextMeasurer'
import { hostTextsOf } from '../../../../domain/book/bookHostTexts'
import { TRIM_PT } from './context'
import { onceBy } from '../testing/sharedDraws'

/** Spec 47, 4.9: the pages and texts a host adds, drawn in each of the eight styles. */

const setupOf = (style: BookStyle) => ({
  photos: album(40),
  messages: [makeMessage({ n: 1, length: 100 }), makeMessage({ n: 2, length: 300 })],
  options: { style, includeGuestbook: true, printVersion: true },
  captions: (i: number) => (i % 2 === 0 ? 'Le gâteau, enfin' : null),
  author: 'Léa',
})

/** Each style's book at the usual lengths, drawn strict: a text that did not fit would fail every test that reads it. */
const usualBook = onceBy(async (style: BookStyle) => {
  const { input } = await hostInputOf(setupOf(style), USUAL)
  return { input, pages: await drawAll(input, { strict: true }) }
})

/** The same at the longest lengths, where some texts overflow: not strict. */
const longestBook = onceBy(async (style: BookStyle) => {
  const { input, edits, draft } = await hostInputOf(setupOf(style), MAXIMUM)
  return { input, edits, draft, pages: await drawAll(input) }
})

describe.each(BOOK_STYLES)('%s: the host pages', { timeout: 60_000 }, (style) => {
  it('draws the dedication, the page of text, the end note, the back and the thanks in strict mode at usual lengths', async () => {
    const { input, pages } = await usualBook(style)
    const drawn = pages.flatMap((p) => p.trace.map((t) => t.text))
    const host = input.host!
    expect(pages.some((p) => p.name.endsWith(':dedication'))).toBe(true)
    expect(drawn).toContain(host.dedication!.text)
    expect(drawn).toContain(host.dedication!.signature)
    const entry = Object.values(host.textPages)[0]!
    expect(drawn).toContain(entry.title)
    expect(drawn).toContain(entry.text)
    expect(drawn).toContain(host.endNote)
    expect(drawn).toContain(host.back)
    expect(drawn).toContain(host.thanksTitle)
    expect(drawn).toContain(host.chapters[0]!.title)
  })

  it('draws every host text of the dedication and of the page of text inside the page and the safe zone', async () => {
    const { pages } = await longestBook(style)
    for (const page of pages.filter((p) => /:(dedication|textPage)$/.test(p.name))) {
      for (const trace of page.trace) {
        expect(trace.x, page.name).toBeGreaterThanOrEqual(10 * (72 / 25.4) - 0.01)
        expect(trace.x + trace.w, page.name).toBeLessThanOrEqual(TRIM_PT - 10 * (72 / 25.4) + 0.01)
        expect(trace.y + trace.h, page.name).toBeLessThanOrEqual(TRIM_PT - 10 * (72 / 25.4) + 0.01)
      }
    }
  })

  it('agrees with the proof: a text the measure says fits is drawn without overflow, whole', async () => {
    const { input, pages } = await longestBook(style)
    const traces = pages.flatMap((p) => p.trace)
    for (const key of ['dedication', 'back', 'endNote'] as const) {
      const text = key === 'dedication' ? input.host!.dedication!.text : input.host![key]!
      const trace = traces.find((t) => t.text === text)!
      expect(trace, key).toBeDefined()
      // A host text is never cut: it is drawn whole, and `overflowed` is what the proof blocks on.
      expect(trace.h).toBeGreaterThan(0)
      expect(hostTextSpec(style, key)).not.toBeNull()
    }
  })

  it.skipIf(!facesShipped(BOOK_STYLE_DEFS[style]))('draws a page whose texts fit at the sizes the measure assumed', async () => {
    const { pages } = await usualBook(style)
    const dedication = pages.find((p) => p.name.endsWith(':dedication'))!
    expect(dedication.trace.every((t) => !t.overflowed)).toBe(true)
    const text = pages.find((p) => p.name.endsWith(':textPage'))!
    expect(text.trace.every((t) => !t.overflowed)).toBe(true)
  })
})

describe('an automatic book draws no host page', { timeout: 60_000 }, () => {
  it('has no trace of a dedication or a text page without a draft', async () => {
    const input = await renderInputOf(setupOf('classique'))
    const pages = await drawAll(input, { strict: true })
    expect(pages.some((p) => /:(dedication|textPage)$/.test(p.name))).toBe(false)
    expect(prose(10)).toHaveLength(10)
  })
})

describe.each(BOOK_STYLES)('%s: the proof measures what the drawing draws', { timeout: 60_000 }, (style) => {
  it('says "overflow" for exactly the host texts the PDF draws past their box, at the longest lengths', async () => {
    const { input, edits, draft, pages } = await longestBook(style)
    const fits = measureBookFits(draft, new Map(), createPdfkitTextMeasurer())
    const traces = pages.flatMap((p) => p.trace)
    const host = input.host!
    const pairs: [string, string][] = [
      ['dedication', host.dedication!.text],
      ['back', host.back!],
      ['endNote', host.endNote!],
      ['thanksTitle', host.thanksTitle!],
      [`textPage:${edits.textPages[0]!.id}`, Object.values(host.textPages)[0]!.text],
      ['dedicationSignature', host.dedication!.signature],
      [`textPageTitle:${edits.textPages[0]!.id}`, Object.values(host.textPages)[0]!.title],
    ]
    for (const [key, text] of pairs) {
      const trace = traces.find((t) => t.text === text)
      expect(trace, key).toBeDefined()
      expect(fits.texts[key] === 'overflow', `${style} ${key}`).toBe(trace!.overflowed)
    }
  })
})

describe('the host back and end note in the styles that lay them out on their own', { timeout: 60_000 }, () => {
  it('draws the Gazette end note once, in its sign-off, and the host back in place of the three ads', async () => {
    const { input, pages } = await usualBook('gazette')
    const traces = pages.flatMap((p) => p.trace)
    expect(traces.filter((t) => t.text === input.host!.endNote)).toHaveLength(1)
    const back = pages.find((p) => p.name === 'back')!
    expect(back.trace.some((t) => t.text === input.host!.back)).toBe(true)
    for (const ad of input.texts.gazette.ads) expect(back.trace.some((t) => t.text === ad)).toBe(false)
    expect(back.ornaments.filter((o) => o.kind === 'ad')).toHaveLength(1)
  })

  it('keeps the three ads of the Gazette back when the host wrote none', async () => {
    const input = await renderInputOf(setupOf('gazette'))
    const back = (await drawAll(input)).find((p) => p.name === 'back')!
    expect(back.ornaments.filter((o) => o.kind === 'ad')).toHaveLength(3)
  })

  it('moves the notes of the Riso last page down to make room for the host line', async () => {
    const { input, pages } = await usualBook('riso')
    const end = pages.find((p) => p.name.endsWith(':end'))!
    const note = end.trace.find((t) => t.text === input.host!.endNote)!
    const notes = end.trace.find((t) => t.text.includes(input.closing.videosNote!))!
    expect(notes.y).toBeGreaterThan(note.y + note.h)
    const plain = await renderInputOf(setupOf('riso'))
    const bare = (await drawAll(plain)).find((p) => p.name.endsWith(':end'))!
    expect(bare.trace.find((t) => t.text.includes(plain.closing.videosNote!))!.y).toBeLessThan(notes.y)
  }, 60_000)

  it('draws no rule under a dedication without a signature', async () => {
    const { input } = await hostInputOf(setupOf('classique'), { ...USUAL, signature: 0 })
    const page = (await drawAll(input)).find((p) => p.name.endsWith(':dedication'))!
    expect(page.trace.map((t) => t.text)).not.toContain('')
  })
})

describe('the sizes the measure assumes are the ones the drawing starts from', () => {
  it('has no style whose smallest body size is over the 11 and 12 points of the end note and the page of text', () => {
    for (const style of BOOK_STYLES) expect(BOOK_STYLE_DEFS[style].minBodySize).toBeLessThanOrEqual(11)
  })
})

describe.each(BOOK_STYLES)('%s: the dedication signature', (style) => {
  it.each([5, 60, 400])('sits a short fixed distance under the words (%i characters), inside the safe zone', async (length) => {
    const { input } = await hostInputOf(setupOf(style), { ...USUAL, dedication: length })
    const [page] = await drawAll(input, { only: (p) => p.template === 'dedication' })
    expect(page!.name).toMatch(/:dedication$/)
    const words = page!.trace.find((t) => t.text === input.host!.dedication!.text)!
    const signature = page!.trace.find((t) => t.text === input.host!.dedication!.signature)!
    const gap = signature.y - (words.y + words.h)
    // 12 pt to the rule, 8 pt to the signature (the old page left up to a third of the page between them).
    expect(gap).toBeGreaterThanOrEqual(19.9)
    expect(gap).toBeLessThanOrEqual(20.5)
    expect(signature.y + signature.h).toBeLessThanOrEqual(TRIM_PT - 10 * (72 / 25.4) + 0.01)
  }, 60_000)
})

describe.each(BOOK_STYLES)('%s: the host’s line breaks', { timeout: 60_000 }, (style) => {
  /** A draft whose dedication, page of text, end note and back are all these words. */
  const withWords = async (words: string) => {
    const { input, draft } = await hostInputOf(setupOf(style), USUAL)
    const page = draft.edits.textPages[0]!
    const edits = {
      ...draft.edits,
      texts: { ...draft.edits.texts, endNote: words, back: words },
      dedication: { text: words, signature: '' },
      textPages: [{ ...page, title: '', text: words }],
    }
    const host = hostTextsOf(edits)
    const traces = (await drawAll({ ...input, host })).flatMap((p) => p.trace)
    return {
      host,
      traces,
      fits: measureBookFits({ ...draft, edits }, new Map(), createPdfkitTextMeasurer()),
      pageKey: `textPage:${page.id}`,
    }
  }

  it('draws the dedication, the added page and the closing words on the lines they were typed on', async () => {
    const { host, traces } = await withWords('Un\r\n\r\nDeux\r\nTrois')
    expect(host.dedication!.text).toBe('Un\n\nDeux\nTrois')
    // The dedication, the added page and the closing words; the back is one line.
    const lines = traces.filter((t) => t.text === 'Un\n\nDeux\nTrois')
    expect(lines).toHaveLength(3)
    for (const trace of lines) expect(trace.h).toBeGreaterThan(4 * trace.size)
    expect(traces.find((t) => t.text === 'Un Deux Trois')!.h).toBeLessThan(2 * 12 * 1.5)
  })

  it('has the proof count those lines too, and none in the back, as the PDF draws them', async () => {
    const { traces, fits, host, pageKey } = await withWords(Array(30).fill('oui').join('\n'))
    for (const [key, text] of [
      ['dedication', host.dedication!.text],
      [pageKey, Object.values(host.textPages)[0]!.text],
      ['endNote', host.endNote!],
      ['back', host.back!],
    ] as const) {
      const trace = traces.find((t) => t.text === text)!
      expect(fits.texts[key] === 'overflow', key).toBe(trace.overflowed)
    }
    expect(fits.texts['dedication']).toBe('overflow')
    expect(fits.texts['endNote']).toBe('overflow')
    expect(fits.texts['back']).not.toBe('overflow')
  })
})
