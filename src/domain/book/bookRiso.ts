import { luminanceOfHex, srgbToHex } from './bookColours'

/**
 * Riso (spec 46, 7.5): a two-ink print. The blue is fixed, the second ink is the event's colour, and where the two
 * overlap a third tone appears (the product of the two, not a third ink). Everything here is the pure part: the
 * colours the overlap makes, the theme that is too light to be overprinted, the size and the offset of a doubled
 * title, and the levels a photograph is brought to before it is printed in one ink.
 */

/** The fixed tokens of Riso: the paper and the blue, which is also its ink. */
export const RISO_TOKENS = {
  paper: '#efeee8',
  blue: '#2f4bb8',
  /** The colour a doubled title and a disc are printed in when no theme colour is known (the mock-up's pink). */
  pink: '#f2548b',
  /** The colour of a title and of the registration marks on the blue cover, millimetres of offset by default. */
  offsetMm: 1.2,
  /** The offset of a long title (more than `LONG_TITLE` characters). */
  longOffsetMm: 0.6,
  /** A disc over a light theme colour is printed this opaque instead of being overprinted. */
  lightDiscOpacity: 0.92,
  /** The pitch of the halftone, in millimetres (a screen of about 60 lines per inch is meant at the printer's). */
  dotPitchMm: 1.4,
} as const

/** Above this many characters a title is a little smaller and is offset less (spec 46, 7.5). */
export const LONG_TITLE = 28

const channels = (hex: string): [number, number, number] => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
]

/** The product of two colours, as a press prints one ink over another: each channel `a * b / 255`. */
export const multiplyHex = (a: string, b: string): string => {
  const [ar, ag, ab] = channels(a)
  const [br, bg, bb] = channels(b)
  return srgbToHex({
    r: Math.round((ar * br) / 255),
    g: Math.round((ag * bg) / 255),
    b: Math.round((ab * bb) / 255),
  })
}

/** `amount` (0 to 1) of `towards` mixed into `from`. */
export const mixHex = (from: string, towards: string, amount: number): string => {
  const [fr, fg, fb] = channels(from)
  const [tr, tg, tb] = channels(towards)
  const at = (x: number, y: number): number => Math.round(x + (y - x) * amount)
  return srgbToHex({ r: at(fr, tr), g: at(fg, tg), b: at(fb, tb) })
}

/** A theme colour this light (yellow, amber) does not show over the blue: the disc is no longer overprinted. */
export const LIGHT_THEME_LUMINANCE = 0.4

export interface RisoInks {
  readonly blue: string
  /** The theme's colour, as the second ink. */
  readonly accent: string
  /** The second ink as a shadow of a title: darker on a light theme, which would not show otherwise. */
  readonly shadow: string
  /** The light theme: the disc is not overprinted on the blue and the shadow is darker. */
  readonly light: boolean
  /** What the second ink looks like printed on the paper (its product with the paper). */
  readonly accentOnPaper: string
  readonly shadowOnPaper: string
  /** The overlap of the blue and the second ink: the third tone. */
  readonly overlap: string
  /** The overlap of the shadow and the blue. */
  readonly shadowOverBlue: string
}

/** The inks of a Riso book for a theme colour, in sRGB hex. */
export const risoInks = (accent: string, paper: string = RISO_TOKENS.paper): RisoInks => {
  const light = luminanceOfHex(accent) > LIGHT_THEME_LUMINANCE
  const shadow = light ? mixHex(accent, '#000000', 0.5) : accent
  const { blue } = RISO_TOKENS
  return {
    blue,
    accent,
    shadow,
    light,
    accentOnPaper: multiplyHex(accent, paper),
    shadowOnPaper: multiplyHex(shadow, paper),
    overlap: multiplyHex(blue, accent),
    shadowOverBlue: multiplyHex(blue, shadow),
  }
}

/** The size of a doubled title in points, from the size a short one takes to the size a very long one is brought to. */
export const doubledTitleSize = (title: string, big: number, small: number): number => {
  const length = [...title].length
  const base =
    length <= 16 ? big : length >= 44 ? small : big - ((big - small) * (length - 16)) / 28
  return length > LONG_TITLE ? base * 0.92 : base
}

/** The offset of the second impression of a title, in millimetres. */
export const doubledTitleOffsetMm = (title: string): number =>
  [...title].length > LONG_TITLE ? RISO_TOKENS.longOffsetMm : RISO_TOKENS.offsetMm

/**
 * The level a grey (0 to 1) is printed at, as the mock-up's tone filter has it: a shadow is the solid blue and a highlight
 * stops at 92 % of the paper (so no highlight is bare paper), with a gamma of 0.95, or 0.65 for a night photograph whose
 * shadows would otherwise all be ink. (The first reading, 8 to 92 % with a gamma of 0.7, printed washed-out photographs.)
 */
export const toneLevel = (grey: number, night: boolean): number =>
  0.92 * Math.pow(Math.min(1, Math.max(0, grey)), night ? 0.65 : 0.95)

/** A photograph whose mean grey (0 to 1) is under this is a night photograph. */
export const NIGHT_MEAN = 0.35

/**
 * A disc beside a photograph, in the page's points: its diameter from the shorter side of what it accompanies and its
 * centre just past the bottom right corner, so about a third of it lies on the print and the rest on the paper.
 */
export const discOf = (box: {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}): { readonly cx: number; readonly cy: number; readonly r: number } => {
  const d = 0.42 * Math.min(box.w, box.h)
  return { cx: box.x + box.w + 0.13 * d, cy: box.y + box.h + 0.13 * d, r: d / 2 }
}
