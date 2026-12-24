import PDFDocument from 'pdfkit'
import type { BookTextMeasurer, TextMeasure, TextMeasureRequest } from '../../../application/ports/bookTextMeasurer'
import { doubledTitleSize } from '../../../domain/book/bookRiso'
import { BOOK_STYLE_DEFS } from '../../../domain/book/bookStyles'
import { facesOf, type Faces } from './bookFonts'
import { faceOf } from './draw/context'
import { fontAt, layDoubledTitle } from './draw/riso'

const EPSILON = 0.01
const CACHE_MAX = 20000

/**
 * The measure of `drawText` (same face choice, same `heightOfString`, same 0.5 pt steps down to the floor), on one
 * throwaway pdfkit document, cached by (style, role, text, size, floor, width, height).
 */
export const createPdfkitTextMeasurer = (): BookTextMeasurer => {
  const doc = new PDFDocument({ size: [595, 595], margin: 0 })
  doc.on('data', () => undefined)
  const faces = new Map<string, Faces>()
  const cache = new Map<string, TextMeasure>()
  const facesFor = (style: TextMeasureRequest['style']): Faces => {
    let found = faces.get(style)
    if (found === undefined) {
      found = facesOf(BOOK_STYLE_DEFS[style])
      faces.set(style, found)
    }
    return found
  }
  return {
    bodyWidth(style, text, size) {
      doc.font(faceOf(facesFor(style), 'body', text)).fontSize(size)
      return doc.widthOfString(text)
    },
    authorAdvances(style, name) {
      doc.font(faceOf(facesFor(style), 'authors', name)).fontSize(100)
      return Array.from(name, (char) => doc.widthOfString(char) / 100)
    },
    measure(r) {
      const key = JSON.stringify([r.style, r.role, r.text, r.size, r.floor, r.width, r.height, r.lineGap, r.noBreak, r.kicker, r.doubled])
      const hit = cache.get(key)
      if (hit !== undefined) return hit
      if (r.doubled !== undefined) {
        const font = fontAt(faceOf(facesFor(r.style), 'title', r.text))
        const laid = layDoubledTitle(font, r.text, { w: r.width, h: r.height }, r.doubled.big, r.doubled.small)
        const done: TextMeasure = {
          fit: laid.over ? 'overflow' : laid.size < doubledTitleSize(r.text, r.doubled.big, r.doubled.small) ? 'smaller' : 'ok',
          size: laid.size,
          height: r.height,
          lineHeight: laid.size,
        }
        if (cache.size >= CACHE_MAX) cache.clear()
        cache.set(key, done)
        return done
      }
      const shown = r.kicker === true ? r.text.toUpperCase() : r.text
      const spacing = r.kicker === true ? 1.4 : 0
      const lineGap = r.lineGap ?? 0
      doc.font(faceOf(facesFor(r.style), r.role, shown))
      let size = r.size
      const heightAt = (): number => {
        doc.fontSize(size)
        if (r.noBreak === true) return doc.currentLineHeight(true) + lineGap
        return doc.heightOfString(shown, { width: r.width, lineGap, characterSpacing: spacing })
      }
      const tooWide = (): boolean => {
        if (r.noBreak !== true) return false
        doc.fontSize(size)
        return doc.widthOfString(shown, { characterSpacing: spacing }) > r.width + EPSILON
      }
      let height = heightAt()
      while ((height > r.height + EPSILON || tooWide()) && size > r.floor) {
        size -= 0.5
        height = heightAt()
      }
      const over = height > r.height + EPSILON || tooWide()
      const fit = over ? 'overflow' : size < r.size ? 'smaller' : 'ok'
      const lineHeight = doc.fontSize(size).currentLineHeight(true) + lineGap
      const result: TextMeasure = { fit, size, height, lineHeight }
      if (cache.size >= CACHE_MAX) cache.clear()
      cache.set(key, result)
      return result
    },
  }
}
