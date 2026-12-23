import { describe, expect, it } from 'vitest'
import { asMissionId, type PhotoId } from '../shared/ids'
import type { BookInput } from './bookInput'
import { composeBook } from './bookPlan'
import { pageCountOf } from './bookTemplates'
import { COUNTS, makePhoto, OPTIONS } from './testing/bookFixtures'

const A = asMissionId('a')
const B = asMissionId('b')

const input = (answersA: number, answersB: number, extra = 20): BookInput => {
  const photos = [
    ...Array.from({ length: extra }, (_, i) => makePhoto({ minute: i })),
    ...Array.from({ length: answersA }, (_, i) => makePhoto({ minute: 30 + i, missionId: A })),
    ...Array.from({ length: answersB }, (_, i) => makePhoto({ minute: 60 + i, missionId: B })),
  ]
  return {
    photos,
    messages: [],
    counts: { ...COUNTS, photos: photos.length },
    missions: [
      { id: A, createdAt: new Date(1) },
      { id: B, createdAt: new Date(2) },
    ],
  }
}
const on = { ...OPTIONS, missions: true }
const templates = (plan: ReturnType<typeof composeBook>): string[] =>
  plan.pages.map((p) => p.template)

describe('the missions chapter of a plan (spec 49, D3)', () => {
  it('makes no page of it unless the host asked: the option absent is the book as it was', () => {
    const album = input(4, 4)
    const plan = composeBook(album, OPTIONS)
    expect(templates(plan)).not.toContain('missionOpen')
    expect(plan.missionChapters).toBeUndefined()
    expect(composeBook(album, { ...OPTIONS, missions: false }).pages).toEqual(plan.pages)
  })

  it('puts one opening and one sheet per answered mission, in the order they were made', () => {
    const plan = composeBook(input(4, 5), on)
    const pairs = plan.pages.filter(
      (p) => p.template === 'missionOpen' || p.template === 'missionSheet',
    )
    expect(pairs.map((p) => `${p.template}:${p.missionId}`)).toEqual([
      'missionOpen:a',
      'missionSheet:a',
      'missionOpen:b',
      'missionSheet:b',
    ])
    expect(pairs[0]!.slots).toHaveLength(1)
    // Four answers: one on the opening, three on the sheet that faces it (spec 53, P13).
    expect(pairs[1]!.slots).toHaveLength(3)
    expect(plan.missionChapters!.map((chapter) => chapter.answers)).toEqual([4, 5])
  })

  it('comes after the last chapter and before the favourites, the guest book and the thanks', () => {
    const photos = input(3, 0).photos.map((photo, i) =>
      i % 2 === 0 ? { ...photo, reactions: 5 } : photo,
    )
    const plan = composeBook({ ...input(3, 0), photos }, { ...on, includeGuestbook: false })
    const list = templates(plan)
    const open = list.indexOf('missionOpen')
    expect(open).toBeGreaterThan(list.lastIndexOf('chapter'))
    expect(list.indexOf('favourites')).toBeGreaterThan(open + 1)
    expect(list.indexOf('thanks')).toBeGreaterThan(open + 1)
  })

  it('opens each pair on an even page and keeps the total even', () => {
    for (let extra = 1; extra <= 9; extra += 1) {
      const plan = composeBook(input(3, 3, extra), on)
      for (const chapter of plan.missionChapters ?? []) expect(chapter.firstPage % 2).toBe(0)
      expect(pageCountOf(plan.pages) % 2).toBe(0)
      const at = plan.pages.findIndex((p) => p.template === 'missionOpen')
      expect(plan.missionChapters![0]!.firstPage).toBe(pageCountOf(plan.pages.slice(0, at)) + 1)
    }
  })

  it('leaves the mission the host took out, and the one with too few answers', () => {
    expect(templates(composeBook(input(2, 4), on)).filter((t) => t === 'missionOpen')).toHaveLength(
      1,
    )
    const plan = composeBook(input(4, 4), on, { hiddenMissions: [A] })
    expect(plan.missionChapters!.map((chapter) => chapter.missionId)).toEqual([B])
  })

  it('counts a photograph the host took out of the book as no answer', () => {
    const base = input(3, 0)
    const taken = base.photos.find((photo) => photo.missionId === A)!.id
    const plan = composeBook(base, on, { excludePhotos: [taken as PhotoId] })
    expect(templates(plan)).not.toContain('missionOpen')
  })

  it('does not count the copies of a mission sheet as photographs of the evening', () => {
    const album = input(4, 4)
    const withMissions = composeBook(album, on)
    const without = composeBook(album, OPTIONS)
    expect(withMissions.selectedCount).toBe(without.selectedCount)
    expect(withMissions.photographers).toEqual(without.photographers)
  })

  it('does not depend on the order the photographs arrive in', () => {
    const a = input(5, 5)
    const shuffled = { ...a, photos: [...a.photos].reverse(), missions: [...a.missions!].reverse() }
    expect(composeBook(shuffled, on)).toEqual(composeBook(a, on))
  })
})
