/**
 * The table objects of spec 52 and the collections that dress them: which faces exist, their size
 * on the A4 sheet, how big the QR is on each and the least a text may shrink to. Pure: no React, no
 * DOM, so a test states each rule.
 *
 * Every face is drawn by a collection (`features/admin/table/Table<Name>.tsx`) in `cqw` of its own
 * width; what is here is the physical side of it, in millimetres. To add a collection, write its
 * component and add one line to {@link TABLE_COLLECTIONS}.
 */

/** The four things a host puts on a table. */
export const TABLE_OBJECTS = ['defis', 'cartes', 'menu', 'places'] as const
export type TableObject = (typeof TABLE_OBJECTS)[number]

/** What the rail's « Objet » entry offers: the four objects, and all of them at once. */
export const TABLE_SCREEN_OBJECTS = ['service', ...TABLE_OBJECTS] as const
export type TableScreenObject = (typeof TABLE_SCREEN_OBJECTS)[number]

export const isTableScreenObject = (value: unknown): value is TableScreenObject =>
  TABLE_SCREEN_OBJECTS.some((object) => object === value)

export const DEFAULT_TABLE_OBJECT: TableScreenObject = 'service'

/** The sheet of the photo challenges: a table sheet (A6, four to a page) or an A5 (two). */
export const DEFIS_FORMATS = ['a6', 'a5'] as const
export type DefisFormat = (typeof DEFIS_FORMATS)[number]
export const DEFAULT_DEFIS_FORMAT: DefisFormat = 'a6'
export const isDefisFormat = (value: unknown): value is DefisFormat =>
  DEFIS_FORMATS.some((format) => format === value)

/**
 * What the challenges are drawn on: the host's A6 or A5, or the object a collection imposes (the
 * Hôtel's door hanger, the Jeux's goose board). Every sheet function takes this, so a collection
 * with its own object is planned, measured and checked like any other.
 */
export type DefisFace = DefisFormat | 'door' | 'board'

/** The face the challenges take in a collection: its own object, else the host's choice. */
export const defisFaceOf = (collection: TableCollection, format: DefisFormat): DefisFace =>
  collection === 'hotel' ? 'door' : collection === 'jeux' ? 'board' : format

/** Past this many challenges the A6 gets crowded: the screen suggests the A5 (never imposes it). */
export const DEFIS_A5_SUGGESTED_ABOVE = 8

/** A4 in millimetres. */
export const A4_MM = { width: 210, height: 297 } as const

export interface TableFaceSpec {
  /** The face's size in millimetres, unfolded for a tent. */
  readonly widthMm: number
  readonly heightMm: number
  /** Faces on one A4. */
  readonly perSheet: number
  /** The sheet is turned landscape for this object. */
  readonly landscape: boolean
  /** The QR's side, quiet zone included, as a share of the face's width. */
  readonly qrShare: number
}

/**
 * The faces, by object. The shares are what the designs draw (`.qr` in their stylesheets) and the
 * tests hold each at 0.6 mm per module for a link of 37 characters, in level M, without a logo.
 */
const SPECS = {
  defisA6: { widthMm: 105, heightMm: 148, perSheet: 4, landscape: false, qrShare: 0.29 },
  defisA5: { widthMm: 148, heightMm: 210, perSheet: 2, landscape: true, qrShare: 0.29 },
  // The Hôtel's door hanger: 95 x 200, three on an A4 landscape (spec 52 §4).
  defisDoor: { widthMm: 95, heightMm: 200, perSheet: 3, landscape: true, qrShare: 0.28 },
  // The Jeux's goose board: 287 x 200, one on an A4 landscape, 5 mm of edge.
  defisBoard: { widthMm: 287, heightMm: 200, perSheet: 1, landscape: true, qrShare: 0.185 },
  cartes: { widthMm: 63, heightMm: 88, perSheet: 9, landscape: false, qrShare: 0.36 },
  menu: { widthMm: 95, heightMm: 200, perSheet: 3, landscape: true, qrShare: 0.27 },
  places: { widthMm: 90, heightMm: 90, perSheet: 6, landscape: false, qrShare: 0.33 },
} as const satisfies Record<string, TableFaceSpec>

export const tableFaceOf = (
  object: TableObject,
  defisFormat: DefisFace = DEFAULT_DEFIS_FORMAT,
): TableFaceSpec => {
  if (object === 'defis') {
    if (defisFormat === 'door') return SPECS.defisDoor
    if (defisFormat === 'board') return SPECS.defisBoard
    return defisFormat === 'a5' ? SPECS.defisA5 : SPECS.defisA6
  }
  return SPECS[object]
}

