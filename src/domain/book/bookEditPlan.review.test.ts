import { describe, expect, it } from 'vitest'
import type { PhotoId } from '../shared/ids'
import { idOf, type BookDraft } from './bookDraft'
import { applyBookEdit, draftViolations, repairDraft, type BookEdit } from './bookEditPlan'
import { proofBook } from './bookProof'
import { recompose } from './bookRecompose'
import { draftCase, findCase, withoutPhotos } from './testing/draftFixtures'

const calm = { texts: {}, captions: {} }
const { draft, facts } = draftCase(71)
const photoOf = (page: { slots: readonly { photoId: PhotoId }[] }, index = 0) =>
  page.slots[index]!.photoId
const single = draft.plan.pages.find((p) => p.template === 'single' && p.chapter === undefined)!
const lone = photoOf(single)

describe('a draft read before a photograph left fails closed', () => {
  const stale = withoutPhotos(facts, [lone])

  it('repairs before an operation, whatever the operation names', () => {
    for (const edit of [
      { op: 'resetPage', page: idOf(single) },
      { op: 'setTemplate', page: idOf(single), template: 'full' },
      { op: 'deletePage', page: idOf(single) },
    ] satisfies BookEdit[]) {
      const result = applyBookEdit(draft, edit, stale)
      if (result.ok)
        expect(JSON.stringify(result.value.draft.plan.pages)).not.toContain(`"${lone}"`)
    }
  })

  it('answers a proof that does not name it', () => {
    const proof = proofBook(
      { ...draft, options: { ...draft.options, printVersion: true } },
      stale,
      calm,
    )
    expect(JSON.stringify(proof)).not.toContain(`"${lone}"`)
  })
})

describe('the cover and the photographs the host took out (4.4)', () => {
  it('refuses a cover that was taken out, and lets go of a cover that is taken out', () => {
    const covered = applyBookEdit(draft, { op: 'setCover', photoId: lone }, facts)
    if (!covered.ok) throw new Error('refused')
    expect(covered.value.draft.edits.coverPhoto).toBe(lone)
    const removed = applyBookEdit(covered.value.draft, { op: 'removePhoto', photoId: lone }, facts)
    if (!removed.ok) throw new Error('refused')
    expect(removed.value.draft.edits.coverPhoto).toBeNull()
    expect(removed.value.draft.notices).toEqual(covered.value.draft.notices)
    expect(applyBookEdit(removed.value.draft, { op: 'setCover', photoId: lone }, facts).ok).toBe(
      false,
    )
    const undone = applyBookEdit(removed.value.draft, removed.value.inverse, facts)
    if (!undone.ok) throw new Error('refused')
    expect(undone.value.draft.edits.coverPhoto).toBe(lone)
  })

  it('names a cover that is among the removed ones as a violation', () => {
    const bad: BookDraft = {
      ...draft,
      edits: { ...draft.edits, coverPhoto: lone, removedPhotos: [lone] },
    }
    expect(draftViolations({ ...bad, plan: repairDraft(bad, facts).plan }, facts)).toContain(
      'cover',
    )
  })
})

describe('the guest book the option turned off', () => {
  it('refuses to put a message in it', () => {
    const off = draftCase(71, 'classique', {
      includeGuestbook: false,
      selection: { kind: 'best', target: 60 },
    })
    const id = [...off.facts.messages.keys()][0]!
    const result = applyBookEdit(
      off.draft,
      { op: 'setGuestbook', messageId: id, included: true },
      off.facts,
    )
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.details).toEqual({ reason: 'guestbook' })
  })
})

