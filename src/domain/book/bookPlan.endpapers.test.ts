import { describe, expect, it } from 'vitest'
import { idOf } from './bookDraft'
import {
  applyBookEdit,
  draftViolations,
  repairDraft,
  repaginate,
  type BookEdit,
} from './bookEditPlan'
import { composeBook, type PlanPage } from './bookPlan'
import { planForPrint } from './bookPrint'
import { recompose } from './bookRecompose'
import { pageCountOf } from './bookTemplates'
import { COUNTS, OPTIONS } from './testing/bookFixtures'
import { findCase } from './testing/draftFixtures'

/** Spec 49, PR 3: the endpapers are two pages at each end, and every spread stays a spread. */

const base = findCase((c) => c.draft.plan.chapters.length >= 2 && c.facts.messages.size > 8)
const withEndpapers = (kind: 'colour' | 'pattern' | 'mosaic') =>
  recompose(base.draft, { ...base.draft.options, endpapers: kind }, base.input).draft
const kinds = ['colour', 'pattern', 'mosaic'] as const

const templatesOf = (pages: readonly PlanPage[]) => pages.map((page) => page.template)
const numberOf = (pages: readonly PlanPage[], at: number) => pageCountOf(pages.slice(0, at)) + 1

describe('composeBook with endpapers', () => {
  const photos = base.input.photos
  const input = {
    photos,
    messages: base.input.messages,
    counts: { ...COUNTS, photos: photos.length },
  }

  it('puts two endpaper pages before the title and two after the end', () => {
    for (const kind of kinds) {
      const pages = composeBook(input, { ...OPTIONS, endpapers: kind }).pages
      expect(templatesOf(pages).slice(0, 3)).toEqual(['endpaper', 'endpaper', 'title'])
      expect(templatesOf(pages).slice(-4)).toEqual(['thanks', 'end', 'endpaper', 'endpaper'])
    }
  })

  it('moves the book by two pages and nothing else: the title is page 3, a chapter still opens on an even page', () => {
    const pages = composeBook(input, { ...OPTIONS, endpapers: 'mosaic' }).pages
    const plain = composeBook(input, OPTIONS).pages
    expect(pageCountOf(pages)).toBe(pageCountOf(plain) + 4)
    expect(pageCountOf(pages) % 2).toBe(0)
    expect(
      numberOf(
        pages,
        pages.findIndex((p) => p.template === 'title'),
      ),
    ).toBe(3)
    pages.forEach((page, at) => {
      const opens = page.chapter !== undefined && pages[at - 1]?.chapter !== page.chapter
      if (opens) expect(numberOf(pages, at) % 2, `page ${at}`).toBe(0)
    })
  })

  it('is the book it always was when none is chosen, or the choice is `none`', () => {
    expect(composeBook(input, { ...OPTIONS, endpapers: 'none' })).toEqual(
      composeBook(input, OPTIONS),
    )
  })

  it('has the contents say the pages the endpapers moved', () => {
    const plan = composeBook(input, { ...OPTIONS, endpapers: 'colour' })
    const plain = composeBook(input, OPTIONS)
    expect(plan.chapters.map((c) => c.firstPage)).toEqual(
      plain.chapters.map((c) => c.firstPage + 2),
    )
  })
})

