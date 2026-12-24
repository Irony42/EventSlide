import PDFDocument from 'pdfkit'
import { describe, expect, it } from 'vitest'
import type { BookRenderInput } from '../../../application/ports/bookRenderer'
import type { BookStyle } from '../../../domain/book/bookOptionsV2'
import { BOOK_STYLE_DEFS } from '../../../domain/book/bookStyles'
import { facesOf } from './bookFonts'
import { createPdfkitTextMeasurer } from './bookTextMeasurer'
import { MM, drawText, faceOf, type DrawContext, type TextTrace } from './draw/context'
import { FLOOR, LEADING, drawDoubledTitle, fontAt, layDoubledTitle, wrapAtSpaces } from './draw/riso'
import { doubledTitleSize } from '../../../domain/book/bookRiso'

const STYLES = Object.keys(BOOK_STYLE_DEFS) as BookStyle[]
const LONG = 'Une phrase assez longue pour remplir la place, Ĳsselmeer et Saint-Aubin. '
const CORPUS = ['Merci', 'Le gâteau, enfin.', LONG.repeat(2), LONG.repeat(12), 'Hélène & Jean-Baptiste', '']
const BOXES = [
  { width: 200, height: 30, size: 12, floor: 8 },
  { width: 120, height: 90, size: 14, floor: 7 },
  { width: 300, height: 14, size: 10, floor: 9 },
]

/** The real drawing of the same text in the same box, in strict mode off, read through the trace. */
const drawn = (style: BookStyle, text: string, box: (typeof BOXES)[number]): { size: number; overflowed: boolean } => {
  const doc = new PDFDocument({ size: [595, 595], margin: 0 })
  doc.on('data', () => undefined)
  const trace: TextTrace[] = []
  const ctx = {
    doc,
    mode: 'screen',
    withPrint: false,
    input: { style: BOOK_STYLE_DEFS[style] } as unknown as BookRenderInput,
    faces: facesOf(BOOK_STYLE_DEFS[style]),
    has: () => false,
    source: async () => new Uint8Array(),
    prepared: new Map(),
    texts: { captions: [], authors: [], missions: [], times: [], messages: [], photographers: [] },
    trace,
  } as DrawContext
  drawText(ctx, text, { x: 0, y: 0, w: box.width, h: box.height }, { role: 'body', size: box.size, minSize: box.floor, fit: true, color: '#000000' })
  return trace.length === 0 ? { size: box.size, overflowed: false } : { size: trace[0]!.size, overflowed: trace[0]!.overflowed }
}

describe('the pdfkit text measurer gives the verdict drawText draws (spec 47, 4.8)', () => {
  const measurer = createPdfkitTextMeasurer()
  for (const style of STYLES) {
    it(`${style}: same size and same overflow as drawText on a corpus of texts and boxes`, () => {
      for (const text of CORPUS) {
        for (const box of BOXES) {
          const real = drawn(style, text, box)
          const measured = measurer.measure({ style, role: 'body', text, ...box })
          expect({ text: text.slice(0, 20), size: measured.size, over: measured.fit === 'overflow' }).toEqual({
            text: text.slice(0, 20),
            size: real.size,
            over: real.overflowed,
          })
        }
      }
    })
  }

  it('says ok at the base size, smaller under it, overflow at the floor, and never throws', () => {
    const box = { style: 'classique', role: 'body', width: 200, height: 30, size: 12, floor: 8 } as const
    expect(measurer.measure({ ...box, text: 'Merci' }).fit).toBe('ok')
    expect(measurer.measure({ ...box, text: LONG.repeat(2) }).fit).toBe('smaller')
    expect(measurer.measure({ ...box, text: LONG.repeat(12) })).toMatchObject({ fit: 'overflow', size: 8 })
  })

  it('measures 200 pages of texts fast, cold cache', () => {
    // The best of three cold runs: a full parallel suite loads the machine.
    const run = (): number => {
      const cold = createPdfkitTextMeasurer()
      const started = performance.now()
      for (let page = 0; page < 200; page += 1) {
        for (let i = 0; i < 6; i += 1) {
          cold.measure({ style: STYLES[page % STYLES.length]!, role: i === 0 ? 'title' : 'caption', text: `Page ${page} légende ${i} ${LONG}`, width: 180, height: 40, size: 10, floor: 7 })
        }
      }
      return performance.now() - started
    }
    const elapsed = Math.min(run(), run(), run())
    console.info(`book measure, 200 pages x 6 texts, cold: ${elapsed.toFixed(0)} ms`)
    // The spec target is 500 ms (about 200 ms alone); the gate runs under coverage and in parallel, so it holds a looser bound.
    expect(elapsed).toBeLessThan(1500)
  })
})

