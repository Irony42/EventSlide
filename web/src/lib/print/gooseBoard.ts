/**
 * The goose board of the Jeux collection (spec 52 §4, pure): 14 squares in a ring, a start, twelve
 * squares and a finish. The host's challenges take the twelve squares in order; the squares left over
 * are the game's own (goose, bridge, well), spread evenly between the challenges.
 */
export const BOARD_MIDDLE_SQUARES = 12
export const BOARD_SQUARES = BOARD_MIDDLE_SQUARES + 2

export type GooseFiller = 'goose' | 'bridge' | 'well'

export type BoardSquare =
  | { readonly kind: 'start' }
  | { readonly kind: 'end' }
  /** `index` is the challenge's place in the host's list; `number` the square's (1 to 12). */
  | { readonly kind: 'mission'; readonly number: number; readonly index: number }
  | { readonly kind: 'filler'; readonly number: number; readonly filler: GooseFiller }

/** The game's squares, in the order they are dealt out. */
const FILLERS: readonly GooseFiller[] = ['goose', 'bridge', 'goose', 'well']

/**
 * Where the board's squares sit on a 6 x 3 grid (row, column, 0-based), in play order: the bottom
 * row from the start to the right, up the right edge, the top row back to the left, down to the start.
 * The middle of the grid is the title and the code.
 */
export const BOARD_PATH: readonly (readonly [number, number])[] = [
  [2, 0],
  [2, 1],
  [2, 2],
  [2, 3],
  [2, 4],
  [2, 5],
  [1, 5],
  [0, 5],
  [0, 4],
  [0, 3],
  [0, 2],
  [0, 1],
  [0, 0],
  [1, 0],
]

/**
 * The 14 squares for this many challenges (more than twelve are not drawn: the host's list never
 * holds more). A game square sits at `floor((f + 1/2) * 12 / fillers)`: with at least one square per
 * step the positions are distinct, and the gaps between them differ by one at most.
 */
export const gooseBoardOf = (missionCount: number): readonly BoardSquare[] => {
  const missions = Math.max(0, Math.min(BOARD_MIDDLE_SQUARES, Math.floor(missionCount)))
  const fillers = BOARD_MIDDLE_SQUARES - missions
  const fillerAt = new Set(
    Array.from({ length: fillers }, (_, f) =>
      Math.floor(((f + 0.5) * BOARD_MIDDLE_SQUARES) / fillers),
    ),
  )
  const squares: BoardSquare[] = [{ kind: 'start' }]
  let nextMission = 0
  let nextFiller = 0
  for (let at = 0; at < BOARD_MIDDLE_SQUARES; at += 1) {
    const number = at + 1
    if (fillerAt.has(at)) {
      squares.push({ kind: 'filler', number, filler: FILLERS[nextFiller % FILLERS.length]! })
      nextFiller += 1
    } else {
      squares.push({ kind: 'mission', number, index: nextMission })
      nextMission += 1
    }
  }
  squares.push({ kind: 'end' })
  return squares
}
