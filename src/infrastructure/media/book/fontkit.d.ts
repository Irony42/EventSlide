/** The part of fontkit the book reads: whether a font has a glyph for a character, and the outlines of a laid-out line. */
declare module 'fontkit' {
  export interface GlyphPath {
    transform(a: number, b: number, c: number, d: number, e: number, f: number): GlyphPath
    toSVG(): string
  }
  export interface Glyph {
    readonly path: GlyphPath
  }
  export interface GlyphPosition {
    readonly xAdvance: number
    readonly xOffset: number
    readonly yOffset: number
  }
  export interface GlyphRun {
    readonly glyphs: readonly Glyph[]
    readonly positions: readonly GlyphPosition[]
  }
  export interface Font {
    readonly unitsPerEm: number
    /** The ascender of the font, the same figure pdfkit puts the baseline under. */
    readonly ascent: number
    hasGlyphForCodePoint(codePoint: number): boolean
    layout(text: string): GlyphRun
  }
  export function openSync(path: string): Font
}
