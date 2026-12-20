import PDFDocument from 'pdfkit'
import { describe, expect, it } from 'vitest'
import { facesOf } from '../bookFonts'
import { BOOK_STYLE_DEFS } from '../../../../domain/book/bookStyles'
import type { BookRenderInput } from '../../../../application/ports/bookRenderer'
import { TextOverflowError, drawText, noteOrnament, type DrawContext, type TextTrace } from './context'

const contextOf = (extra: Partial<DrawContext> = {}): DrawContext => {
  const doc = new PDFDocument({ size: [595, 595], margin: 0 })
  doc.on('data', () => undefined)
  const input = { style: BOOK_STYLE_DEFS.classique } as unknown as BookRenderInput
  return {
    doc,
    mode: 'screen',
    withPrint: false,
    input,
    faces: facesOf(BOOK_STYLE_DEFS.classique),
    has: () => false,
    source: async () => new Uint8Array(),
    prepared: new Map(),
    texts: { captions: [], authors: [], missions: [], times: [], messages: [], photographers: [] },
    ...extra,
  }
}

const LONG = 'Une phrase assez longue pour remplir la place. '.repeat(12)
const box = { x: 20, y: 20, w: 200, h: 30 }
const options = { role: 'body', size: 12, color: '#000000' } as const

describe('drawText: the trace of what a text took', () => {
  it('says the box it was given, the size it ended at and that it fitted', () => {
    const trace: TextTrace[] = []

    drawText(contextOf({ trace }), 'Merci', box, options)

    expect(trace).toEqual([
      expect.objectContaining({ text: 'Merci', boxH: 30, fitted: 12, size: 12, overflowed: false }),
    ])
  })

  it('says a text shrunk to its floor and still too tall was overflowed, as the renderer draws it', () => {
    const trace: TextTrace[] = []

    drawText(contextOf({ trace }), LONG, box, { ...options, fit: true, minSize: 8 })

    expect(trace[0]).toMatchObject({ fitted: 8, overflowed: true })
    expect(trace[0]!.h).toBeGreaterThan(30)
  })

  it('shrinks a text that can, and does not call it overflowed', () => {
    const trace: TextTrace[] = []

    drawText(contextOf({ trace }), 'Le gâteau, enfin, et un peu plus', box, { ...options, size: 40, fit: true })

    expect(trace[0]!.fitted).toBeLessThan(40)
    expect(trace[0]!.overflowed).toBe(false)
  })
})

describe('drawText never cuts a text (spec 47, 4.8)', () => {
  it('hands pdfkit neither an ellipsis nor a height, which would clip the lines past it', () => {
    const ctx = contextOf()
    const given: Record<string, unknown>[] = []
    const original = ctx.doc.text.bind(ctx.doc)
    ;(ctx.doc as { text: unknown }).text = (text: string, x: number, y: number, o: Record<string, unknown>) => {
      given.push(o)
      return original(text, x, y, o)
    }

    drawText(ctx, LONG, box, { ...options, fit: true, minSize: 8 })

    expect(given).toHaveLength(1)
    expect(given[0]).not.toHaveProperty('ellipsis')
    expect(given[0]).not.toHaveProperty('height')
  })
})

describe('drawText in strict mode', () => {
  it('throws instead of overflowing a text that does not fit at its floor', () => {
    expect(() => drawText(contextOf({ strict: true }), LONG, box, { ...options, fit: true, minSize: 8 })).toThrow(
      TextOverflowError,
    )
  })

  it('throws for a text that never asked to be fitted and overflows', () => {
    expect(() => drawText(contextOf({ strict: true }), LONG, box, options)).toThrow(/does not fit its box/)
  })

  it('draws a text that fits, as it would outside strict mode', () => {
    const trace: TextTrace[] = []

    expect(() => drawText(contextOf({ strict: true, trace }), 'Merci', box, options)).not.toThrow()
    expect(trace).toHaveLength(1)
  })

  it('keeps a proper name on one line, and refuses one wider than its box', () => {
    const name = 'Jean-Michel Okafor-Lefèvre-Saint-Aubin'
    const narrow = { x: 0, y: 0, w: 60, h: 40 }
    const trace: TextTrace[] = []

    expect(() => drawText(contextOf({ strict: true }), name, narrow, { ...options, noBreak: true })).toThrow(
      TextOverflowError,
    )
    drawText(contextOf({ trace }), name, { ...narrow, w: 400 }, { ...options, noBreak: true })
    expect(trace[0]!.h).toBeLessThan(2 * 12 * 1.3)
  })

  it('shrinks a no-break name to its width outside strict mode, so it never runs past the box', () => {
    const trace: TextTrace[] = []

    drawText(contextOf({ trace }), 'Jean-Michel Okafor-Lefèvre-Saint-Aubin', { x: 0, y: 0, w: 70, h: 40 }, {
      ...options,
      noBreak: true,
      minSize: 6,
    })

    expect(trace[0]!.fitted).toBeLessThan(12)
    expect(trace[0]!.w).toBeLessThanOrEqual(70)
  })

  it('lets a name shrink to fit its width when it is allowed to fit', () => {
    const trace: TextTrace[] = []

    drawText(contextOf({ strict: true, trace }), 'Jean-Michel Okafor-Lefèvre', { x: 0, y: 0, w: 70, h: 40 }, {
      ...options,
      noBreak: true,
      fit: true,
      minSize: 6,
    })

    expect(trace[0]!.fitted).toBeLessThan(12)
    expect(trace[0]!.overflowed).toBe(false)
  })
})

describe('noteOrnament', () => {
  it('records the shape when a bench is listening and is silent otherwise', () => {
    const ornaments: DrawContext['ornaments'] = []

    noteOrnament(contextOf({ ornaments }), 'badge', { x: 1, y: 2, w: 3, h: 4 })
    noteOrnament(contextOf(), 'badge', { x: 1, y: 2, w: 3, h: 4 })

    expect(ornaments).toEqual([{ kind: 'badge', x: 1, y: 2, w: 3, h: 4 }])
  })
})
