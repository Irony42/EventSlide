import { accentPalette } from '../events/eventTheme'
import { legibleAccent, oklchToHex } from './bookColours'
import type { BookStyle } from './bookOptionsV2'

/**
 * A style is data (spec 26, 4.7): the renderer reads it and decides nothing. The accent is not
 * here: it comes from the event's theme, see `resolveBookColours`.
 */
export interface BookStyleDef {
  readonly id: BookStyle
  readonly paper: string
  readonly ink: string
  readonly titleFont: string
  readonly bodyFont: string
  /** The family a guest's text falls back to when the style's own face lacks a glyph. */
  readonly fallbackFont: 'Noto Sans' | 'Noto Serif'
  /** Margin around photographs, in percent of the page. */
  readonly photoMarginPct: number
  /** May a photograph run to the edge of the page (full, wide)? */
  readonly fullBleed: boolean
  /** May a chapter open on a double-page photograph? */
  readonly wide: boolean
  /** Spec 53, P12: does a chapter's star photograph take a whole page to the edge, and the book one double page? */
  readonly heroPages: boolean
  /** How a photograph is mounted on the page: `polaroid` is a frame tilted by the hash of the photograph's id. */
  readonly mount: BookMount
  /** What the sheet is: `kraft` is the paper tile laid over the colour of the page. */
  readonly paperKind: BookPaperKind
  /**
   * How the `full` template is laid: `page` runs the photograph to the cut, `single` is a `single`
   * (inset, never cropped, its caption beneath), `inset` a square hero inset by 8 %.
   */
  readonly fullTemplate: BookFullTemplate
  /** What the front cover is built from: `photoFull` runs the cover photograph to the edge under the title. */
  readonly cover: BookCover
  /** Speaks louder: bigger numbers and titles, upper-case kickers. */
  readonly loud: boolean
  /** The pill of hearts on a hero photograph. */
  readonly heartsBadge: boolean
  /** The host's mission as an upper-case kicker under a photograph that has no caption. */
  readonly missionOverlay: boolean
  /** How a caption is written: `plain` in the body face, `gel` in the handwriting face of a gel pen on black paper. */
  readonly captionStyle: BookCaptionStyle
  /** How a chapter opens: `centered` on the page, `glassine` on a sheet of tracing paper laid in the album. */
  readonly chapterOpener: BookChapterOpener
  /** The closing page is the tally of a collection ("Collection complete n / n") rather than a list of names. */
  readonly completionPage: boolean
  /**
   * The only style set in columns (La Gazette): the guest book flows in two columns of one box, and the text of a
   * chapter opener in three, with pdfkit's own `columns`.
   */
  readonly columns: boolean
  /** The last page is the masthead's `ours` (who made the number), not a list of thanks. */
  readonly ours: boolean
  /**
   * The smallest size, in points at 21 cm, of the text of a story page (stats labels, dates, subtitles,
   * contents entries, thanks, closing notes). A handwriting face reads smaller at the same size: Caveat
   * has a small x-height, so Souvenir asks for 11, the others for 9.
   */
  readonly minBodySize: number
}

export type BookMount =
  'none' | 'polaroid' | 'corners' | 'frame' | 'whiteFrame' | 'sticker' | 'duotone'
export type BookPaperKind =
  'plain' | 'kraft' | 'darkMatte' | 'barytaMatte' | 'newsprint' | 'coatedMatte' | 'uncoated'
export type BookCaptionStyle = 'plain' | 'gel' | 'frameNo' | 'byline' | 'stickerNo'
export type BookChapterOpener =
  | 'centered'
  | 'glassine'
  | 'contact'
  | 'bandeau'
  | 'series'
  | 'flat'
  // Spec 49: choices the host may make, drawn from PR 2 on (until then they draw as `centered`).
  | 'hour'
  | 'tab'
export type BookFullTemplate = 'page' | 'single' | 'inset'
export type BookCover =
  | 'plain'
  | 'photoFull'
  | 'cloth'
  | 'roll'
  | 'masthead'
  | 'flatColour'
  | 'duotone'
  // Spec 49: choices the host may make, drawn from PR 2 on (until then they draw as `plain`).
  | 'typeBig'
  | 'cahier'

