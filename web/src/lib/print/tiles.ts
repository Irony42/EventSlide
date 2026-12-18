/**
 * The three tile blocks of Carreau (spec 46 §5.2): a block is 2 x 2 cement tiles on a 200 x 200
 * canvas, drawn by hand in the mock-up (`tileBlock`) and kept here as data, so the SVG is rendered
 * by React and the rules (at most three colours a tile, never a shape off the canvas) are tested.
 *
 * `one` is the event's colour (faience), `two` the sienna, `three` the verdigris, `paper` the
 * tile's own paper. The grout is drawn over the block by {@link GROUT}.
 */

export const CARREAU_MOTIFS = ['marguerite', 'losange', 'croix'] as const
export type CarreauMotif = (typeof CARREAU_MOTIFS)[number]
export const DEFAULT_CARREAU_MOTIF: CarreauMotif = 'marguerite'
export const isCarreauMotif = (value: unknown): value is CarreauMotif =>
  typeof value === 'string' && (CARREAU_MOTIFS as readonly string[]).includes(value)

/** Full border (two tiles wide) or thin (one tile, the lighter ink). */
export const CARREAU_BORDERS = ['full', 'thin'] as const
export type CarreauBorder = (typeof CARREAU_BORDERS)[number]
export const DEFAULT_CARREAU_BORDER: CarreauBorder = 'full'
export const isCarreauBorder = (value: unknown): value is CarreauBorder =>
  typeof value === 'string' && (CARREAU_BORDERS as readonly string[]).includes(value)

export type TileFill = 'one' | 'two' | 'three' | 'paper'

export type TileShape =
  | {
      readonly tag: 'rect'
      readonly fill: TileFill
      readonly x: number
      readonly y: number
      readonly w: number
      readonly h: number
    }
  | {
      readonly tag: 'ellipse'
      readonly fill: TileFill
      readonly cx: number
      readonly cy: number
      readonly rx: number
      readonly ry: number
      readonly rotate: number
    }
  | {
      readonly tag: 'circle'
      readonly fill: TileFill
      readonly cx: number
      readonly cy: number
      readonly r: number
    }
  | { readonly tag: 'path'; readonly fill: TileFill; readonly d: string }

/** The block's canvas, and the joint lines drawn over it. */
export const BLOCK_SIZE = 200
export const GROUT = 'M0 0H200V200H0Z M100 0V200M0 100H200'

const diamond = (x: number, y: number, r: number): string =>
  `M${x - r} ${y}L${x} ${y - r}L${x + r} ${y}L${x} ${y + r}Z`

const rect = (fill: TileFill, x: number, y: number, w: number, h: number): TileShape => ({
  tag: 'rect',
  fill,
  x,
  y,
  w,
  h,
})

const daisy = (): TileShape[] => {
  const shapes: TileShape[] = [rect('one', 0, 0, 200, 200)]
  for (let k = 0; k < 8; k++) {
    shapes.push({ tag: 'ellipse', fill: 'paper', cx: 100, cy: 48, rx: 13, ry: 27, rotate: k * 45 })
  }
  shapes.push({ tag: 'circle', fill: 'two', cx: 100, cy: 100, r: 19 })
  for (const [x, y] of [
    [0, 0],
    [200, 0],
    [0, 200],
    [200, 200],
  ] as const) {
    shapes.push({ tag: 'path', fill: 'paper', d: diamond(x, y, 34) })
  }
  return shapes
}

/** The four tiles of a block: `[x, y, accent]`, the accent ones in the event's colour. */
const QUARTERS = [
  [0, 0, true],
  [100, 0, false],
  [0, 100, false],
  [100, 100, true],
] as const

const lozenge = (): TileShape[] =>
  QUARTERS.flatMap(([x, y, accent]): TileShape[] => [
    rect(accent ? 'one' : 'three', x, y, 100, 100),
    { tag: 'path', fill: 'paper', d: diamond(x + 50, y + 50, 42) },
    { tag: 'path', fill: accent ? 'two' : 'one', d: diamond(x + 50, y + 50, 20) },
  ])

const cross = (): TileShape[] =>
  QUARTERS.flatMap(([x, y, accent]): TileShape[] => {
    if (accent) {
      return [
        rect('paper', x, y, 100, 100),
        rect('one', x + 37, y + 9, 26, 82),
        rect('one', x + 9, y + 37, 82, 26),
        rect('two', x + 37, y + 37, 26, 26),
      ]
    }
    return [
      rect('one', x, y, 100, 100),
      ...(
        [
          [8, 8],
          [64, 8],
          [8, 64],
          [64, 64],
        ] as const
      ).map(([dx, dy]) => rect('paper', x + dx, y + dy, 28, 28)),
      { tag: 'path', fill: 'three', d: diamond(x + 50, y + 50, 17) } satisfies TileShape,
    ]
  })

export const tileBlock = (motif: CarreauMotif): readonly TileShape[] =>
  motif === 'marguerite' ? daisy() : motif === 'losange' ? lozenge() : cross()

/** The colours one tile of a block uses: a tile never has more than three. */
export const coloursOf = (shapes: readonly TileShape[]): ReadonlySet<TileFill> =>
  new Set(shapes.map((shape) => shape.fill))
