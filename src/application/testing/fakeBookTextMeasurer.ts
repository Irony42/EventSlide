import type { BookTextMeasurer, TextMeasure, TextMeasureRequest } from '../ports/bookTextMeasurer'

/**
 * A measurer for tests: a text containing `OVERFLOW` does not fit, one containing `SMALLER` fits under its base size,
 * every other text fits whole.
 */
export class FakeBookTextMeasurer implements BookTextMeasurer {
  readonly requests: TextMeasureRequest[] = []

  measure(request: TextMeasureRequest): TextMeasure {
    this.requests.push(request)
    if (request.text.includes('OVERFLOW')) return { fit: 'overflow', size: request.floor }
    if (request.text.includes('SMALLER')) return { fit: 'smaller', size: request.floor }
    return { fit: 'ok', size: request.size }
  }
}
