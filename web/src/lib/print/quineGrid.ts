/**
 * The bingo card of the Quine design (spec 46 §5.1): real numbers drawn from the evening's join
 * code, so the same code always prints the same card. Pure and deterministic, no `Math.random`.
 *
 * The card is 7 rows by 6 columns. Column `k` draws in the slice `[15k + 1 ; 15k + 15]`, distinct
 * values sorted from top to bottom. The 3 x 3 cells at the centre-left are the QR's square and hold
 * `null`; the cell `[3][0]` is the free one and holds `0`.
 */

export const QUINE_ROWS = 7
export const QUINE_COLUMNS = 6

/** A number, `0` for the free cell, `null` where the QR sits. */
export type QuineCell = number | null
export type QuineGrid = readonly (readonly QuineCell[])[]

/** First column, first row and size of the QR's square (0-based), in cells. */
export const QUINE_QR_AREA = { column: 1, row: 2, size: 3 } as const
/** The free cell, on the left edge, beside the QR's square. */
export const QUINE_FREE = { row: 3, column: 0 } as const

/** The seed's hash: xmur3, turning a string into a stream of 32-bit numbers. */
const xmur = (text: string): (() => number) => {
  let h = 1779033703 ^ text.length
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 3432918353)
    h = (h << 13) | (h >>> 19)
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507)
    h = Math.imul(h ^ (h >>> 13), 3266489909)
    return (h ^= h >>> 16) >>> 0
  }
}

/** mulberry32: a small generator, one float in [0, 1) per call. */
const mulberry32 = (seed: number): (() => number) => {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const rngOf = (seed: string): (() => number) => mulberry32(xmur(seed)())

const inQrArea = (row: number, column: number): boolean =>
  column >= QUINE_QR_AREA.column &&
  column < QUINE_QR_AREA.column + QUINE_QR_AREA.size &&
  row >= QUINE_QR_AREA.row &&
  row < QUINE_QR_AREA.row + QUINE_QR_AREA.size

/** The card of an evening: seeded by its join code, so one code is one card. */
export const quineGrid = (code: string): QuineGrid => {
  const random = rngOf(`quine:${code}`)
  const grid: QuineCell[][] = Array.from({ length: QUINE_ROWS }, () =>
    Array<QuineCell>(QUINE_COLUMNS).fill(null),
  )
  for (let column = 0; column < QUINE_COLUMNS; column++) {
    const rows: number[] = []
    for (let row = 0; row < QUINE_ROWS; row++) {
      if (!inQrArea(row, column) && !(row === QUINE_FREE.row && column === QUINE_FREE.column)) {
        rows.push(row)
      }
    }
    const pool = Array.from({ length: 15 }, (_, index) => column * 15 + 1 + index)
    for (let index = pool.length - 1; index > 0; index--) {
      const swap = Math.floor(random() * (index + 1))
      const kept = pool[index] as number
      pool[index] = pool[swap] as number
      pool[swap] = kept
    }
    const picked = pool.slice(0, rows.length).sort((a, b) => a - b)
    rows.forEach((row, index) => {
      ;(grid[row] as QuineCell[])[column] = picked[index] as number
    })
  }
  ;(grid[QUINE_FREE.row] as QuineCell[])[QUINE_FREE.column] = 0
  return grid
}

/** Tokens on the card: ten at least, of which the whole last row (the one the strike runs along). */
export const QUINE_TOKENS = 10
/** The row the strike-through crosses: the last one of the six that carry numbers. */
export const QUINE_STRIKE_ROW = 6

/**
 * Which cells carry a token, as `"row,column"` keys: the whole last row, then cells drawn from the
 * code until there are ten. A token never sits on the free cell or on the QR's square.
 */
export const quineMarks = (code: string, grid: QuineGrid): ReadonlySet<string> => {
  const random = rngOf(`jetons:${code}`)
  const marks = new Set<string>()
  for (let column = 0; column < QUINE_COLUMNS; column++) marks.add(`${QUINE_STRIKE_ROW},${column}`)
  let guard = 0
  while (marks.size < QUINE_TOKENS && guard++ < 200) {
    const row = Math.floor(random() * 6)
    const column = Math.floor(random() * 6)
    const cell = grid[row]?.[column]
    if (cell !== undefined && cell !== null && cell > 0) marks.add(`${row},${column}`)
  }
  return marks
}
