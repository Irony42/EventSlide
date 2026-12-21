import { describe, expect, it } from 'vitest'
import { BOARD_PATH, BOARD_SQUARES, gooseBoardOf } from './gooseBoard'

describe('the goose board', () => {
  it('has a start, twelve squares and a finish, for one to twelve challenges', () => {
    for (let missions = 1; missions <= 12; missions += 1) {
      const board = gooseBoardOf(missions)
      expect(board, `${missions}`).toHaveLength(BOARD_SQUARES)
      expect(board[0]).toEqual({ kind: 'start' })
      expect(board[13]).toEqual({ kind: 'end' })
    }
  })

  it('deals the challenges out in order and fills the rest with the game’s squares', () => {
    for (let missions = 0; missions <= 12; missions += 1) {
      const middle = gooseBoardOf(missions).slice(1, 13)
      const indexes = middle.flatMap((square) => (square.kind === 'mission' ? [square.index] : []))
      expect(indexes, `${missions}`).toEqual(Array.from({ length: missions }, (_, i) => i))
      expect(middle.filter((square) => square.kind === 'filler')).toHaveLength(12 - missions)
      middle.forEach((square, at) => {
        expect(square).toMatchObject({ number: at + 1 })
      })
    }
  })

  it('spreads the game’s squares evenly: the gaps differ by one at most', () => {
    for (let missions = 0; missions <= 10; missions += 1) {
      const middle = gooseBoardOf(missions).slice(1, 13)
      const at = middle.flatMap((square, i) => (square.kind === 'filler' ? [i] : []))
      const gaps = at.slice(1).map((position, i) => position - at[i]!)
      if (gaps.length > 0)
        expect(Math.max(...gaps) - Math.min(...gaps), `${missions}`).toBeLessThanOrEqual(1)
    }
  })

  it('cycles goose, bridge, goose, well', () => {
    const fillers = gooseBoardOf(6).flatMap((square) =>
      square.kind === 'filler' ? [square.filler] : [],
    )
    expect(fillers).toEqual(['goose', 'bridge', 'goose', 'well', 'goose', 'bridge'])
  })

  it('draws no more than twelve challenges, and none below zero', () => {
    expect(gooseBoardOf(40)).toEqual(gooseBoardOf(12))
    expect(gooseBoardOf(-3)).toEqual(gooseBoardOf(0))
  })

  it('walks the ring: 14 distinct cells, each next to the one before', () => {
    expect(BOARD_PATH).toHaveLength(BOARD_SQUARES)
    expect(new Set(BOARD_PATH.map(([r, c]) => `${r},${c}`)).size).toBe(BOARD_SQUARES)
    BOARD_PATH.slice(1).forEach(([r, c], i) => {
      const [pr, pc] = BOARD_PATH[i]!
      expect(Math.abs(r - pr) + Math.abs(c - pc)).toBe(1)
    })
  })
})
