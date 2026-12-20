import type { PhotoId } from '../shared/ids'
import type { BookEndpapersChoice } from './bookOptionsV2'
import type { BookStyle } from './bookOptionsV2'
import { mixHex } from './bookRiso'
import type { BookColours } from './bookStyles'

/**
 * Spec 49, PR 3: the endpapers, the pages glued inside the covers (spec 46, 8.3).
 *
 * An endpaper sheet is folded: two faces at the front, two at the back, so **two pages at each end** of the plan. The title
 * stays on a right-hand page, every spread stays a spread and the total stays even: the endpapers move the book by two pages
 * and change nothing else. They belong to the option, never to the host: the editor shows them, and only the settings
 * add or remove them.
 */
export const ENDPAPER_LEAVES = 2

/** The kinds that draw something: `none` has no pages. */
export type EndpaperKind = Exclude<BookEndpapersChoice, 'none'>

/** The pages an end of the book gets: none, or the two faces of the folded sheet. */
export const endpaperLeaves = (
  choice: BookEndpapersChoice | undefined,
): { readonly template: 'endpaper'; readonly slots: readonly [] }[] =>
  endpaperKindOf(choice) === null
    ? []
    : Array.from({ length: ENDPAPER_LEAVES }, () => ({
        template: 'endpaper' as const,
        slots: [] as const,
      }))

export const endpaperKindOf = (choice: BookEndpapersChoice | undefined): EndpaperKind | null =>
  choice === undefined || choice === 'none' ? null : choice

/** The mosaic: 21 × 21 tiles of 10 mm on the 210 mm page. */
export const MOSAIC_SIDE = 21
export const MOSAIC_CELLS = MOSAIC_SIDE * MOSAIC_SIDE
/** The cell of the middle: the cover's photograph goes there. */
const MOSAIC_CENTRE = (MOSAIC_CELLS - 1) / 2

/** The three motifs of the generated marbled paper (a diamond, a ring, a wave), chosen by the book's seed. */
export type DominoVariant = 0 | 1 | 2

/** FNV-1a: a small, stable hash of a text (no platform dependency: the same seed gives the same paper everywhere). */
const hashOf = (text: string): number => {
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

/** mulberry32: a seeded generator, the same sequence for the same seed. */
const generator = (seed: number): (() => number) => {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

const shuffled = <T>(items: readonly T[], seed: string): T[] => {
  const next = generator(hashOf(seed))
  const out = [...items]
  for (let at = out.length - 1; at > 0; at -= 1) {
    const to = Math.floor(next() * (at + 1))
    ;[out[at], out[to]] = [out[to]!, out[at]!]
  }
  return out
}

export interface EndpaperPhoto {
  readonly id: PhotoId
  readonly createdAt: Date
}

/** The flat endpaper: its ground and, for the two styles that print a texture, the colour of its marks. */
export interface EndpaperFlat {
  readonly ground: string
  readonly texture: 'plain' | 'dots' | 'folds'
  readonly mark: string
}

/** What the endpapers are, read by the PDF, the preview and the proof: one value, three drawings. */
export interface Endpapers {
  readonly kind: EndpaperKind
  readonly flat: EndpaperFlat
  readonly variant: DominoVariant
  /** The dominoté's two inks: the accent shapes sit on the paper, these are the small dark ones. */
  readonly ink: string
  /** The mosaic's photographs, each once (at most `MOSAIC_CELLS`), the cover's first. Empty for the other kinds. */
  readonly tiles: readonly PhotoId[]
  /** The seed: the book's own, so that two renders of a book are the same paper. */
  readonly seed: string
}

// The colours the table of the spec gives a flat endpaper where the theme's accent is not the answer.
const CRYSTAL = '#dcd9d0'
const FILM_BLACK = '#121212'
const NEWSPRINT_GREY = '#b9b8b0'
const NEWSPRINT_INK = '#1b1b1a'

/** The flat endpaper of a style: the tracing paper of Album noir, black film, Gazette's grey dots, the theme's accent elsewhere. */
export const flatEndpaperOf = (style: BookStyle, colours: BookColours): EndpaperFlat => {
  if (style === 'noir') {
    return { ground: CRYSTAL, texture: 'folds', mark: mixHex(CRYSTAL, '#16151a', 0.18) }
  }
  if (style === 'planche') return { ground: FILM_BLACK, texture: 'plain', mark: FILM_BLACK }
  if (style === 'gazette') {
    return {
      ground: NEWSPRINT_GREY,
      texture: 'dots',
      mark: mixHex(NEWSPRINT_GREY, NEWSPRINT_INK, 0.45),
    }
  }
  return { ground: colours.accent, texture: 'plain', mark: colours.accent }
}

/** The motif the book's seed gives its marbled paper. */
export const dominoVariantOf = (seed: string): DominoVariant =>
  (hashOf(`domino|${seed}`) % 3) as DominoVariant

/**
 * The photographs of a mosaic: every published photograph of the book, once, at most `MOSAIC_CELLS` of them, in an order
 * the seed decides. The caller gives **the photographs the book may show** (published, not removed by the host): nothing
 * else can reach a page, so an erased guest's photograph is never in a mosaic.
 */
export const mosaicTiles = (
  photos: readonly EndpaperPhoto[],
  seed: string,
  cover: PhotoId | null,
): PhotoId[] => {
  const ordered = [...photos].sort(
    (a, b) =>
      a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  )
  const mixed = shuffled(
    ordered.map((photo) => photo.id),
    `tiles|${seed}`,
  ).slice(0, MOSAIC_CELLS)
  if (cover === null || !ordered.some((photo) => photo.id === cover)) return mixed
  return [cover, ...mixed.filter((id) => id !== cover)].slice(0, MOSAIC_CELLS)
}

/**
 * The 441 cells of one face of a mosaic, each an index into the tiles: the tiles are dealt in a new order for each face, again
 * and again when there are fewer than 441, and the middle cell is the first tile (the cover's photograph).
 */
export const mosaicCells = (tileCount: number, seed: string, leaf: number): number[] => {
  if (tileCount === 0) return []
  const order: number[] = []
  const all = [...Array(tileCount).keys()]
  for (let round = 0; order.length < MOSAIC_CELLS; round += 1) {
    const deal = shuffled(all, `cells|${seed}|${leaf}|${round}`)
    // Two neighbours of one tile on the seam of two deals: swap it away when another tile is there to swap with.
    if (order.length > 0 && deal.length > 1 && deal[0] === order[order.length - 1]) {
      ;[deal[0], deal[1]] = [deal[1]!, deal[0]!]
    }
    order.push(...deal)
  }
  const cells = order.slice(0, MOSAIC_CELLS)
  cells[MOSAIC_CENTRE] = 0
  return cells
}

/**
 * The endpapers a book asked for, `null` when it asked for none. `photos` are the ones the book may show; `cover` the photograph
 * of its cover (it takes the middle of a mosaic).
 */
export const resolveEndpapers = (
  choice: BookEndpapersChoice | undefined,
  style: BookStyle,
  colours: BookColours,
  photos: readonly EndpaperPhoto[],
  seed: string,
  cover: PhotoId | null,
): Endpapers | null => {
  const kind = endpaperKindOf(choice)
  if (kind === null) return null
  return {
    kind,
    flat: flatEndpaperOf(style, colours),
    variant: dominoVariantOf(seed),
    ink: style === 'noir' ? CRYSTAL : colours.ink,
    tiles: kind === 'mosaic' ? mosaicTiles(photos, seed, cover) : [],
    seed,
  }
}