export const BOOK_STYLE_DEFS: Readonly<Record<BookStyle, BookStyleDef>> = {
  classique: {
    id: 'classique',
    paper: '#f8f5ef',
    ink: '#2b2622',
    titleFont: 'Cormorant Garamond',
    bodyFont: 'Cormorant Garamond',
    fallbackFont: 'Noto Serif',
    photoMarginPct: 10,
    fullBleed: false,
    wide: false,
    heroPages: true,
    mount: 'none',
    paperKind: 'plain',
    fullTemplate: 'single',
    cover: 'plain',
    loud: false,
    heartsBadge: false,
    missionOverlay: false,
    captionStyle: 'plain',
    chapterOpener: 'centered',
    completionPage: false,
    columns: false,
    ours: false,
    minBodySize: 9,
  },
  magazine: {
    id: 'magazine',
    paper: '#ffffff',
    ink: '#111111',
    titleFont: 'Fraunces',
    bodyFont: 'Inter',
    fallbackFont: 'Noto Sans',
    photoMarginPct: 8,
    fullBleed: true,
    wide: true,
    heroPages: false,
    mount: 'none',
    paperKind: 'plain',
    fullTemplate: 'page',
    cover: 'photoFull',
    loud: true,
    heartsBadge: true,
    missionOverlay: true,
    captionStyle: 'plain',
    chapterOpener: 'centered',
    completionPage: false,
    columns: false,
    ours: false,
    minBodySize: 9,
  },
  souvenir: {
    id: 'souvenir',
    paper: '#d8c3a0',
    ink: '#3a2c1d',
    titleFont: 'Caveat',
    bodyFont: 'Caveat',
    fallbackFont: 'Noto Sans',
    photoMarginPct: 8,
    fullBleed: false,
    wide: true,
    heroPages: false,
    mount: 'polaroid',
    paperKind: 'kraft',
    fullTemplate: 'inset',
    cover: 'plain',
    loud: false,
    heartsBadge: false,
    missionOverlay: false,
    captionStyle: 'plain',
    chapterOpener: 'centered',
    completionPage: false,
    columns: false,
    ours: false,
    minBodySize: 11,
  },
  noir: {
    id: 'noir',
    paper: '#16151a',
    ink: '#f2efe6',
    titleFont: 'Libre Caslon Display',
    bodyFont: 'Libre Caslon Text',
    fallbackFont: 'Noto Serif',
    photoMarginPct: 11,
    fullBleed: false,
    wide: false,
    heroPages: true,
    mount: 'corners',
    paperKind: 'darkMatte',
    fullTemplate: 'single',
    cover: 'cloth',
    loud: false,
    heartsBadge: false,
    missionOverlay: false,
    captionStyle: 'gel',
    chapterOpener: 'glassine',
    completionPage: false,
    columns: false,
    ours: false,
    // Light ink on black wants 11 pt, but Libre Caslon Text is wide: at 11 pt a 500-character message overflows its box (drawBook.styles.test).
    minBodySize: 10.5,
  },
  planche: {
    id: 'planche',
    paper: '#f1f0ec',
    ink: '#121212',
    titleFont: 'Archivo Narrow',
    bodyFont: 'Archivo Narrow',
    fallbackFont: 'Noto Sans',
    photoMarginPct: 7,
    fullBleed: false,
    wide: true,
    heroPages: false,
    mount: 'frame',
    paperKind: 'barytaMatte',
    fullTemplate: 'single',
    cover: 'roll',
    loud: false,
    heartsBadge: false,
    missionOverlay: false,
    captionStyle: 'frameNo',
    chapterOpener: 'contact',
    completionPage: false,
    columns: false,
    ours: false,
    minBodySize: 9,
  },
  gazette: {
    id: 'gazette',
    paper: '#e6e5de',
    ink: '#1b1b1a',
    titleFont: 'Playfair Display',
    bodyFont: 'Source Serif 4',
    fallbackFont: 'Noto Serif',
    photoMarginPct: 6,
    fullBleed: false,
    // Spec 46 7.3 says `wide` oui; a double-page photograph cannot be mounted in a white frame, so the issue has none.
    wide: false,
    heroPages: false,
    mount: 'whiteFrame',
    paperKind: 'newsprint',
    fullTemplate: 'single',
    cover: 'masthead',
    loud: false,
    heartsBadge: false,
    missionOverlay: false,
    captionStyle: 'byline',
    chapterOpener: 'bandeau',
    completionPage: false,
    columns: true,
    ours: true,
    minBodySize: 9,
  },
  collection: {
    id: 'collection',
    paper: '#e8ecf1',
    ink: '#14213d',
    titleFont: 'Barlow Condensed',
    bodyFont: 'Barlow',
    fallbackFont: 'Noto Sans',
    photoMarginPct: 6,
    fullBleed: false,
    wide: false,
    heroPages: false,
    mount: 'sticker',
    paperKind: 'coatedMatte',
    fullTemplate: 'single',
    cover: 'flatColour',
    loud: false,
    heartsBadge: false,
    missionOverlay: false,
    captionStyle: 'stickerNo',
    chapterOpener: 'series',
    completionPage: true,
    columns: false,
    ours: false,
    minBodySize: 9,
  },
  riso: {
    id: 'riso',
    paper: '#efeee8',
    ink: '#2f4bb8',
    titleFont: 'Bricolage Grotesque',
    bodyFont: 'Bricolage Grotesque',
    fallbackFont: 'Noto Sans',
    photoMarginPct: 7,
    fullBleed: true,
    wide: true,
    heroPages: false,
    mount: 'duotone',
    paperKind: 'uncoated',
    fullTemplate: 'page',
    cover: 'duotone',
    loud: false,
    heartsBadge: false,
    missionOverlay: false,
    captionStyle: 'plain',
    chapterOpener: 'flat',
    completionPage: false,
    columns: false,
    ours: false,
    minBodySize: 9,
  },
}

/**
 * The fixed tokens of Album noir that are not the paper and the ink (spec 46, 7.1): the photograph
 * corners, the gilt of the cover (flat, never foil), the quieter ink of the credit lines, and the
 * tracing paper laid between the chapters with the ink it is read in.
 */
