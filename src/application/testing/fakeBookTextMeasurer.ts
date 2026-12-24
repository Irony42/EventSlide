import type { BookTextMeasurer, TextMeasure, TextMeasureRequest } from '../ports/bookTextMeasurer'

/**
 * A measurer with no font: a glyph is half its size wide, a line is 1.2 times its size high. It is enough to tell a short text
 * from one that does not fit; the real measure (pdfkit) has its own parity test against `drawText`.
 */
export class FakeBookTextMeasurer implements BookTextMeasurer {
  readonly requests: TextMeasureRequest[] = []

  bodyWidth(_style: TextMeasureRequest['style'], text: string, size: number): number {
    return text.length * size * 0.5
  }

  authorAdvances(_style: TextMeasureRequest['style'], name: string): readonly number[] {
    return Array.from(name, () => 0.5)
  }

  measure(request: TextMeasureRequest): TextMeasure {
    this.requests.push(request)
    // One line: it shrinks by half points until its width holds.
    if (request.noBreak === true) {
      let size = request.size
      const tooWide = (): boolean => request.text.length * size * 0.5 > request.width
      while (tooWide() && size > request.floor) size -= 0.5
      const fit = tooWide() ? 'overflow' : size < request.size ? 'smaller' : 'ok'
      return { fit, size, height: size * 1.2, lineHeight: size * 1.2 }
    }
    const heightAt = (size: number): number => {
      const perLine = Math.max(1, Math.floor(request.width / (size * 0.5)))
      return Math.ceil(request.text.length / perLine) * size * 1.2
    }
    const answer = (fit: TextMeasure['fit'], size: number): TextMeasure => ({
      fit,
      size,
      height: heightAt(size),
      lineHeight: size * 1.2,
    })
    if (heightAt(request.size) <= request.height) return answer('ok', request.size)
    if (heightAt(request.floor) <= request.height) return answer('smaller', request.floor)
    return answer('overflow', request.floor)
  }
}
