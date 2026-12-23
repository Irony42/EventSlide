import type { MeasurePlainText } from '../../../domain/book/bookGuestbookPlain'
import type { BookStyle } from '../../../domain/book/bookOptionsV2'
import type { BookTextMeasurer } from '../../ports/bookTextMeasurer'

/** Spec 53, P7: the heights the plain guest book's layout asks for, read from the text measurer of the book's style. */
export const plainMeasureOf =
  (measurer: BookTextMeasurer, style: BookStyle): MeasurePlainText =>
  (role, text, width, size) => {
    const { height, lineHeight } = measurer.measure({
      style,
      role,
      text,
      width,
      height: Number.MAX_SAFE_INTEGER,
      size,
      floor: size,
    })
    return { height, lineHeight }
  }