export const NOIR_TOKENS = {
  corner: '#d8cfba',
  gilt: '#b99a5b',
  soft: '#c9c5b8',
  cloth: '#16151a',
  glass: '#dcd9d0',
  glassInk: '#16151a',
  glassSoft: '#3d3b38',
  /** The white hairline round a photograph on its corners, in millimetres. */
  mountLine: 0.4,
} as const

/** Planche-contact (spec 46, 7.2): the film, the amber of a frame number, the grey of a rule. The pencil is the event's colour. */
export const PLANCHE_TOKENS = {
  film: '#121212',
  /** The strip between the frames of a contact sheet and the roll of its cover. */
  strip: '#1e1e1e',
  amber: '#e0891f',
  grey: '#9a9a96',
  /** The caption grey that reads on the baryta paper at 4.5:1. */
  soft: '#4a4a47',
  /** The sprocket holes of a roll, as cut in the paper. */
  hole: '#efeee8',
  /** The side of a frame's thumbnail on a contact sheet, in millimetres. */
  frameWidth: 25,
  frameHeight: 25 * (2 / 3),
  /** Most views a sheet holds (6 by 6). */
  views: 36,
  /** Most pencil circles on a sheet. */
  circles: 6,
} as const

/**
 * La Gazette (spec 46, 7.3): the newsprint, the typographic black, the grey of a halftone, the white of a frame. The red of
 * the front page is the event's colour (the band of a section, with the ink the palette gives it).
 */
export const GAZETTE_TOKENS = {
  frame: '#f3f2ec',
  grey: '#b9b8b0',
  /** The photograph's white frame, in millimetres, and the hairline round it. */
  frameWidth: 1.6,
  frameLine: 0.3,
  /** The gutter between two columns, in millimetres (spec: 4), and the rule down it. */
  gutter: 4,
  columnRule: 0.25,
  /** The three rules of a masthead: heavy over light, in millimetres. */
  ruleHeavy: 0.9,
  ruleLight: 0.3,
} as const

/** Collection (spec 46, 7.4): the navy and the yellow of the stickers, the cases still to fill. */
export const COLLECTION_TOKENS = {
  navy: '#14213d',
  empty: '#d0d7e0',
  yellow: '#ffd23f',
  sticker: '#ffffff',
  silver: '#b4bdca',
  /** The tilt of a sticker, at most, in degrees. */
  tilt: 1.2,
  /** Cells on a page of stickers. */
  cells: 6,
} as const

export interface BookColours {
  readonly paper: string
  readonly ink: string
  /** The light tone: rules, tape, badges. */
  readonly accent: string
  /** The accent as text on this paper: at least 4.5:1. */
  readonly accentText: string
  readonly accentStrong: string
  readonly accentInk: string
  /** The accent as text on the tracing paper of Album noir (darkened to 4.5:1); read only by styles that open on it. */
  readonly accentOnGlass: string
  /** The accent as text on the black of a film (Planche-contact's roll cover); read only by styles that have one. */
  readonly accentOnFilm: string
}

/** The style's colours with the theme's accent as the browser would compute it, in sRGB hex. */
export const resolveBookColours = (style: BookStyle, accentHue: number): BookColours => {
  const palette = accentPalette(accentHue)
  const def = BOOK_STYLE_DEFS[style]
  return {
    paper: def.paper,
    ink: def.ink,
    accent: oklchToHex(palette.accent),
    accentText: legibleAccent(accentHue, def.paper, palette.accent.c),
    accentStrong: oklchToHex(palette.strong),
    accentInk: oklchToHex(palette.ink),
    accentOnGlass: legibleAccent(accentHue, NOIR_TOKENS.glass, palette.accent.c),
    accentOnFilm: legibleAccent(accentHue, PLANCHE_TOKENS.film, palette.accent.c),
  }
}

/**
 * The tilt of a polaroid, in degrees from -4 to +4, from a hash of the photograph's id (FNV-1a):
 * the same photograph is always tilted the same way, and no clock or random number is involved.
 */
export const polaroidRotation = (photoId: string): number => {
  let hash = 0x811c9dc5
  for (let i = 0; i < photoId.length; i += 1) {
    hash ^= photoId.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return (hash % 801) / 100 - 4
}

/**
 * The height a Polaroid's slot keeps so that the lower corner of its tilted card stays above `floor` (spec 53, P6:
 * the folio's line). One unit for every measure. A card with room to spare in its slot only moves up; one that fills
 * it gets smaller from its foot.
 */
export const tiltedSlotHeight = (
  slot: { readonly h: number },
  frame: { readonly y: number; readonly w: number; readonly h: number },
  degrees: number,
  floor: number,
): number => {
  const tilt = (Math.abs(degrees) * Math.PI) / 180
  const corner = frame.y + (frame.h * (1 + Math.cos(tilt)) + frame.w * Math.sin(tilt)) / 2
  const over = corner - floor
  if (over <= 0) return slot.h
  return slot.h - over - Math.min(over, Math.max(0, slot.h - frame.h) / 2)
}
