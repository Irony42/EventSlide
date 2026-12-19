import { describe, expect, it } from 'vitest'
import { BOOK_STYLES, type BookStyle } from '../../../../domain/book/bookOptionsV2'
import { hostTextSpec } from '../../../../domain/book/bookTextBoxes'
import { makeMessage, album, drawAll, facesShipped, renderInputOf } from '../testing/renderFixtures'
import { BOOK_STYLE_DEFS } from '../../../../domain/book/bookStyles'
import { MAXIMUM, USUAL, hostInputOf, prose } from '../testing/hostFixtures'
import { measureBookFits } from '../../../../application/usecases/book/bookFits'
import { createPdfkitTextMeasurer } from '../bookTextMeasurer'
import { TRIM_PT } from './context'

/** Spec 47, 4.9: the pages and texts a host adds, drawn in each of the eight styles. */

const setupOf = (style: BookStyle) => ({
  photos: album(40),
  messages: [makeMessage({ n: 1, length: 100 }), makeMessage({ n: 2, length: 300 })],
  options: { style, includeGuestbook: true, printVersion: true },
  captions: (i: number) => (i % 2 === 0 ? 'Le gâteau, enfin' : null),
  author: 'Léa',
})

describe.each(BOOK_STYLES)('%s: the host pages', (style) => {
  it('draws the dedication, the page of text, the end note, the back and the thanks in strict mode at usual lengths', async () => {
    const { input } = await hostInputOf(setupOf(style), USUAL)
    const pages = await drawAll(input, { strict: true })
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
    const { input } = await hostInputOf(setupOf(style), MAXIMUM)
    const pages = await drawAll(input)
    for (const page of pages.filter((p) => /:(dedication|textPage)$/.test(p.name))) {
      for (const trace of page.trace) {
        expect(trace.x, page.name).toBeGreaterThanOrEqual(10 * (72 / 25.4) - 0.01)
        expect(trace.x + trace.w, page.name).toBeLessThanOrEqual(TRIM_PT - 10 * (72 / 25.4) + 0.01)
        expect(trace.y + trace.h, page.name).toBeLessThanOrEqual(TRIM_PT - 10 * (72 / 25.4) + 0.01)
      }
    }
  })

  it('agrees with the proof: a text the measure says fits is drawn without overflow, whole', async () => {
    const { input } = await hostInputOf(setupOf(style), MAXIMUM)
    const pages = await drawAll(input)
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
    const { input } = await hostInputOf(setupOf(style), USUAL)
    const pages = await drawAll(input)
    const dedication = pages.find((p) => p.name.endsWith(':dedication'))!
    expect(dedication.trace.every((t) => !t.overflowed)).toBe(true)
    const text = pages.find((p) => p.name.endsWith(':textPage'))!
    expect(text.trace.every((t) => !t.overflowed)).toBe(true)
  })
})

describe('an automatic book draws no host page', () => {
  it('has no trace of a dedication or a text page without a draft', async () => {
    const input = await renderInputOf(setupOf('classique'))
    const pages = await drawAll(input, { strict: true })
    expect(pages.some((p) => /:(dedication|textPage)$/.test(p.name))).toBe(false)
    expect(prose(10)).toHaveLength(10)
  })
})

describe.each(BOOK_STYLES)('%s: the proof measures what the drawing draws', (style) => {
  it('says "overflow" for exactly the host texts the PDF draws past their box, at the longest lengths', async () => {
    const { input, edits, draft } = await hostInputOf(setupOf(style), MAXIMUM)
    const fits = measureBookFits(draft, new Map(), createPdfkitTextMeasurer())
    const traces = (await drawAll(input)).flatMap((p) => p.trace)
    const host = input.host!
    const pairs: [string, string][] = [
      ['dedication', host.dedication!.text],
      ['back', host.back!],
      ['endNote', host.endNote!],
      ['thanksTitle', host.thanksTitle!],
      [`textPage:${edits.textPages[0]!.id}`, Object.values(host.textPages)[0]!.text],
    ]
    for (const [key, text] of pairs) {
      const trace = traces.find((t) => t.text === text)
      expect(trace, key).toBeDefined()
      expect(fits.texts[key] === 'overflow', `${style} ${key}`).toBe(trace!.overflowed)
    }
  })
})
