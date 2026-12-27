import type { MissionId, PhotoId } from '../shared/ids'
import { byArrival, type BookPhoto } from './bookInput'
import type { TemplateSlot, TemplateText } from './bookTemplates'

/**
 * Spec 49, D3: a double page for each mission the guests answered. The rule (which missions, which answers) and the
 * geometry (where the photographs and the words go, in percent of the cut page) are here, so that the plan, the PDF, the
 * preview and the editor all read one thing. Pure: ids and numbers, never a guest's words.
 */

/** A mission has a pair of pages from this many published answers in the book. */
export const MISSION_MIN_ANSWERS = 3
/** At most this many missions have a pair, in the order they were made. */
export const MISSION_MAX_CHAPTERS = 6
/** The sheet shows at most this many answers, the most loved first; the opening says how many more there are. */
export const MISSION_MAX_SHEET = 12

/** What `composeBook` knows of a mission: its id and when it was made (its prompt is read when the pages are drawn). */
export interface BookMission {
  readonly id: MissionId
  readonly createdAt: Date
  /** Its prompt carries letters the book cannot print. */
  readonly promptLosesLetters?: boolean
}

/** A mission that has its pair: the photograph of its opening, the answers of its sheet, and how many there were in all. */
export interface MissionPair {
  readonly missionId: MissionId
  /** The most loved answer (then the oldest). */
  readonly head: PhotoId
  /** The answers of the sheet, in arrival order: without the head, unless the sheet would then hold too few. */
  readonly answers: readonly PhotoId[]
  /** Every published answer of the book, shown or not. */
  readonly total: number
}

interface Answer {
  readonly id: PhotoId
  readonly reactions: number
  readonly createdAt: Date
}

/** Most loved first, then the oldest, then the id: a total order. */
const byLove = (a: Answer, b: Answer): number => b.reactions - a.reactions || byArrival(a, b)

/** The pair a mission makes of `answers`, or `null` when it has too few. */
export const pairOf = (missionId: MissionId, answers: readonly Answer[]): MissionPair | null => {
  if (answers.length < MISSION_MIN_ANSWERS) return null
  const [head, ...rest] = [...answers].sort(byLove)
  // Spec 53, P13: the two pages face each other, so the photograph of the opening is not repeated on the sheet. A sheet of
  // two would be no sheet: then it keeps all three.
  const sheet = rest.length >= MISSION_MIN_ANSWERS ? rest : [head!, ...rest]
  return {
    missionId,
    head: head!.id,
    answers: sheet
      .slice(0, MISSION_MAX_SHEET)
      .sort(byArrival)
      .map((answer) => answer.id),
    total: answers.length,
  }
}

/**
 * The missions of a book, in the order they were made (then by id): those with `MISSION_MIN_ANSWERS` published answers
 * among `photos`, up to `MISSION_MAX_CHAPTERS`, without the ones the host took out.
 */
export const selectMissionPairs = (
  photos: readonly BookPhoto[],
  missions: readonly BookMission[],
  hidden: ReadonlySet<MissionId>,
): MissionPair[] => {
  const answers = new Map<MissionId, BookPhoto[]>()
  for (const photo of photos) {
    if (photo.missionId === null) continue
    answers.set(photo.missionId, [...(answers.get(photo.missionId) ?? []), photo])
  }
  return [...missions]
    .sort(byArrival)
    .filter((mission) => !hidden.has(mission.id))
    .flatMap((mission) => {
      const pair = pairOf(mission.id, answers.get(mission.id) ?? [])
      return pair === null ? [] : [pair]
    })
    .slice(0, MISSION_MAX_CHAPTERS)
}

// ------------------------------------------------------------------------------------------------ geometry --

/**
 * The opening: a small label, the prompt (the guests' words, any length up to 60), the count, and the room of the head
 * photograph, in which its box takes its shape (`missionHeadSlot`).
 */
export const MISSION_OPEN = {
  kicker: { x: 15, y: 8, w: 70, h: 4 },
  prompt: { x: 12, y: 13, w: 76, h: 18 },
  count: { x: 15, y: 33, w: 70, h: 4 },
  photo: { x: 12, y: 40, w: 76, h: 51 },
} as const satisfies Record<string, TemplateText>

/** The shapes (width over height) a head box follows: past them a photograph is cropped, or mounted with air, as elsewhere. */
export const MISSION_HEAD_SHAPES = { tallest: 9 / 16, widest: 16 / 9 } as const

/** The sheet: a title strip (the label, then the prompt on one or two lines) over the grid of the answers. */
export const MISSION_SHEET = {
  kicker: { x: 8, y: 6, w: 84, h: 3.4 },
  prompt: { x: 8, y: 10.5, w: 84, h: 11 },
  others: { x: 8, y: 22.5, w: 84, h: 3.2 },
  grid: { x: 8, y: 28, w: 84, h: 64 },
} as const satisfies Record<string, TemplateText>

/** The gap between two cells, in percent of the page. */
const GAP = 2

/** How many cells a row holds, row by row, for `count` answers. Three has its own shape (see `missionCells`). */
const ROWS: Readonly<Record<number, readonly number[]>> = {
  1: [1],
  2: [2],
  4: [2, 2],
  5: [2, 3],
  6: [3, 3],
  7: [3, 4],
  8: [4, 4],
  9: [3, 3, 3],
  10: [3, 3, 4],
  11: [3, 4, 4],
  12: [4, 4, 4],
}

/** The cells of a sheet of `count` answers (1 to 12), in percent of the cut page, left to right then top to bottom. */
export const missionCells = (count: number): readonly TemplateSlot[] => {
  const { x, y, w, h } = MISSION_SHEET.grid
  if (count === 3) {
    // One large cell on the left, two stacked on the right.
    const left = (w - GAP) * 0.6
    const right = w - GAP - left
    const half = (h - GAP) / 2
    return [
      { x, y, w: left, h, role: 'hero' },
      { x: x + left + GAP, y, w: right, h: half, role: 'photo' },
      { x: x + left + GAP, y: y + half + GAP, w: right, h: half, role: 'photo' },
    ]
  }
  const rows = ROWS[Math.min(Math.max(count, 1), MISSION_MAX_SHEET)]!
  const rowH = (h - GAP * (rows.length - 1)) / rows.length
  return rows.flatMap((cells, row) => {
    const cellW = (w - GAP * (cells - 1)) / cells
    return Array.from({ length: cells }, (_, column): TemplateSlot => ({
      x: x + column * (cellW + GAP),
      y: y + row * (rowH + GAP),
      w: cellW,
      h: rowH,
      role: 'photo',
    }))
  })
}

/**
 * The head photograph of an opening, as a slot (spec 53, P13): the largest box of the photograph's own shape (`aspect`,
 * width over height) that holds in the room, centred. The page is square, so percents compare. `null` (no photograph
 * known, an estimate): the whole room.
 */
export const missionHeadSlot = (aspect: number | null): TemplateSlot => {
  const room = MISSION_OPEN.photo
  if (aspect === null) return { ...room, role: 'hero' }
  const shape = Math.min(Math.max(aspect, MISSION_HEAD_SHAPES.tallest), MISSION_HEAD_SHAPES.widest)
  const w = Math.min(room.w, room.h * shape)
  const h = w / shape
  return { x: room.x + (room.w - w) / 2, y: room.y + (room.h - h) / 2, w, h, role: 'hero' }
}
