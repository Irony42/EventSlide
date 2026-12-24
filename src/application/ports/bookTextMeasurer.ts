import type { BookStyle } from '../../domain/book/bookOptionsV2'
import type { TextFit } from '../../domain/book/bookProof'

/** One text in one box, in points, as the renderer would draw it (spec 47, 4.8). */
export interface TextMeasureRequest {
  readonly style: BookStyle
  readonly role: 'title' | 'body' | 'authors' | 'caption'
  readonly text: string
  /** The width of the box. */
  readonly width: number
  /** The height of the box. */
  readonly height: number
  /** The base size, and the floor it never goes under. */
  readonly size: number
  readonly floor: number
  readonly lineGap?: number
  /** One line whose width is measured (a proper name): it shrinks until it fits the width. */
  readonly noBreak?: boolean
  readonly kicker?: boolean
  /** A Riso doubled title: laid out by its own rule (lines at spaces, leading 0.95, size from `big` to `small`, floor 12). */
  readonly doubled?: { readonly big: number; readonly small: number }
}

export interface TextMeasure {
  /** `ok`: fits at the base size. `smaller`: fits, but under it. `overflow`: does not fit at the floor. */
  readonly fit: TextFit
  /** The size it is drawn at. */
  readonly size: number
  /** The height the text takes at that size, and the height of one of its lines (points). */
  readonly height: number
  readonly lineHeight: number
}

/**
 * The measure of `drawText`, extracted: the drawing, the preview and the proof of a draft all ask it, so a text
 * that "fits" in the proof is the one the renderer draws whole.
 */
export interface BookTextMeasurer {
  measure(request: TextMeasureRequest): TextMeasure
  /** The width, in points, of a line of body text in the style's face (spec 53, P8: the lines of the thanks page). */
  bodyWidth(style: BookStyle, text: string, size: number): number
  /** The width of each code point of a name at 1 pt, in the face of the credits (spec 53, P9: `layoutPolaroidName`). */
  authorAdvances(style: BookStyle, name: string): readonly number[]
}
