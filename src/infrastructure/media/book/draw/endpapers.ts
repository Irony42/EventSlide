import { MOSAIC_SIDE, mosaicCells, type Endpapers } from '../../../../domain/book/bookEndpapers'
import type { PhotoId } from '../../../../domain/shared/ids'
import { usedFocal } from '../../../../domain/book/bookFocal'
import { pixelsFor, prepareCover, type Prepared } from '../bookImages'
import { MM, TRIM_PT, origin, type DrawContext } from './context'
import { sharedImage } from './images'

/**
 * Spec 49, PR 3: the endpapers. One face of the folded sheet each: a flat colour (or the tracing paper, the film, the newsprint
 * dots of the style), a marbled paper generated from the book's seed, or a mosaic of the book's own photographs. The renderer
 * decides nothing: `input.endpapers` says which, what colours and which photographs; the preview reads the same value.
 */

/** What the mosaic needs apart from the photographs' bytes: the small thumbnails, and each tile cut square once per file. */
export interface EndpaperAssets {
  readonly thumbs: ReadonlyMap<PhotoId, Uint8Array>
  readonly tiles: Map<string, Prepared>
}

const SCREEN = { dpi: 150, quality: 82 } as const
const PRINT = { dpi: 300, quality: 90 } as const
/** The paper left between two tiles, in millimetres. */
const GAP_MM = 0.3

const drawFlat = (ctx: DrawContext, endpapers: Endpapers, size: number): void => {
  const { doc } = ctx
  const { ground, texture, mark } = endpapers.flat
  doc.rect(0, 0, size, size).fill(ground)
  const pad = origin(ctx)
  if (texture === 'folds') {
    // The creases of the tracing paper: two across, one down.
    doc.save()
    doc.lineWidth(0.3 * MM)
    for (const at of [70, 140]) doc.moveTo(0, pad + at * MM).lineTo(size, pad + at * MM).stroke(mark)
    doc.moveTo(pad + 105 * MM, 0).lineTo(pad + 105 * MM, size).stroke(mark)
    doc.restore()
  }
  if (texture === 'dots') {
    // A newsprint screen: dots on a 1.6 mm grid, one path.
    const step = 1.6 * MM
    doc.save()
    for (let y = step / 2; y < size; y += step) {
      for (let x = step / 2; x < size; x += step) doc.circle(x, y, 0.38 * MM)
    }
    doc.fill(mark)
    doc.restore()
  }
}

/** The three motifs of the marbled paper, in millimetres of a 21 mm cell. */
const drawMotif = (ctx: DrawContext, endpapers: Endpapers): void => {
  const { doc } = ctx
  const { paper, accent } = ctx.input.colours
  const ink = endpapers.ink
  if (endpapers.variant === 0) {
    doc.path('M10.5 3 15 10.5 10.5 18 6 10.5Z').fill(accent)
    for (const [x, y] of [[0, 0], [21, 0], [0, 21], [21, 21]] as const) doc.circle(x, y, 2).fill(ink)
    doc.lineWidth(0.8).path('M10.5 8.5v4M8.5 10.5h4').stroke(paper)
  } else if (endpapers.variant === 1) {
    doc.circle(10.5, 10.5, 5).fill(accent)
    doc.circle(10.5, 10.5, 2).fill(paper)
    doc.lineWidth(1.1).path('M0 0l3 3M21 0l-3 3M0 21l3-3M21 21l-3-3').stroke(ink)
  } else {
    doc.lineWidth(2).path('M2 10.5c4-6 8-6 8.5 0s4.5 6 8.5 0').stroke(accent)
    doc.lineWidth(0.9).path('M2 17c4-3 8-3 8.5 0s4.5 3 8.5 0').stroke(ink)
    doc.circle(10.5, 3, 1.2).fill(ink)
  }
}

const drawPattern = (ctx: DrawContext, endpapers: Endpapers, size: number): void => {
  const { doc } = ctx
  doc.rect(0, 0, size, size).fill(ctx.input.colours.paper)
  const pad = origin(ctx)
  doc.save()
  doc.rect(0, 0, size, size).clip()
  // The pattern starts at the cut's corner; the bleed shows the cells that run past it.
  const cells = Math.ceil(size / (21 * MM)) + 1
  for (let row = -1; row < cells; row += 1) {
    for (let column = -1; column < cells; column += 1) {
      doc.save()
      doc.translate(pad + column * 21 * MM, pad + row * 21 * MM)
      doc.scale(MM)
      drawMotif(ctx, endpapers)
      doc.restore()
    }
  }
  doc.restore()
}

const tileFor = async (ctx: DrawContext, assets: EndpaperAssets, id: PhotoId, tileMm: number): Promise<Prepared | null> => {
  const spec = ctx.mode === 'print' ? PRINT : SCREEN
  const key = `${ctx.mode}|${id}`
  let tile = assets.tiles.get(key)
  if (tile === undefined) {
    const bytes = assets.thumbs.get(id)
    if (bytes === undefined) return null
    const side = pixelsFor(tileMm, spec.dpi)
    // The same point as the page it is printed on (spec 53, P2).
    const focal = usedFocal(ctx.input.host?.focal[id], ctx.input.autoFocal?.[id], false)
    tile = await prepareCover(bytes, side, side, spec.quality, focal)
    assets.tiles.set(key, tile)
  }
  return tile
}

const drawMosaic = async (ctx: DrawContext, endpapers: Endpapers, size: number, leaf: number): Promise<void> => {
  const { doc } = ctx
  doc.rect(0, 0, size, size).fill(ctx.input.colours.paper)
  const assets = ctx.endpaper
  if (assets === undefined) return
  const cells = mosaicCells(endpapers.tiles.length, endpapers.seed, leaf)
  // 21 columns across the sheet (the bleed included): the tiles of the print version are a little larger.
  const cell = size / MOSAIC_SIDE
  const gap = GAP_MM * MM
  for (const [at, index] of cells.entries()) {
    const id = endpapers.tiles[index]
    if (id === undefined) continue
    const tile = await tileFor(ctx, assets, id, (cell - gap) / MM)
    if (tile === null) continue
    const x = (at % MOSAIC_SIDE) * cell + gap / 2
    const y = Math.floor(at / MOSAIC_SIDE) * cell + gap / 2
    doc.image(sharedImage(doc, `tile|${ctx.mode}|${id}`, tile.jpeg) as never, x, y, {
      width: cell - gap,
      height: cell - gap,
    })
  }
}

/** One face of an endpaper sheet; `leaf` is 0 and 1 at the front, 2 and 3 at the back. */
export const drawEndpaper = async (ctx: DrawContext, leaf: number): Promise<void> => {
  const endpapers = ctx.input.endpapers
  if (endpapers === undefined || endpapers === null) return
  const size = TRIM_PT + 2 * origin(ctx)
  if (endpapers.kind === 'colour') drawFlat(ctx, endpapers, size)
  else if (endpapers.kind === 'pattern') drawPattern(ctx, endpapers, size)
  else await drawMosaic(ctx, endpapers, size, leaf)
}
