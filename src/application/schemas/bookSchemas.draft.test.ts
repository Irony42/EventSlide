import { describe, expect, it } from 'vitest'
import { emptyEdits, BOOK_EDIT_LIMITS } from '../../domain/book/bookDraft'
import { MAX_CHAPTERS } from '../../domain/book/bookChapters'
import { MISSION_MAX_CHAPTERS } from '../../domain/book/bookMissions'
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

describe('the plumbing of spec 49', () => {
  it('reads a draft stored before `hiddenMissions` with none hidden, and keeps what was hidden', () => {
    const { hiddenMissions: _hidden, ...old } = emptyEdits()
    const read = bookEditsSchema.parse(JSON.parse(JSON.stringify(old)))
    expect(read.hiddenMissions).toEqual([])
    expect(read).toEqual(emptyEdits())
    const hidden = { ...emptyEdits(), hiddenMissions: ['m1', 'm2'] }
    expect(bookEditsSchema.parse(hidden).hiddenMissions).toEqual(['m1', 'm2'])
  })

  it.each([
    ['a mission list that is not a list', { hiddenMissions: 'm1' }],
    ['an empty mission id', { hiddenMissions: [''] }],
    [
      'a mission list past its limit',
      { hiddenMissions: Array.from({ length: 201 }, (_, i) => `m${i}`) },
    ],
  ])('refuses %s', (_name, extra) => {
    expect(bookEditsSchema.safeParse({ ...emptyEdits(), ...extra }).success).toBe(false)
  })

  it('reads the pages and the plan fields that the later pull requests write, and nothing else', () => {
    const { draft } = findCase(() => true)
    const plan = draft.plan
    const stored = JSON.parse(JSON.stringify(plan)) as Record<string, unknown>
    const pages = stored['pages'] as Record<string, unknown>[]
    const mission = {
      ...stored,
      pages: [
        ...pages,
        { template: 'missionOpen', slots: [], missionId: 'm1' },
        { template: 'missionSheet', slots: [], missionId: 'm1' },
        { template: 'endpaper', slots: [] },
        { template: 'timeline', slots: [] },
        { template: 'postcards', slots: [] },
        { template: 'letters', slots: [] },
      ],
      histogram: [0, 3, 12],
      histogramStart: 1_780_000_000_000,
      missionChapters: [{ missionId: 'm1', firstPage: 8, answers: 5 }],
    }
    expect(bookPlanSchema.safeParse(mission).success).toBe(true)
    expect(bookPlanSchema.safeParse({ ...mission, histogram: [-1] }).success).toBe(false)
    expect(
      bookPlanSchema.safeParse({
        ...mission,
        missionChapters: [{ missionId: 'm1', firstPage: 8, answers: 5, prompt: 'words' }],
      }).success,
    ).toBe(false)
    expect(
      bookPlanSchema.safeParse({ ...stored, pages: [{ template: 'galleryQr', slots: [] }] })
        .success,
    ).toBe(false)
  })
})

describe('the undo of a hidden mission (spec 49)', () => {
  it('takes a restore that carries hiddenMissions, and bounds the plan fields', () => {
    const restore = {
      op: 'restore',
      after: null,
      replace: [],
      pages: [],
      edits: { hiddenMissions: ['m1'] },
      removed: { added: [], dropped: [] },
    }
    expect(bookEditSchema.safeParse(restore).success).toBe(true)
    const { draft } = findCase(() => true)
    const plan = JSON.parse(JSON.stringify(draft.plan)) as Record<string, unknown>
    expect(bookPlanSchema.safeParse({ ...plan, histogram: Array(2001).fill(0) }).success).toBe(
      false,
    )
    expect(bookPlanSchema.safeParse({ ...plan, histogramStart: -1 }).success).toBe(false)
    expect(bookPlanSchema.safeParse({ ...plan, histogramStart: 1.5 }).success).toBe(false)
  })
})

