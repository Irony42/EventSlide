import { describe, expect, it } from 'vitest'
import { idOf, type BookDraft, type BookFacts } from './bookDraft'
import {
  applyBookEdit,
  canonicalJson,
  draftViolations,
  placeHostPages,
  repairDraft,
  type BookEdit,
} from './bookEditPlan'
import { pageCountOf } from './bookTemplates'
import { findCase } from './testing/draftFixtures'

const must = (draft: BookDraft, edit: BookEdit, facts: BookFacts) => {
  const result = applyBookEdit(draft, edit, facts)
  if (!result.ok)
    throw new Error(`refused: ${result.error.code} ${JSON.stringify(result.error.details)}`)
  expect(draftViolations(result.value.draft, facts)).toEqual([])
  return result.value
}
const refused = (draft: BookDraft, edit: BookEdit, facts: BookFacts): string => {
  const result = applyBookEdit(draft, edit, facts)
  if (result.ok) throw new Error(`expected a refusal of ${edit.op}`)
  return result.error.code
}
const shapeOf = (draft: BookDraft): string =>
  canonicalJson({ pages: draft.plan.pages, edits: draft.edits })
const templates = (draft: BookDraft): string[] => draft.plan.pages.map((p) => p.template)
const dedicate: BookEdit = { op: 'setDedication', value: { text: 'Pour vous', signature: 'Léa' } }

describe('the dedication page (4.9)', () => {
  const { draft, facts } = findCase((c) => c.draft.plan.chapters.length >= 3)

  it('is the page after the title, named "dedication", and only exists with a dedication', () => {
    expect(templates(draft)).not.toContain('dedication')
    const done = must(draft, dedicate, facts)
    expect(templates(done.draft).slice(0, 2)).toEqual(['title', 'dedication'])
    expect(idOf(done.draft.plan.pages[1]!)).toBe('dedication')
    const off = must(done.draft, { op: 'setDedication', value: null }, facts)
    expect(templates(off.draft)).not.toContain('dedication')
    expect(shapeOf(off.draft)).toBe(shapeOf(draft))
  })

  it('costs one page when a blank sat before the first opening, two when none did, and keeps the book even', () => {
    const done = must(draft, dedicate, facts).draft
    const blankFirst = (d: BookDraft): boolean => {
      const open = d.plan.pages.findIndex((p) => p.chapter !== undefined)
      return d.plan.pages.slice(0, open).some((p) => p.template === 'blank')
    }
    const before = pageCountOf(draft.plan.pages)
    const after = pageCountOf(done.plan.pages)
    expect(after - before).toBe(blankFirst(draft) ? 1 : 2)
    expect(after % 2).toBe(0)
    // The contents page and the chapters point at the pages they now have.
    const first = done.plan.pages.findIndex((p) => p.chapter === 0)
    expect(done.plan.chapters[0]!.firstPage).toBe(pageCountOf(done.plan.pages.slice(0, first)) + 1)
    // An opening is a left-hand page: an even number.
    expect(done.plan.chapters[0]!.firstPage % 2).toBe(0)
  })

  it('is taken out by deleting the page, and put back by undoing it', () => {
    const done = must(draft, dedicate, facts).draft
    const gone = must(done, { op: 'deletePage', page: 'dedication' }, facts)
    expect(gone.draft.edits.dedication).toBeNull()
    expect(templates(gone.draft)).not.toContain('dedication')
    const back = must(gone.draft, gone.inverse, facts).draft
    expect(shapeOf(back)).toBe(shapeOf(done))
  })

  it('is made again from the entry when a repair meets a draft without its page', () => {
    const done = must(draft, dedicate, facts).draft
    const stripped: BookDraft = {
      ...done,
      plan: { ...done.plan, pages: done.plan.pages.filter((p) => p.template !== 'dedication') },
    }
    expect(draftViolations(stripped, facts)).toContain('dedication')
    expect(templates(repairDraft(stripped, facts)).slice(0, 2)).toEqual(['title', 'dedication'])
  })
})

/** What follows the page of text, a blank put in for the parity aside. */
const nextAfterTextPage = (d: BookDraft): string | undefined => {
  const at = d.plan.pages.findIndex((p) => p.template === 'textPage')
  return d.plan.pages.slice(at + 1).find((p) => p.template !== 'blank')?.template
}

