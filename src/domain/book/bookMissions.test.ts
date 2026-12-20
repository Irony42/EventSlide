import { describe, expect, it } from 'vitest'
import { asMissionId } from '../shared/ids'
import {
  MISSION_MAX_CHAPTERS,
  MISSION_MAX_SHEET,
  MISSION_MIN_ANSWERS,
  missionCells,
  pairOf,
  selectMissionPairs,
} from './bookMissions'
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

  it('opens on the most loved answer, then the oldest, and shows the sheet in arrival order', () => {
    const photos = answers(A, 5, (i) => (i === 3 ? 4 : i === 1 ? 4 : 0))
    const [pair] = selectMissionPairs(photos, [made(A, 1)], new Set())
    expect(pair!.head).toBe(photos[1]!.id)
    expect(pair!.answers).toEqual(photos.map((photo) => photo.id))
  })

  it('keeps the twelve most loved of thirteen answers and counts all of them', () => {
    const photos = answers(A, MISSION_MAX_SHEET + 1, (i) => (i === 0 ? 0 : 1))
    const pair = pairOf(A, photos)!
    expect(pair.total).toBe(MISSION_MAX_SHEET + 1)
    expect(pair.answers).toHaveLength(MISSION_MAX_SHEET)
    // The one nobody loved is the one left out.
    expect(pair.answers).not.toContain(photos[0]!.id)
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
