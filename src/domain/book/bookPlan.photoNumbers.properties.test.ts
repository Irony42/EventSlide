import { describe, expect, it } from 'vitest'
import { byArrival, type BookInput } from './bookInput'
import type { BookOptionsV2 } from './bookOptionsV2'
import { composeBook } from './bookPlan'
import { COUNTS, OPTIONS, generateAlbum, seeded } from './testing/bookFixtures'

/** Spec 46, 7.0: `photoNumbers` ranks input.photos, `selectionNumbers` ranks what the selection kept. */

const SEEDS = Array.from({ length: 60 }, (_, i) => i + 1)

const caseOf = (seed: number) => {
  const { photos, messages } = generateAlbum(seed)
  const best = seeded(seed)() < 0.7
  const options: BookOptionsV2 = {
    ...OPTIONS,
    selection: best ? { kind: 'best', target: 60 } : { kind: 'all' },
  }
  const input: BookInput = { photos, messages, counts: { ...COUNTS, messages: messages.length } }
  return { seed, input, options, plan: composeBook(input, options) }
}

const cases = SEEDS.map(caseOf)

const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i + 1)

describe('photoNumbers', () => {
  it('is the arrival rank of every photograph of the input, continuous from 1, ties broken by id', () => {
    for (const { seed, input, plan } of cases) {
      const ids = Object.keys(plan.photoNumbers)
      expect(ids.sort(), `seed ${seed}`).toEqual(input.photos.map((p) => p.id).sort())
      expect(
        Object.values(plan.photoNumbers).sort((a, b) => a - b),
        `seed ${seed}`,
      ).toEqual(range(input.photos.length))
      const inOrder = [...input.photos].sort(byArrival).map((p) => plan.photoNumbers[p.id])
      expect(inOrder, `seed ${seed}`).toEqual(range(input.photos.length))
    }
  })

  it('does not depend on the order the photographs arrive in the input', () => {
    for (const { seed, input, options, plan } of cases.slice(0, 20)) {
      const random = seeded(seed)
      const shuffled = [...input.photos].sort(() => random() - 0.5)

      expect(
        composeBook({ ...input, photos: shuffled }, options).photoNumbers,
        `seed ${seed}`,
      ).toEqual(plan.photoNumbers)
    }
  })

  it('renumbers when a photograph is gone: the ones after it move up by one, the ones before stay', () => {
    for (const { seed, input, options, plan } of cases.slice(0, 20)) {
      const sorted = [...input.photos].sort(byArrival)
      const removed = sorted[Math.floor(sorted.length / 3)]!
      const fewer = composeBook(
        { ...input, photos: input.photos.filter((p) => p.id !== removed.id) },
        options,
      )

      expect(
        Object.values(fewer.photoNumbers).sort((a, b) => a - b),
        `seed ${seed}`,
      ).toEqual(range(input.photos.length - 1))
      expect(fewer.photoNumbers[removed.id], `seed ${seed}`).toBeUndefined()
      const at = plan.photoNumbers[removed.id]!
      for (const photo of sorted) {
        if (photo.id === removed.id) continue
        const before = plan.photoNumbers[photo.id]!
        expect(fewer.photoNumbers[photo.id], `seed ${seed} ${photo.id}`).toBe(
          before > at ? before - 1 : before,
        )
      }
    }
  })

  it('keeps the number of a photograph the selection left out, so the retained ones show a hole', () => {
    const trimmed = cases.filter(({ input, plan }) => plan.selectedCount < input.photos.length)
    expect(trimmed.length).toBeGreaterThan(10)
    for (const { seed, plan } of trimmed) {
      const kept = Object.keys(plan.selectionNumbers)
      const holes = kept
        .map((id) => plan.photoNumbers[id]!)
        .sort((a, b) => a - b)
        .some((n, i, all) => i > 0 && n !== all[i - 1]! + 1)

      expect(holes, `seed ${seed}`).toBe(true)
      expect(Object.keys(plan.photoNumbers).length, `seed ${seed}`).toBeGreaterThan(kept.length)
    }
  })
})

describe('selectionNumbers', () => {
  it('ranks the retained photographs from 1 with no hole, in the order of photoNumbers', () => {
    for (const { seed, plan } of cases) {
      const ids = Object.keys(plan.selectionNumbers)

      expect(ids.length, `seed ${seed}`).toBe(plan.selectedCount)
      expect(
        Object.values(plan.selectionNumbers).sort((a, b) => a - b),
        `seed ${seed}`,
      ).toEqual(range(plan.selectedCount))
      const byNumber = [...ids].sort((a, b) => plan.photoNumbers[a]! - plan.photoNumbers[b]!)
      expect(
        byNumber.map((id) => plan.selectionNumbers[id]),
        `seed ${seed}`,
      ).toEqual(range(plan.selectedCount))
    }
  })

  it('is photoNumbers itself when the selection keeps everything', () => {
    const all = cases.filter(({ input, plan }) => plan.selectedCount === input.photos.length)
    expect(all.length).toBeGreaterThan(5)
    for (const { seed, plan } of all)
      expect(plan.selectionNumbers, `seed ${seed}`).toEqual(plan.photoNumbers)
  })

  it('names only photographs that are on a page of the book', () => {
    for (const { seed, plan } of cases) {
      const onPages = new Set(plan.pages.flatMap((p) => p.slots.map((s) => s.photoId as string)))
      for (const id of Object.keys(plan.selectionNumbers))
        expect(onPages.has(id), `seed ${seed} ${id}`).toBe(true)
    }
  })
})