/** 6.5 pt: the least a printed text is drawn at, whatever the object (spec 52 §6.2). */
export const TABLE_FLOOR_MM = 2.3

/** The text floor of an object in `cqw` of its face: the same millimetres on every face. */
export const tableFloorCqw = (
  object: TableObject,
  defisFormat: DefisFace = DEFAULT_DEFIS_FORMAT,
): number => (TABLE_FLOOR_MM / tableFaceOf(object, defisFormat).widthMm) * 100

/** Smallest printed module a phone reads reliably; the same number as `printKit.MIN_MODULE_MM`. */
export const TABLE_MIN_MODULE_MM = 0.6

/** The QR's side on an object, in millimetres. */
export const tableQrMm = (
  object: TableObject,
  defisFormat: DefisFace = DEFAULT_DEFIS_FORMAT,
): number => {
  const face = tableFaceOf(object, defisFormat)
  return face.widthMm * face.qrShare
}

/**
 * The link is long enough that the code would print under the readable module size on this object.
 * `totalModules` is the rendered QR's own count, quiet zone included.
 */
export const isTableQrTooSmall = (
  object: TableObject,
  totalModules: number,
  defisFormat: DefisFace = DEFAULT_DEFIS_FORMAT,
): boolean => tableQrMm(object, defisFormat) / totalModules < TABLE_MIN_MODULE_MM

/** The objects whose QR is too small for this link: what the long-link notice names. */
export const tableObjectsWithSmallQr = (
  totalModules: number,
  defisFormat: DefisFace = DEFAULT_DEFIS_FORMAT,
): readonly TableObject[] =>
  TABLE_OBJECTS.filter((object) => isTableQrTooSmall(object, totalModules, defisFormat))

/** Modules of a version 3 code (the link of a `/join/<6>` page) with its quiet zone, in level M. */
export const REFERENCE_LINK_MODULES = 37

/**
 * The objects in the order the full service prints them (the portrait pages first, then the menu): the
 * order the paper comes off the printer.
 */
export const SERVICE_ORDER_OBJECTS: readonly TableObject[] = ['defis', 'cartes', 'places', 'menu']

/** The most name cards printed at once: 50 sheets. Beyond, the panel offers batches. */
export const PLACES_PER_PRINT_MAX = 300

/** The batches of a list of this length: « 1 à 300 », « 301 à 600 »… as inclusive 1-based ranges. */
export const placeBatchesOf = (
  count: number,
): readonly { readonly from: number; readonly to: number }[] => {
  const batches: { from: number; to: number }[] = []
  for (let from = 1; from <= count; from += PLACES_PER_PRINT_MAX) {
    batches.push({ from, to: Math.min(count, from + PLACES_PER_PRINT_MAX - 1) })
  }
  return batches
}

/** The collections, in the order the rail shows them. Each later one is one line here. */
export const TABLE_COLLECTIONS = [
  'essentiel',
  'bistrot',
  'ligne',
  'marche',
  'hotel',
  'jeux',
] as const
export type TableCollection = (typeof TABLE_COLLECTIONS)[number]
export const DEFAULT_TABLE_COLLECTION: TableCollection = 'essentiel'
export const isTableCollection = (value: unknown): value is TableCollection =>
  TABLE_COLLECTIONS.some((collection) => collection === value)

/** The colour a collection draws in when the host picks none (`#rrggbb`), and the order of its look. */
export const TABLE_COLLECTION_COLOURS: Readonly<Record<TableCollection, string>> = {
  essentiel: '#5b3fc4',
  bistrot: '#b0272b',
  ligne: '#e2ad00',
  marche: '#bf3a2b',
  hotel: '#7a1f33',
  jeux: '#c4161c',
}

/** The most a text of a table object may hold. */
export const TABLE_TEXT_LIMITS = {
  /** The longest name an event may have: it prints whole, shrunk to its box. */
  title: 80,
  mission: 60,
  missions: 12,
  name: 60,
  companion: 40,
  table: 18,
} as const

/**
 * The ink laid on a colour: black over a light one, white over a dark one, by the colour's relative
 * luminance (WCAG), switching where both reach about 4.5 : 1.
 */
export const onColourOf = (hex: string): '#141414' | '#ffffff' => {
  const found = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex)
  if (found === null) return '#ffffff'
  const [r, g, b] = [found[1], found[2], found[3]].map((part) => {
    const c = parseInt(part as string, 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return luminance > 0.42 ? '#141414' : '#ffffff'
}