describe('pages of text (4.9)', () => {
  const { draft, facts } = findCase((c) => c.draft.plan.chapters.length >= 3)
  const add = (d: BookDraft, chapter: number | null) =>
    must(d, { op: 'addTextPage', chapter }, facts)

  it('goes at the end of its chapter, before the next opening, and has its entry', () => {
    const done = add(draft, 0).draft
    const entry = done.edits.textPages[0]!
    expect(entry).toMatchObject({ chapter: 0, title: '', text: '' })
    expect(entry.id).toMatch(/^p\d+$/)
    const at = done.plan.pages.findIndex((p) => p.template === 'textPage')
    expect(idOf(done.plan.pages[at]!)).toBe(entry.id)
    const next = done.plan.pages.findIndex((p) => p.chapter === 1)
    expect(at).toBeLessThan(next)
    // Nothing but blanks between it and the next opening.
    expect(done.plan.pages.slice(at + 1, next).every((p) => p.template === 'blank')).toBe(true)
    expect(done.plan.pages.slice(0, at).some((p) => p.chapter === 0)).toBe(true)
  })

  it('goes before the thanks when it has no chapter', () => {
    const done = add(draft, null).draft
    expect(nextAfterTextPage(done)).toBe('thanks')
  })

  it('keeps its pages in the order of their entries, never reuses an id, and undoes cleanly', () => {
    const a = add(draft, 1)
    const b = add(a.draft, 1)
    expect(b.draft.edits.textPages.map((e) => e.id)).toEqual([
      a.draft.edits.textPages[0]!.id,
      expect.stringMatching(/^p\d+$/),
    ])
    expect(new Set(b.draft.edits.textPages.map((e) => e.id)).size).toBe(2)
    expect(b.draft.plan.pages.filter((p) => p.template === 'textPage').map(idOf)).toEqual(
      b.draft.edits.textPages.map((e) => e.id),
    )
    const undone = must(b.draft, b.inverse, facts).draft
    expect(shapeOf(undone)).toBe(shapeOf(a.draft))
    expect(undone.pageSeq).toBeGreaterThanOrEqual(a.draft.pageSeq)
  })

  it('writes its title and text within 60 + 600 characters, and undoes it', () => {
    const made = add(draft, null).draft
    const id = made.edits.textPages[0]!.id
    const set = must(made, { op: 'setTextPage', id, title: 'Le programme', text: 'Un mot' }, facts)
    expect(set.draft.edits.textPages[0]).toMatchObject({ title: 'Le programme', text: 'Un mot' })
    expect(must(set.draft, set.inverse, facts).draft.edits.textPages[0]).toMatchObject({
      title: '',
      text: '',
    })
    const longest = must(
      made,
      { op: 'setTextPage', id, title: 'a'.repeat(60), text: 'b'.repeat(600) },
      facts,
    )
    expect(longest.draft.edits.textPages[0]!.text).toHaveLength(600)
    expect(refused(made, { op: 'setTextPage', id, title: 'a'.repeat(61), text: '' }, facts)).toBe(
      'book.editInvalid',
    )
    expect(refused(made, { op: 'setTextPage', id, title: '', text: 'b'.repeat(601) }, facts)).toBe(
      'book.editInvalid',
    )
    expect(refused(made, { op: 'setTextPage', id: 'nope', title: '', text: '' }, facts)).toBe(
      'book.editInvalid',
    )
  })

  it('refuses a chapter that does not exist, and goes with its entry when the page is deleted', () => {
    expect(refused(draft, { op: 'addTextPage', chapter: 99 }, facts)).toBe('book.editInvalid')
    const made = add(draft, 0).draft
    const id = made.edits.textPages[0]!.id
    const gone = must(made, { op: 'deletePage', page: id }, facts)
    expect(gone.draft.edits.textPages).toEqual([])
    expect(templates(gone.draft)).not.toContain('textPage')
    expect(shapeOf(must(gone.draft, gone.inverse, facts).draft)).toBe(shapeOf(made))
  })

  it('moves to "before the thanks" when its chapter is gone', () => {
    const made = add(draft, 2).draft
    const fewer = {
      ...made,
      edits: { ...made.edits, textPages: [{ ...made.edits.textPages[0]!, chapter: 7 }] },
    }
    const repaired = repairDraft(fewer, facts)
    expect(repaired.edits.textPages[0]!.chapter).toBeNull()
    expect(nextAfterTextPage(repaired)).toBe('thanks')
  })

  it('has no chapter in a book without openings', () => {
    const { draft: plain, facts: f } = findCase((c) => c.draft.plan.chapters.length < 2)
    expect(refused(plain, { op: 'addTextPage', chapter: 0 }, f)).toBe('book.editInvalid')
    const done = must(plain, { op: 'addTextPage', chapter: null }, f)
    expect(done.draft.edits.textPages[0]!.chapter).toBeNull()
  })

  it('accepts pages added out of order, and keeps the entries in the order of their pages', () => {
    let d = add(draft, 1).draft
    d = add(d, 0).draft
    d = add(d, null).draft
    d = add(d, 0).draft
    const order = d.plan.pages.filter((p) => p.template === 'textPage').map(idOf)
    expect(d.edits.textPages.map((e) => e.id)).toEqual(order)
    expect(d.edits.textPages.map((e) => e.chapter)).toEqual([0, 0, 1, null])
    const again = placeHostPages(d.plan.pages, d.edits).filter((p) => p.template === 'textPage')
    expect(again.map(idOf)).toEqual(order)
  })

  it('changes only the page it names when several pages of text exist', () => {
    const two = add(add(draft, 0).draft, 1).draft
    const [first, second] = two.edits.textPages
    const set = must(two, { op: 'setTextPage', id: second!.id, title: 'B', text: 'bb' }, facts)
    expect(set.draft.edits.textPages[0]).toEqual(first)
    expect(set.draft.edits.textPages[1]).toMatchObject({ title: 'B', text: 'bb' })
  })

  it('is a violation to have an entry without its page, and a page without its entry', () => {
    const made = add(draft, 0).draft
    const without = {
      ...made,
      plan: { ...made.plan, pages: made.plan.pages.filter((p) => p.template !== 'textPage') },
    }
    expect(draftViolations(without, facts)).toContain('textPage.pages')
    const orphan = { ...made, edits: { ...made.edits, textPages: [] } }
    expect(draftViolations(orphan, facts)).toContain('textPage.pages')
  })

  it('shifts the numbers of what follows it', () => {
    const done = add(draft, 0).draft
    const numberOf = (d: BookDraft, chapter: number): number => d.plan.chapters[chapter]!.firstPage
    expect(numberOf(done, 1)).toBeGreaterThan(numberOf(draft, 1))
  })

  it('is placed from the entries alone: the same entries give the same pages', () => {
    const done = add(add(draft, 0).draft, 2).draft
    const again = placeHostPages(done.plan.pages, done.edits)
    expect(canonicalJson(again)).toBe(canonicalJson(done.plan.pages))
  })
})

