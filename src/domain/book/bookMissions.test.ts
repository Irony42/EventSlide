import { describe, expect, it } from 'vitest'
import { asMissionId } from '../shared/ids'
import {
  MISSION_MAX_CHAPTERS,
  MISSION_MAX_SHEET,
  MISSION_MIN_ANSWERS,
  MISSION_HEAD_SHAPES,
  MISSION_OPEN,
  missionCells,
  missionHeadSlot,
  pairOf,
  selectMissionPairs,
} from './bookMissions'
import { FOLIO_CLEAR_Y } from './bookFolio'
import { makePhoto } from './testing/bookFixtures'

const A = asMissionId('a')
const B = asMissionId('b')
const answers = (mission: typeof A, count: number, hearts = (_i: number) => 0) =>
  Array.from({ length: count }, (_, i) =>
    makePhoto({ missionId: mission, minute: i, reactions: hearts(i) }),
  )
const made = (id: typeof A, at: number) => ({ id, createdAt: new Date(at) })

describe('which missions have a pair of pages', () => {
  it('needs three published answers: two make no pair, three make one', () => {
    const photos = [...answers(A, MISSION_MIN_ANSWERS - 1), ...answers(B, MISSION_MIN_ANSWERS)]
    const pairs = selectMissionPairs(photos, [made(A, 1), made(B, 2)], new Set())
    expect(pairs.map((pair) => pair.missionId)).toEqual([B])
  })

  it('takes the missions in the order they were made, six at most', () => {
    const ids = Array.from({ length: 7 }, (_, i) => asMissionId(`m${i}`))
    const photos = ids.flatMap((id) => answers(id, 3))
    // Made in reverse of their ids: the creation date decides, not the id nor the order of the list.
    const missions = ids.map((id, i) => made(id, 100 - i))
    const pairs = selectMissionPairs(photos, missions, new Set())
    expect(pairs).toHaveLength(MISSION_MAX_CHAPTERS)
    expect(MISSION_MAX_CHAPTERS).toBe(6)
    expect(pairs.map((pair) => pair.missionId)).toEqual([...ids].reverse().slice(0, 6))
  })

  it('leaves out a mission the host took out, and a photograph that answers no listed mission', () => {
    const photos = [...answers(A, 3), ...answers(B, 3)]
    expect(
      selectMissionPairs(photos, [made(A, 1), made(B, 2)], new Set([A])).map((p) => p.missionId),
    ).toEqual([B])
    expect(selectMissionPairs(photos, [made(B, 2)], new Set())).toHaveLength(1)
  })

  it('opens on the most loved answer, then the oldest, and shows the others in arrival order', () => {
    const photos = answers(A, 5, (i) => (i === 3 ? 4 : i === 1 ? 4 : 0))
    const [pair] = selectMissionPairs(photos, [made(A, 1)], new Set())
    expect(pair!.head).toBe(photos[1]!.id)
    expect(pair!.answers).toEqual([0, 2, 3, 4].map((i) => photos[i]!.id))
    expect(pair!.total).toBe(5)
  })

  it('does not print the opening’s photograph again on the sheet that faces it, from four answers', () => {
    const pair = pairOf(A, answers(A, 4))!
    expect(pair.answers).toHaveLength(3)
    expect(pair.answers).not.toContain(pair.head)
  })

  it('keeps the opening’s photograph on the sheet when only two would be left', () => {
    const pair = pairOf(A, answers(A, 3))!
    expect(pair.answers).toHaveLength(3)
    expect(pair.answers).toContain(pair.head)
  })

  it('shows the twelve most loved of the other answers and counts all of them', () => {
    const photos = answers(A, MISSION_MAX_SHEET + 2, (i) => (i === 0 ? 0 : 1))
    const pair = pairOf(A, photos)!
    expect(pair.total).toBe(MISSION_MAX_SHEET + 2)
    expect(pair.answers).toHaveLength(MISSION_MAX_SHEET)
    // The one nobody loved is the one left out.
    expect(pair.answers).not.toContain(photos[0]!.id)
  })
})

describe('the box of the photograph that opens a mission', () => {
  const shapeOf = (aspect: number): number => {
    const box = missionHeadSlot(aspect)
    return box.w / box.h
  }

  it.each([2 / 3, 3 / 4, 1, 4 / 3, 3 / 2])('has the photograph’s own shape (%f)', (aspect) => {
    expect(shapeOf(aspect)).toBeCloseTo(aspect, 6)
  })

  it('stops at the tallest and the widest shapes', () => {
    expect(shapeOf(0.3)).toBeCloseTo(MISSION_HEAD_SHAPES.tallest, 6)
    expect(shapeOf(3)).toBeCloseTo(MISSION_HEAD_SHAPES.widest, 6)
  })

  it.each([0.3, 2 / 3, 1, 3 / 2, 3])(
    'fills the room one way, centred, under the count and above the page number (%f)',
    (aspect) => {
      const room = MISSION_OPEN.photo
      const box = missionHeadSlot(aspect)
      expect(Math.max(box.w / room.w, box.h / room.h)).toBeCloseTo(1, 6)
      expect(box.x + box.w / 2).toBeCloseTo(50, 6)
      expect(box.y).toBeGreaterThanOrEqual(MISSION_OPEN.count.y + MISSION_OPEN.count.h)
      expect(box.y + box.h).toBeLessThanOrEqual(FOLIO_CLEAR_Y)
    },
  )

  it('is the whole room when no photograph is known', () => {
    expect(missionHeadSlot(null)).toEqual({ ...MISSION_OPEN.photo, role: 'hero' })
  })
})

describe('the cells of a sheet', () => {
  it('has as many cells as answers, for one to twelve', () => {
    for (let count = 1; count <= MISSION_MAX_SHEET; count += 1) {
      expect(missionCells(count)).toHaveLength(count)
    }
  })

  it('gives three answers one large cell and two small ones', () => {
    const [big, ...small] = missionCells(3)
    expect(big!.role).toBe('hero')
    expect(small.every((cell) => cell.w < big!.w)).toBe(true)
  })
})