describe('repairDraft: a gone id that only a field names', () => {
  const { draft, facts } = draftCase(71, 'classique', { selection: { kind: 'best', target: 60 } })
  const pageless = [...facts.photos.keys()].find(
    (id) => !draft.plan.pages.some((p) => p.slots.some((s) => s.photoId === id)),
  )!

  it.each([
    [
      'a caption',
      { captions: { [pageless]: { mode: 'hidden' as const } } },
      (d: BookDraft) => d.edits.captions,
    ],
    [
      'a focal point',
      { focal: { [pageless]: { x: 0.5, y: 0.5 } } },
      (d: BookDraft) => d.edits.focal,
    ],
  ])('drops %s of a photograph the album lost', (_name, patch, read) => {
    const edited = { ...draft, edits: { ...draft.edits, ...patch } }
    expect(Object.keys(read(repairDraft(edited, facts)))).toEqual([pageless])
    expect(Object.keys(read(repairDraft(edited, withoutPhotos(facts, [pageless]))))).toEqual([])
    expect(Object.keys(read(repairDraft(edited, facts, { photoIds: [pageless] })))).toEqual([])
  })

  it('resets a cover the album lost, and says so', () => {
    const edited = { ...draft, edits: { ...draft.edits, coverPhoto: pageless } }
    expect(repairDraft(edited, facts).edits.coverPhoto).toBe(pageless)
    const repaired = repairDraft(edited, withoutPhotos(facts, [pageless]))
    expect(repaired.edits.coverPhoto).toBeNull()
    expect(repaired.notices.map((n) => n.key)).toContain('cover:reset')
  })
})

describe('restore: the pages it brings are the draft’s own', () => {
  const title = draft.plan.pages[0]!
  const base: BookEdit = {
    op: 'restore',
    after: null,
    replace: [idOf(title)],
    pages: [],
    edits: {},
    removed: { added: [], dropped: [] },
  }

  it.each([
    ['a page with no id', [{ ...title, id: undefined }]],
    ['an id the draft never minted', [{ ...title, id: 'p99999' }]],
    ['an id that is not a page id', [{ ...title, id: 'x1' }]],
    [
      'twice the same id',
      [
        { ...title, id: 'p5' },
        { ...title, id: 'p5' },
      ],
    ],
  ])('refuses %s', (_name, pages) => {
    const result = applyBookEdit({ ...draft, pageSeq: 9 }, { ...base, pages } as BookEdit, facts)
    expect(result.ok).toBe(false)
  })

  it('replaces the title page, and the undo of that starts at the top', () => {
    const fresh = { ...title, id: `p${draft.pageSeq + 1}` }
    const result = applyBookEdit(
      { ...draft, pageSeq: draft.pageSeq + 5 },
      { ...base, pages: [fresh] },
      facts,
    )
    if (!result.ok) throw new Error(JSON.stringify(result.error))
    expect(result.value.inverse).toMatchObject({ op: 'restore', after: null, replace: [fresh.id] })
  })
})

describe('recompose keeps what the host decided', () => {
  const rich = findCase(
    (c) => c.draft.plan.pages.some((p) => p.template === 'quote') && c.facts.messages.size > 12,
    'classique',
    { selection: { kind: 'best', target: 60 }, includeGuestbook: true },
  )

  it('keeps the quote the host chose, and starts again with the notices of the new composition', () => {
    const current = rich.draft.plan.pages.find((p) => p.template === 'quote')!.messageIds![0]!
    const other = [...rich.facts.messages].find(
      ([id, m]) => id !== current && m.length >= 40 && m.length <= 280,
    )![0]
    const chosen = applyBookEdit(rich.draft, { op: 'setQuote', messageId: other }, rich.facts)
    if (!chosen.ok) throw new Error('refused')
    const noisy = {
      ...chosen.value.draft,
      notices: [{ key: 'refreshed:p9', kind: 'pageRefreshed' as const, pageId: 'p9' }],
    }
    const { draft: after } = recompose(noisy, { ...noisy.options, style: 'riso' }, rich.input)
    expect(after.plan.pages.find((p) => p.template === 'quote')?.messageIds?.[0]).toBe(other)
    expect(after.notices.map((n) => n.key)).not.toContain('refreshed:p9')
  })

  it('fills the place of a photograph the host took out, from the ones that were left out', () => {
    const best = draftCase(21, 'classique', { selection: { kind: 'best', target: 60 } })
    const id = photoOf(
      best.draft.plan.pages.find((p) => p.template === 'single' && p.chapter === undefined)!,
    )
    const taken = applyBookEdit(best.draft, { op: 'removePhoto', photoId: id }, best.facts)
    if (!taken.ok) throw new Error('refused')
    const after = recompose(
      taken.value.draft,
      { ...taken.value.draft.options, style: 'planche' },
      best.input,
    ).draft
    expect(after.plan.selectedCount).toBe(best.draft.plan.selectedCount)
    expect(JSON.stringify(after.plan.pages)).not.toContain(`"${id}"`)
  })
})