describe('the page of the curve (spec 49, PR 5) belongs to the option', () => {
  const asked = findCase((c) => c.draft.plan.chapters.length >= 2, 'classique', { timeline: true })
  const { draft, facts } = asked

  it('is in the draft, at the tail, after the chapters', () => {
    const at = templates(draft).indexOf('timeline')
    expect(at).toBeGreaterThan(0)
    const last = draft.plan.pages.findLastIndex((p) => p.chapter !== undefined)
    expect(at).toBeGreaterThan(last)
    expect(draftViolations(draft, facts)).toEqual([])
  })

  it('is not deleted or reset by the host: the option withdraws it', () => {
    const page = draft.plan.pages.find((p) => p.template === 'timeline')!
    const id = idOf(page)
    expect(refused(draft, { op: 'deletePage', page: id }, facts)).toBe('book.editInvalid')
    expect(refused(draft, { op: 'resetPage', page: id }, facts)).toBe('book.editInvalid')
  })

  it('keeps its place, the histogram and a total that is even when the host takes a photograph out', () => {
    const photo = draft.plan.pages.find((p) => p.slots.length >= 2 && p.chapter === undefined)!
      .slots[0]!.photoId
    const after = must(draft, { op: 'removePhoto', photoId: photo }, facts).draft
    expect(templates(after)).toContain('timeline')
    expect(after.plan.histogram).toEqual(draft.plan.histogram)
    expect(pageCountOf(after.plan.pages) % 2).toBe(0)
  })
})
