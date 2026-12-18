import { describe, expect, it } from 'vitest'
import {
  QUINE_COLUMNS,
  QUINE_FREE,
  QUINE_QR_AREA,
  QUINE_ROWS,
  QUINE_STRIKE_ROW,
  QUINE_TOKENS,
  quineGrid,
  quineMarks,
} from './quineGrid'

const CODES = ['K7M2QX', 'H7K2QM', 'ABC123', 'ZZZZZZ', '000000', 'a']

describe('the Quine card', () => {
  it.each(CODES)('is the same card for the same code (%s)', (code) => {
    expect(quineGrid(code)).toEqual(quineGrid(code))
    const grid = quineGrid(code)
    expect(quineMarks(code, grid)).toEqual(quineMarks(code, grid))
  })

  it('is another card for another code', () => {
    expect(quineGrid('K7M2QX')).not.toEqual(quineGrid('K7M2QY'))
    expect(quineGrid('K7M2QX')).not.toEqual(quineGrid('H7K2QM'))
  })

  it.each(CODES)('draws column k in the slice [15k+1 ; 15k+15], sorted, no repeat (%s)', (code) => {
    const grid = quineGrid(code)
    expect(grid).toHaveLength(QUINE_ROWS)
    for (let column = 0; column < QUINE_COLUMNS; column++) {
      const numbers = grid
        .map((row) => row[column])
        .filter((cell): cell is number => cell !== undefined && cell !== null && cell > 0)
      expect(new Set(numbers).size).toBe(numbers.length)
      for (const number of numbers) {
        expect(number).toBeGreaterThanOrEqual(15 * column + 1)
        expect(number).toBeLessThanOrEqual(15 * column + 15)
      }
      expect(numbers).toEqual([...numbers].sort((a, b) => a - b))
    }
  })

  it.each(CODES)('keeps the 3 x 3 cells of the QR empty, and the free cell free (%s)', (code) => {
    const grid = quineGrid(code)
    for (let row = 0; row < QUINE_ROWS; row++) {
      for (let column = 0; column < QUINE_COLUMNS; column++) {
        const inArea =
          column >= QUINE_QR_AREA.column &&
          column < QUINE_QR_AREA.column + QUINE_QR_AREA.size &&
          row >= QUINE_QR_AREA.row &&
          row < QUINE_QR_AREA.row + QUINE_QR_AREA.size
        const cell = grid[row]?.[column]
        if (inArea) expect(cell).toBeNull()
        else if (row === QUINE_FREE.row && column === QUINE_FREE.column) expect(cell).toBe(0)
        else expect(cell).toBeGreaterThan(0)
      }
    }
    expect(grid[3]?.[0]).toBe(0)
  })

  it.each(CODES)(
    'lays ten tokens, the whole last row among them, never on a free cell (%s)',
    (code) => {
      const grid = quineGrid(code)
      const marks = quineMarks(code, grid)
      expect(marks.size).toBe(QUINE_TOKENS)
      for (let column = 0; column < QUINE_COLUMNS; column++) {
        expect(marks.has(`${QUINE_STRIKE_ROW},${column}`)).toBe(true)
      }
      for (const key of marks) {
        const [row, column] = key.split(',').map(Number) as [number, number]
        expect(grid[row]?.[column]).toBeGreaterThan(0)
      }
    },
  )
})