describe('the undo of a dedication', () => {
  const takes = (blanks: unknown): boolean =>
    bookEditSchema.safeParse({ op: 'setDedication', value: null, blanks }).success

  it('names as many blanks as a book can need, and no more', () => {
    const most = MAX_CHAPTERS + MISSION_MAX_CHAPTERS + 1
    const blanks = (count: number) =>
      Array.from({ length: count }, (_, i) => ({ id: `p${i}`, before: 'p99' }))
    expect(takes(blanks(most))).toBe(true)
    expect(takes(blanks(most + 1))).toBe(false)
    expect(takes([{ id: '', before: 'p99' }])).toBe(false)
    expect(takes([{ id: 'p1', before: 'p99', text: 'words' }])).toBe(false)
  })
})

describe('the undo of the words of a chapter', () => {
  const words = { op: 'setChapterText', chapter: 1, field: 'title', text: null }
  const restore = (openings: unknown) => ({
    op: 'restore',
    after: null,
    replace: [],
    pages: [],
    edits: {},
    openings,
    removed: { added: [], dropped: [] },
  })

  it('names the page that opens a chapter by its id', () => {
    expect(bookEditSchema.parse({ ...words, opening: 'p4' })).toMatchObject({ opening: 'p4' })
    expect(bookEditSchema.safeParse({ ...words, opening: '' }).success).toBe(false)
    expect(bookEditSchema.safeParse({ ...words, opening: 'x'.repeat(33) }).success).toBe(false)
  })

  it('names one page a chapter, and no more chapters than a book has', () => {
    const pages = Array.from({ length: MAX_CHAPTERS }, (_, i) => `p${i}`)
    expect(bookEditSchema.parse(restore(pages))).toMatchObject({ openings: pages })
    expect(bookEditSchema.safeParse(restore([...pages, 'p99'])).success).toBe(false)
    expect(bookEditSchema.safeParse(restore([''])).success).toBe(false)
  })
})

describe('the undo of a chapter that went', () => {
  const { draft } = findCase((c) => c.draft.plan.chapters.length >= 2)
  const [chapter] = draft.plan.chapters
  const restore = (chapters: unknown) => ({
    op: 'restore',
    after: null,
    replace: [],
    pages: [],
    edits: {},
    chapters,
    removed: { added: [], dropped: [] },
  })
  const takes = (chapters: unknown): boolean => bookEditSchema.safeParse(restore(chapters)).success

  it('takes the chapters of a plan, or none', () => {
    expect(bookEditSchema.parse(restore(draft.plan.chapters))).toMatchObject({
      chapters: draft.plan.chapters,
    })
    expect(takes(undefined)).toBe(true)
  })

  it.each([
    ['more chapters than a book has', Array(MAX_CHAPTERS + 1).fill(chapter)],
    ['a start no date can hold', [{ ...chapter, startMs: 9e15 }]],
    ['an end no date can hold', [{ ...chapter, endMs: -1 }]],
    ['words beside the ids', [{ ...chapter, label: 'guest words' }]],
    ['a moment that is not an id', [{ ...chapter, programmeMomentId: 'La cérémonie' }]],
  ])('refuses %s', (_name, chapters) => {
    expect(takes(chapters)).toBe(false)
  })
})

describe('the mission pages (spec 49)', () => {
  const plan = (pages: unknown[]) => {
    const { draft } = findCase(() => true)
    return { ...(JSON.parse(JSON.stringify(draft.plan)) as Record<string, unknown>), pages }
  }
  it.each(['missionOpen', 'missionSheet'])(
    'refuses a %s page that names no mission',
    (template) => {
      expect(bookPlanSchema.safeParse(plan([{ template, slots: [] }])).success).toBe(false)
      expect(
        bookPlanSchema.safeParse(plan([{ template, slots: [], missionId: 'm1' }])).success,
      ).toBe(true)
    },
  )
  it('refuses a mission id on a page that is not a mission page', () => {
    expect(
      bookPlanSchema.safeParse(plan([{ template: 'title', slots: [], missionId: 'm1' }])).success,
    ).toBe(false)
  })
  it('takes the operation that puts a mission back, and nothing loose beside it', () => {
    expect(bookEditSchema.safeParse({ op: 'restoreMission', missionId: 'm1' }).success).toBe(true)
    expect(bookEditSchema.safeParse({ op: 'restoreMission', missionId: '' }).success).toBe(false)
    expect(
      bookEditSchema.safeParse({ op: 'restoreMission', missionId: 'm1', extra: 1 }).success,
    ).toBe(false)
  })
})