describe('the doubled Riso titles are measured as drawDoubledTitle draws them (spec 47, 4.8)', () => {
  const measurer = createPdfkitTextMeasurer()
  const TITLES = [
    'Léa',
    'Mariage de Léa et Tom',
    'Anniversaire de Marie-Charlotte et Jean-Baptiste, 80 ans',
    'Un très long titre de chapitre qui court sur plusieurs lignes de la page entière, ' + LONG,
    LONG.repeat(6),
    'Supercalifragilisticexpialidocious-Supercalifragilisticexpialidocious',
  ]
  const BOXES_MM = [
    { w: 182, h: 56, big: 52, small: 28 },
    { w: 182, h: 44, big: 56, small: 38 },
    { w: 60, h: 20, big: 40, small: 24 },
  ]
  const draw = (text: string, box: (typeof BOXES_MM)[number]): { size: number; over: boolean } => {
    const doc = new PDFDocument({ size: [595, 595], margin: 0 })
    doc.on('data', () => undefined)
    const trace: TextTrace[] = []
    const colours = { accent: '#e8412c', paper: '#f6f1e4' }
    const ctx = {
      doc,
      mode: 'screen',
      withPrint: false,
      input: { style: BOOK_STYLE_DEFS.riso, colours } as unknown as BookRenderInput,
      faces: facesOf(BOOK_STYLE_DEFS.riso),
      has: () => false,
      source: async () => new Uint8Array(),
      prepared: new Map(),
      texts: { captions: [], authors: [], missions: [], times: [], messages: [], photographers: [] },
      trace,
    } as unknown as DrawContext
    drawDoubledTitle(ctx, text, { x: 0, y: 0, w: box.w * MM, h: box.h * MM }, { big: box.big, small: box.small })
    return { size: trace[0]!.size, over: trace[0]!.overflowed }
  }

  it.each(BOXES_MM)('same size and same overflow as the drawing, box $w x $h', (box) => {
    for (const text of TITLES) {
      const real = draw(text, box)
      const measured = measurer.measure({
        style: 'riso',
        role: 'title',
        text,
        width: box.w * MM,
        height: box.h * MM,
        size: box.big,
        floor: FLOOR,
        doubled: { big: box.big, small: box.small },
      })
      expect({ text: text.slice(0, 20), size: measured.size, over: measured.fit === 'overflow' }).toEqual({
        text: text.slice(0, 20),
        size: real.size,
        over: real.over,
      })
    }
  })

  it('says ok for a short title, smaller for one that shrinks, overflow past the floor', () => {
    const base = { style: 'riso', role: 'title', width: 182 * MM, height: 56 * MM, size: 52, floor: FLOOR, doubled: { big: 52, small: 28 } } as const
    expect(measurer.measure({ ...base, text: 'Léa' }).fit).toBe('ok')
    expect(measurer.measure({ ...base, height: 10 * MM, text: 'Mariage de Léa et Tom, le grand jour' }).fit).toBe('smaller')
    expect(measurer.measure({ ...base, text: LONG.repeat(40) }).fit).toBe('overflow')
  })

  it('answers the same twice (cache) and does not mix a doubled title with a plain one', () => {
    const box = { style: 'riso', role: 'title', width: 182 * MM, height: 56 * MM, size: 52, floor: FLOOR } as const
    const doubled = { ...box, text: 'Mariage de Léa et Tom', doubled: { big: 52, small: 28 } }
    expect(measurer.measure(doubled)).toEqual(measurer.measure(doubled))
    expect(measurer.measure({ ...box, text: 'Mariage de Léa et Tom' })).not.toEqual(measurer.measure(doubled))
  })
})

describe('a doubled title that cannot fit is measured at once', () => {
  it('answers overflow at the floor for a text of 15 000 characters, as the drawing would', () => {
    const measurer = createPdfkitTextMeasurer()
    const text = 'Un mot très long qui n’en finit pas, '.repeat(400)
    const measured = measurer.measure({
      style: 'riso',
      role: 'title',
      text,
      width: 182 * MM,
      height: 56 * MM,
      size: 52,
      floor: FLOOR,
      doubled: { big: 52, small: 28 },
    })
    expect(measured).toMatchObject({ fit: 'overflow', size: FLOOR })
  }, 60_000)
})

describe("the doubled title shortcut gives the answer of the plain descent", () => {
  it("agrees with a descent that has none, on boxes around the limit", () => {
    const text = LONG.repeat(5)
    const font = fontAt(faceOf(facesFor(), "title", text))
    const reference = (h: number) => {
      let size = doubledTitleSize(text, 52, 28)
      const lay = (at: number) => {
        const lines = wrapAtSpaces(font, text, at, 182 * MM)
        return { size: at, over: lines.length * at * LEADING > h + 0.01 }
      }
      let laid = lay(size)
      while (laid.over && size > FLOOR) {
        size -= 0.5
        laid = lay(size)
      }
      return laid
    }
    for (let h = 20; h <= 60; h += 2.5) {
      const got = layDoubledTitle(font, text, { w: 182 * MM, h: h * MM }, 52, 28)
      expect({ h, size: got.size, over: got.over }).toEqual({ h, ...reference(h * MM) })
    }
    function facesFor() {
      return facesOf(BOOK_STYLE_DEFS.riso)
    }
  }, 60_000)
})
