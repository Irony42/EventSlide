import { describe, expect, it } from 'vitest'
import { BOOK_STYLES } from './bookOptionsV2'
import { bookPhotoOf, createDraft, emptyEdits, factsOf, idOf, withPageIds } from './bookDraft'
import { composeBook } from './bookPlan'
import { draftViolations, repaginate } from './bookEditPlan'
import { COUNTS, OPTIONS } from './testing/bookFixtures'
import { draftCase } from './testing/draftFixtures'

describe('withPageIds', () => {
  it('names every page p1, p2... in order and says which number comes next', () => {
    const { draft } = draftCase(1)
    const ids = draft.plan.pages.map(idOf)
    expect(ids[0]).toBe('p1')
    expect(new Set(ids).size).toBe(ids.length)
    expect(draft.pageSeq).toBe(ids.length + 1)
  })

  it('keeps the id a page already has and numbers from where it is told', () => {
    const plan = composeBook({ photos: [], messages: [], counts: COUNTS }, OPTIONS)
    const first = withPageIds(
      { ...plan, pages: [{ ...plan.pages[0]!, id: 'dedication' }, ...plan.pages.slice(1)] },
      10,
    )
    expect(first.plan.pages.map(idOf)).toEqual(['dedication', 'p10', 'p11', 'p12'])
    expect(first.pageSeq).toBe(13)
  })

  it('does not change composeBook: a plan composed has no page id', () => {
    const plan = composeBook({ photos: [], messages: [], counts: COUNTS }, OPTIONS)
    expect(plan.pages.every((page) => page.id === undefined)).toBe(true)
    expect(idOf(plan.pages[0]!)).toBe('')
  })
})

describe('createDraft and factsOf', () => {
  it('starts with no edit, revision 1, and the album as facts', () => {
    const { draft, input, facts } = draftCase(2)
    expect(draft.edits).toEqual(emptyEdits())
    expect(draft.revision).toBe(1)
    expect(draft.composedAt).toEqual(new Date(0))
    expect(facts.photos.size).toBe(input.photos.length)
    const photo = input.photos[0]
    if (photo !== undefined)
      expect(bookPhotoOf(photo.id, facts.photos.get(photo.id)!)).toMatchObject({
        width: photo.width,
        hasCaption: false,
      })
  })

  it.each(BOOK_STYLES)(
    'a plan composed in %s passes the invariants, and repaginate leaves it as it is',
    (style) => {
      for (const seed of [1, 2, 3, 4, 5, 6]) {
        const { draft, facts } = draftCase(seed, style)
        expect(draftViolations(draft, facts)).toEqual([])
        expect(
          repaginate(draft.plan.pages, { next: 10_000 }, draft.plan.chapters.length >= 2),
        ).toEqual(draft.plan.pages)
      }
    },
  )
})

it('createDraft does not copy a guest word', () => {
  const { draft } = draftCase(3)
  expect(JSON.stringify(draft)).not.toMatch(/"caption"|"mode"/)
  expect(factsOf({ photos: [], messages: [], counts: COUNTS }).photos.size).toBe(0)
  expect(
    createDraft({ photos: [], messages: [], counts: COUNTS }, OPTIONS, new Date(1)).revision,
  ).toBe(1)
})
