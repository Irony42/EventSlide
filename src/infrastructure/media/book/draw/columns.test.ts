import PDFDocument from 'pdfkit'
import { describe, expect, it } from 'vitest'
import { facesOf } from '../bookFonts'
import { BOOK_STYLE_DEFS } from '../../../../domain/book/bookStyles'
import type { BookRenderInput } from '../../../../application/ports/bookRenderer'
import { drawColumns } from './columns'
import type { DrawContext, TextTrace } from './context'

const draw = (paragraphs: string[], h: number) => {
  const doc = new PDFDocument({ size: [595, 595], margin: 0, autoFirstPage: true })
  doc.on('data', () => undefined)
  const written: string[] = []
  const fragment = (doc as unknown as { _fragment: (text: string, ...rest: unknown[]) => unknown })._fragment.bind(doc)
  ;(doc as unknown as { _fragment: unknown })._fragment = (text: string, ...rest: unknown[]) => {
    written.push(text)
    return fragment(text, ...rest)
  }
  let added = 0
  doc.on('pageAdded', () => (added += 1))
  const trace: TextTrace[] = []
  const ctx = {
    doc,
    mode: 'screen',
    withPrint: false,
    input: { style: BOOK_STYLE_DEFS.gazette } as unknown as BookRenderInput,
    faces: facesOf(BOOK_STYLE_DEFS.gazette),
    has: () => false,
    source: async () => new Uint8Array(),
    prepared: new Map(),
    texts: { captions: [], authors: [], missions: [], times: [], messages: [], photographers: [] },
    trace,
  } as unknown as DrawContext
  drawColumns(ctx, paragraphs, { x: 20, y: 20, w: 300, h }, {
    role: 'body',
    size: 9,
    minSize: 8,
    columns: 2,
    gutter: 12,
    color: '#000000',
  })
  const pages = added
  doc.end()
  return { trace, pages, written: written.join(' ') }
}

describe('drawColumns: Gazette flow with a text far longer than its box (spec 47, 2b)', () => {
  it('reports the overflow and never adds a page: pdfkit has nowhere else to put the lines', () => {
    const long = Array.from({ length: 40 }, (_, i) => `Paragraphe ${i} : ` + 'un texte bien trop long pour la place. '.repeat(6))
    const { trace, pages, written } = draw(long, 60)

    expect(trace.at(-1)!.overflowed).toBe(true)
    expect(pages).toBe(0)
    // The last words are written: nothing was cut at the box's height.
    expect(written).toContain('Paragraphe 39')
  })

  it('draws a text that fits without overflowing', () => {
    const { trace, pages } = draw(['Court.', 'Un autre paragraphe.'], 200)

    expect(trace.at(-1)!.overflowed).toBe(false)
    expect(pages).toBe(0)
  })
})
