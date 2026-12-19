import { describe, expect, it } from 'vitest'
import { emptyEdits, BOOK_EDIT_LIMITS } from '../../domain/book/bookDraft'
import { applyBookEdit } from '../../domain/book/bookEditPlan'
import { findCase } from '../../domain/book/testing/draftFixtures'
import { bookEditSchema, bookEditsSchema, bookPlanSchema, bookProofAcksSchema } from './bookSchemas'

describe('bookEditsSchema (spec 47, 4.2)', () => {
  it('takes the empty edits and a full set', () => {
    expect(bookEditsSchema.safeParse(emptyEdits()).success).toBe(true)
    const full = {
      ...emptyEdits(),
      texts: { title: 'Nos 30 ans' },
      dedication: { text: 'Merci', signature: '' },
      chapters: { '0': { title: 'Le début' } },
      captions: { p1: { mode: 'own', text: 'Ma légende' }, p2: { mode: 'hidden' } },
      focal: { p1: { x: 0, y: 1 } },
      guestbook: { excluded: ['m1'], quote: 'm2' },
      textPages: [{ id: 'tp1', chapter: null, title: '', text: 'Mots' }],
    }
    expect(bookEditsSchema.safeParse(full).success).toBe(true)
  })

  it.each([
    ['an unknown key', { ...emptyEdits(), extra: 1 }],
    ['an empty text', { ...emptyEdits(), texts: { title: ' ' } }],
    [
      'a text past its limit',
      { ...emptyEdits(), texts: { title: 'x'.repeat(BOOK_EDIT_LIMITS.title + 1) } },
    ],
    ['a focal point outside the photograph', { ...emptyEdits(), focal: { p1: { x: 1.01, y: 0 } } }],
    ['an unknown caption mode', { ...emptyEdits(), captions: { p1: { mode: 'guest' } } }],
    ['a chapter key that is not a number', { ...emptyEdits(), chapters: { a: { title: 'x' } } }],
    [
      'a hidden caption that carries words',
      { ...emptyEdits(), captions: { p1: { mode: 'hidden', text: 'guest words' } } },
    ],
    ['a caption with no text', { ...emptyEdits(), captions: { p1: { mode: 'own', text: '' } } }],
  ])('refuses %s', (_name, value) => {
    expect(bookEditsSchema.safeParse(value).success).toBe(false)
  })

  it('counts characters, not UTF-16 units', () => {
    const emoji = '😀'.repeat(BOOK_EDIT_LIMITS.title)
    expect(bookEditsSchema.safeParse({ ...emptyEdits(), texts: { title: emoji } }).success).toBe(
      true,
    )
  })
})

describe('bookEditSchema and the acks', () => {
  it('takes one of each operation, strictly', () => {
    const ok = [
      { op: 'setText', key: 'title', text: null },
      { op: 'setChapterText', chapter: 1, field: 'title', text: 'x' },
      { op: 'setDedication', value: null },
      { op: 'setCaption', photoId: 'p', caption: { mode: 'own', text: 'x' } },
      { op: 'setFocal', photoId: 'p', focal: { x: 0.5, y: 0.5 } },
      { op: 'setGuestbook', messageId: 'm', included: true },
      { op: 'setQuote', messageId: null },
      { op: 'swapSlots', a: { page: 'p1', slot: 0 }, b: { page: 'p2', slot: 1 } },
      { op: 'replacePhoto', page: 'p1', slot: 0, photoId: 'p' },
      { op: 'removePhoto', photoId: 'p' },
      { op: 'restorePhoto', photoId: 'p' },
      { op: 'setTemplate', page: 'p1', template: 'single' },
      { op: 'setCover', photoId: null },
      { op: 'addPhotoPage', after: 'p1', photoIds: ['a'] },
      { op: 'deletePage', page: 'p1' },
      { op: 'resetPage', page: 'p1' },
      { op: 'ackProof', key: 'k', acked: false },
    ]
    for (const edit of ok)
      expect(bookEditSchema.safeParse(edit).success, JSON.stringify(edit)).toBe(true)
    expect(bookEditSchema.safeParse({ op: 'removePhoto', photoId: 'p', extra: 1 }).success).toBe(
      false,
    )
    expect(bookEditSchema.safeParse({ op: 'nope' }).success).toBe(false)
    expect(
      bookEditSchema.safeParse({ op: 'setTemplate', page: 'p1', template: 'bogus' }).success,
    ).toBe(false)
  })

  it('takes the inverse of an edit as it is sent back, and keeps a page id of a plan', () => {
    const { draft, facts } = findCase((c) =>
      c.draft.plan.pages.some((p) => p.template === 'single' && p.chapter === undefined),
    )
    const page = draft.plan.pages.find((p) => p.template === 'single' && p.chapter === undefined)!
    const result = applyBookEdit(draft, { op: 'deletePage', page: page.id! }, facts)
    if (!result.ok) throw new Error('delete refused')
    const wire = JSON.parse(JSON.stringify(result.value.inverse))
    expect(bookEditSchema.safeParse(wire).success).toBe(true)
    expect(bookPlanSchema.safeParse(JSON.parse(JSON.stringify(draft.plan))).success).toBe(true)
  })

  it('bounds the acks', () => {
    expect(bookProofAcksSchema.safeParse(['a', 'b']).success).toBe(true)
    expect(bookProofAcksSchema.safeParse(['']).success).toBe(false)
    expect(bookProofAcksSchema.safeParse(Array(1001).fill('a')).success).toBe(false)
  })

  it('refuses a key on a page that the schema does not know, in a plan and in a restore', () => {
    const { draft } = findCase((c) => c.draft.plan.pages.some((p) => p.template === 'single'))
    const page = draft.plan.pages.find((p) => p.template === 'single')!
    const plan = JSON.parse(JSON.stringify(draft.plan))
    expect(bookPlanSchema.safeParse(plan).success).toBe(true)
    plan.pages[1] = { ...plan.pages[1], text: 'smuggled' }
    expect(bookPlanSchema.safeParse(plan).success).toBe(false)
    const restore = {
      op: 'restore',
      after: null,
      replace: [],
      edits: {},
      removed: { added: [], dropped: [] },
    }
    const clean = JSON.parse(JSON.stringify(page))
    expect(bookEditSchema.safeParse({ ...restore, pages: [clean] }).success).toBe(true)
    expect(
      bookEditSchema.safeParse({ ...restore, pages: [{ ...clean, text: 'smuggled' }] }).success,
    ).toBe(false)
    expect(
      bookEditSchema.safeParse({ ...restore, pages: [{ ...clean, id: undefined }] }).success,
    ).toBe(false)
  })
})