describe('a draft with endpapers', () => {
  it.each(kinds)('is valid with %s endpapers, and the dedication comes after the title', (kind) => {
    const draft = withEndpapers(kind)
    expect(draftViolations(draft, base.facts)).toEqual([])
    const dedicated = applyBookEdit(
      draft,
      { op: 'setDedication', value: { text: 'Pour vous', signature: 'Léa' } },
      base.facts,
    )
    if (!dedicated.ok) throw new Error('refused')
    const names = templatesOf(dedicated.value.draft.plan.pages)
    expect(names.slice(0, 4)).toEqual(['endpaper', 'endpaper', 'title', 'dedication'])
    expect(draftViolations(dedicated.value.draft, base.facts)).toEqual([])
  })

  it('refuses to delete an endpaper page: it belongs to the option, not to the host', () => {
    const draft = withEndpapers('colour')
    for (const page of draft.plan.pages.filter((p) => p.template === 'endpaper')) {
      const edit: BookEdit = { op: 'deletePage', page: idOf(page) }
      expect(applyBookEdit(draft, edit, base.facts).ok).toBe(false)
    }
  })

  it('names a violation when an endpaper is missing, misplaced or left over', () => {
    const draft = withEndpapers('colour')
    const pages = draft.plan.pages
    const lacking = { ...draft, plan: { ...draft.plan, pages: pages.slice(1) } }
    expect(draftViolations(lacking, base.facts)).toContain('endpaper')
    const middle = pages.filter((p) => p.template !== 'endpaper')
    const misplaced = {
      ...draft,
      plan: {
        ...draft.plan,
        pages: [
          ...middle.slice(0, 2),
          ...pages.filter((p) => p.template === 'endpaper'),
          ...middle.slice(2),
        ],
      },
    }
    expect(draftViolations(misplaced, base.facts)).toContain('endpaper.place')
    const none = { ...draft, options: { ...draft.options, endpapers: 'none' as const } }
    expect(draftViolations(none, base.facts)).toContain('endpaper')
  })

  it("is recomposed, not kept, when the option changes, and the host's work stays", () => {
    const edited = applyBookEdit(
      base.draft,
      { op: 'setText', key: 'title', text: 'Nos 30 ans' },
      base.facts,
    )
    if (!edited.ok) throw new Error('refused')
    const added = recompose(
      edited.value.draft,
      { ...edited.value.draft.options, endpapers: 'pattern' },
      base.input,
    )
    expect(added.report.planKept).toBe(false)
    expect(added.draft.edits.texts.title).toBe('Nos 30 ans')
    expect(added.draft.plan.pages.filter((p) => p.template === 'endpaper')).toHaveLength(4)
    const removed = recompose(
      added.draft,
      { ...added.draft.options, endpapers: 'none' },
      base.input,
    )
    expect(removed.draft.plan.pages.some((p) => p.template === 'endpaper')).toBe(false)
    expect(draftViolations(removed.draft, base.facts)).toEqual([])
  })

  it('survives a repair: the pages are kept where they are', () => {
    const draft = withEndpapers('mosaic')
    expect(templatesOf(repairDraft(draft, base.facts).plan.pages)).toEqual(
      templatesOf(draft.plan.pages),
    )
  })

  it('keeps the pages when a style change does not touch the plan', () => {
    const draft = withEndpapers('colour')
    const next = recompose(draft, { ...draft.options, language: 'en' }, base.input)
    expect(next.report.planKept).toBe(true)
  })

  it('repaginates without moving them', () => {
    const pages = withEndpapers('colour').plan.pages
    expect(templatesOf(repaginate(pages, { next: 1000 }, true))).toEqual(templatesOf(pages))
  })
})

describe('the printer version with endpapers', () => {
  it('pads with blanks before thanks, so the endpapers stay the first and last pages', () => {
    const tiny = [
      { template: 'endpaper', slots: [] },
      { template: 'endpaper', slots: [] },
      { template: 'title', slots: [] },
      { template: 'stats', slots: [] },
      { template: 'thanks', slots: [] },
      { template: 'end', slots: [] },
      { template: 'endpaper', slots: [] },
      { template: 'endpaper', slots: [] },
    ] as const satisfies readonly PlanPage[]
    const plan = planForPrint(tiny, 'classique', new Map())
    if (plan.kind !== 'ready') throw new Error('expected a printer version')
    const names = templatesOf(plan.pages)
    expect(plan.pages).toHaveLength(24)
    expect(names.slice(0, 2)).toEqual(['endpaper', 'endpaper'])
    expect(names.slice(-4)).toEqual(['thanks', 'end', 'endpaper', 'endpaper'])
    expect(names.slice(4, 20).every((name) => name === 'blank')).toBe(true)
  })
})

describe('adding pages next to the endpapers', () => {
  it('refuses to add photographs after a front endpaper, which would land them before the title', () => {
    const draft = withEndpapers('colour')
    const front = draft.plan.pages[0]!
    const photo = [...base.facts.photos.keys()][0]!
    const removed = applyBookEdit(draft, { op: 'removePhoto', photoId: photo }, base.facts)
    if (!removed.ok) throw new Error('refused')
    const edit: BookEdit = { op: 'addPhotoPage', after: idOf(front), photoIds: [photo] }
    expect(applyBookEdit(removed.value.draft, edit, base.facts).ok).toBe(false)
  })
})
