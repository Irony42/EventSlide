import { describe, expect, it } from 'vitest'
import type { GuestbookEntryId, PhotoId } from '../shared/ids'
import { idOf, type BookCaptionEdit, type BookDraft, type BookFacts } from './bookDraft'
import {
  applyBookEdit,
  canonicalJson,
  draftViolations,
  proofKey,
  recomputePlanSummary,
  repaginate,
  repairDraft,
  templateFits,
  templatesFor,
  withPresentCounts,
  type BookEdit,
} from './bookEditPlan'
import { BOOK_STYLES } from './bookOptionsV2'
import { composeBook, type PlanPage } from './bookPlan'
import { COUNTS, OPTIONS, guest, makePhoto, seeded } from './testing/bookFixtures'
import { createDraft, factsOf } from './bookDraft'
import { draftCase, findCase, withoutMessages, withoutPhotos } from './testing/draftFixtures'

const must = (draft: BookDraft, edit: BookEdit, facts: BookFacts) => {
  const result = applyBookEdit(draft, edit, facts)
  if (!result.ok) {
    throw new Error(`refused: ${result.error.code} ${JSON.stringify(result.error.details)}`)
  }
  return result.value
}
const refused = (draft: BookDraft, edit: BookEdit, facts: BookFacts): string => {
  const result = applyBookEdit(draft, edit, facts)
  if (result.ok) throw new Error(`expected a refusal of ${edit.op}`)
  return result.error.code
}
/** The pages and the edits; `removedPhotos` is a set, so its order is not compared. */
const shapeOf = (draft: BookDraft): string =>
  canonicalJson({
    pages: draft.plan.pages,
    edits: { ...draft.edits, removedPhotos: [...draft.edits.removedPhotos].sort() },
  })
const photosOf = (draft: BookDraft): PhotoId[] =>
  draft.plan.pages
    .filter((p) => p.template !== 'favourites')
    .flatMap((p) => p.slots.map((s) => s.photoId))
const tray = (draft: BookDraft, facts: BookFacts): PhotoId[] => {
  const used = new Set(draft.plan.pages.flatMap((p) => p.slots.map((s) => s.photoId)))
  return [...facts.photos.keys()].filter((id) => !used.has(id))
}
const pairPage = (d: BookDraft): PlanPage =>
  d.plan.pages.find((p) => p.template === 'twoStack' || p.template === 'twoSide')!
const singles = (d: BookDraft): PlanPage[] =>
  d.plan.pages.filter((p) => p.template === 'single' && p.chapter === undefined)
const INVALID = 'book.editInvalid'

/** Applies `edit`, then its inverse, and expects the starting draft back. */
const roundTrip = (draft: BookDraft, edit: BookEdit, facts: BookFacts): BookDraft => {
  const done = must(draft, edit, facts)
  expect(draftViolations(done.draft, facts)).toEqual([])
  const back = must(done.draft, done.inverse, facts)
  expect(shapeOf(back.draft)).toBe(shapeOf(draft))
  return done.draft
}

describe('applyBookEdit: texts and their inverse', () => {
  const { draft, facts } = draftCase(11)

  it('sets, then resets, a text of the book', () => {
    const set = must(draft, { op: 'setText', key: 'title', text: 'Nos 30 ans' }, facts)
    expect(set.draft.edits.texts).toEqual({ title: 'Nos 30 ans' })
    expect(set.inverse).toEqual({ op: 'setText', key: 'title', text: null })
    const again = must(set.draft, { op: 'setText', key: 'title', text: 'Autre' }, facts)
    expect(again.inverse).toEqual({ op: 'setText', key: 'title', text: 'Nos 30 ans' })
    expect(must(set.draft, set.inverse, facts).draft.edits.texts).toEqual({})
  })

  it.each([
    ['title', 81],
    ['subtitle', 81],
    ['back', 201],
    ['thanksTitle', 121],
    ['endNote', 301],
  ] as const)('refuses a %s of %i characters and an empty one', (key, length) => {
    expect(refused(draft, { op: 'setText', key, text: 'a'.repeat(length) }, facts)).toBe(INVALID)
    expect(refused(draft, { op: 'setText', key, text: '  ' }, facts)).toBe(INVALID)
    const ok = must(draft, { op: 'setText', key, text: 'a'.repeat(length - 1) }, facts)
    expect(ok.draft.edits.texts[key]).toHaveLength(length - 1)
  })

  it('writes a chapter title and subtitle, and undoes them', () => {
    const chapter = (text: string | null, field: 'title' | 'subtitle' = 'title'): BookEdit => ({
      op: 'setChapterText',
      chapter: 0,
      field,
      text,
    })
    const one = must(draft, chapter('Le cocktail'), facts)
    expect(one.draft.edits.chapters).toEqual({ 0: { title: 'Le cocktail' } })
    const two = must(one.draft, chapter('Jusqu’au dîner', 'subtitle'), facts)
    expect(two.draft.edits.chapters[0]).toEqual({
      title: 'Le cocktail',
      subtitle: 'Jusqu’au dîner',
    })
    expect(must(two.draft, two.inverse, facts).draft.edits.chapters).toEqual({
      0: { title: 'Le cocktail' },
    })
    expect(must(one.draft, one.inverse, facts).draft.edits.chapters).toEqual({})
    expect(refused(draft, { ...chapter('x'), chapter: 99 } as BookEdit, facts)).toBe(INVALID)
    expect(refused(draft, chapter('a'.repeat(61)), facts)).toBe(INVALID)
    expect(refused(draft, chapter('a'.repeat(81), 'subtitle'), facts)).toBe(INVALID)
    expect(
      must(draft, chapter('a'.repeat(80), 'subtitle'), facts).draft.edits.chapters[0],
    ).toBeDefined()
  })

  it('writes a dedication within 400 + 60 characters, and undoes it', () => {
    const dedication = (text: string, signature: string): BookEdit => ({
      op: 'setDedication',
      value: { text, signature },
    })
    const set = must(draft, dedication('Pour vous', 'Léa'), facts)
    expect(set.draft.edits.dedication).toEqual({ text: 'Pour vous', signature: 'Léa' })
    expect(must(set.draft, set.inverse, facts).draft.edits.dedication).toBeNull()
    expect(refused(draft, dedication('a'.repeat(401), ''), facts)).toBe(INVALID)
    expect(refused(draft, dedication('', ''), facts)).toBe(INVALID)
    expect(refused(draft, dedication('a', 'a'.repeat(61)), facts)).toBe(INVALID)
    const longest = must(draft, dedication('a'.repeat(400), 'a'.repeat(60)), facts)
    expect(longest.draft.edits.dedication).not.toBeNull()
    expect(
      must(set.draft, { op: 'setDedication', value: null }, facts).draft.edits.dedication,
    ).toBeNull()
  })

  it('writes the host’s own caption or hides the guest’s, and undoes it', () => {
    const id = photosOf(draft)[0]!
    const caption = (value: BookCaptionEdit | null): BookEdit => ({
      op: 'setCaption',
      photoId: id,
      caption: value,
    })
    const own = must(draft, caption({ mode: 'own', text: 'Ma légende' }), facts)
    expect(own.draft.edits.captions[id]).toEqual({ mode: 'own', text: 'Ma légende' })
    const hidden = must(own.draft, caption({ mode: 'hidden' }), facts)
    expect(hidden.inverse).toEqual(caption({ mode: 'own', text: 'Ma légende' }))
    expect(must(own.draft, own.inverse, facts).draft.edits.captions).toEqual({})
    expect(refused(draft, caption({ mode: 'own', text: 'a'.repeat(141) }), facts)).toBe(INVALID)
    expect(refused(draft, caption({ mode: 'own', text: ' ' }), facts)).toBe(INVALID)
    const unknown: BookEdit = { op: 'setCaption', photoId: 'nope' as PhotoId, caption: null }
    expect(refused(draft, unknown, facts)).toBe(INVALID)
  })

  it('never copies a guest caption into the draft: only the host’s state is kept', () => {
    const id = photosOf(draft)[0]!
    const done = must(draft, { op: 'setCaption', photoId: id, caption: { mode: 'hidden' } }, facts)
    expect(done.draft.edits.captions).toEqual({ [id]: { mode: 'hidden' } })
    expect(JSON.stringify(done.draft.plan)).not.toMatch(/caption/i)
  })

  it('sets a focal point inside the photograph only, and undoes it', () => {
    const id = photosOf(draft)[0]!
    const focal = (x: number, y: number): BookEdit => ({
      op: 'setFocal',
      photoId: id,
      focal: { x, y },
    })
    const set = must(draft, focal(0.2, 0.8), facts)
    expect(set.draft.edits.focal[id]).toEqual({ x: 0.2, y: 0.8 })
    expect(must(set.draft, set.inverse, facts).draft.edits.focal).toEqual({})
    for (const [x, y] of [
      [-0.1, 0.5],
      [1.1, 0.5],
      [0.5, -1],
      [0.5, 2],
    ] as const) {
      expect(refused(draft, focal(x, y), facts)).toBe(INVALID)
    }
    expect(must(draft, focal(0, 1), facts).draft.edits.focal[id]).toEqual({ x: 0, y: 1 })
    const zoomed = (zoom: number): BookEdit => ({
      op: 'setFocal',
      photoId: id,
      focal: { x: 0.5, y: 0.5, zoom },
    })
    expect(must(draft, zoomed(2), facts).draft.edits.focal[id]).toEqual({ x: 0.5, y: 0.5, zoom: 2 })
    expect(must(draft, zoomed(1), facts).draft.edits.focal[id]).toEqual({ x: 0.5, y: 0.5, zoom: 1 })
    expect(must(draft, zoomed(3), facts).draft.edits.focal[id]).toEqual({ x: 0.5, y: 0.5, zoom: 3 })
    expect(refused(draft, zoomed(0.9), facts)).toBe(INVALID)
    expect(refused(draft, zoomed(3.1), facts)).toBe(INVALID)
    const unknown: BookEdit = { op: 'setFocal', photoId: 'nope' as PhotoId, focal: null }
    expect(refused(draft, unknown, facts)).toBe(INVALID)
  })

  it('chooses a cover among the published photographs, in the book or not, and undoes it', () => {
    const out = tray(draft, facts)[0] ?? photosOf(draft)[1]!
    const set = must(draft, { op: 'setCover', photoId: out }, facts)
    expect(set.draft.edits.coverPhoto).toBe(out)
    expect(must(set.draft, set.inverse, facts).draft.edits.coverPhoto).toBeNull()
    expect(
      must(set.draft, { op: 'setCover', photoId: null }, facts).draft.edits.coverPhoto,
    ).toBeNull()
    expect(refused(draft, { op: 'setCover', photoId: 'nope' as PhotoId }, facts)).toBe(INVALID)
  })

  it('leaves a yellow point as it is, and takes it back', () => {
    const key = proofKey('dpi', [photosOf(draft)[0]!])
    const set = must(draft, { op: 'ackProof', key }, facts)
    expect(set.draft.acks).toEqual([key])
    expect(must(set.draft, { op: 'ackProof', key }, facts).draft.acks).toEqual([key])
    expect(must(set.draft, set.inverse, facts).draft.acks).toEqual([])
  })
})

describe('applyBookEdit: the arrangement of the pages', () => {
  const { draft, facts } = draftCase(21, 'classique', { selection: { kind: 'best', target: 60 } })

  it('swaps two photographs of one page and of two pages, and undoes it', () => {
    const page = pairPage(draft)
    const [a, b] = page.slots.map((s) => s.photoId)
    const here = { page: idOf(page), slot: 0 }
    const same = roundTrip(draft, { op: 'swapSlots', a: here, b: { ...here, slot: 1 } }, facts)
    expect(pairPage(same).slots.map((s) => s.photoId)).toEqual([b, a])
    const other = singles(draft)[0]!
    const across = roundTrip(
      draft,
      { op: 'swapSlots', a: here, b: { page: idOf(other), slot: 0 } },
      facts,
    )
    expect(across.plan.pages.find((p) => idOf(p) === idOf(other))!.slots[0]!.photoId).toBe(a)
    expect(photosOf(across).sort()).toEqual(photosOf(draft).sort())
  })

  it('refuses to swap a slot that is not there or a page that is not rearranged', () => {
    const here = { page: idOf(pairPage(draft)), slot: 0 }
    const stats = { page: idOf(draft.plan.pages.find((p) => p.template === 'stats')!), slot: 0 }
    const swap = (a: typeof here, b: typeof here): BookEdit => ({ op: 'swapSlots', a, b })
    expect(refused(draft, swap(here, { ...here, slot: 9 }), facts)).toBe(INVALID)
    expect(refused(draft, swap({ ...here, page: 'nope' }, here), facts)).toBe(INVALID)
    expect(refused(draft, swap(stats, here), facts)).toBe(INVALID)
    expect(refused(draft, swap(here, stats), facts)).toBe(INVALID)
    const favourites = draft.plan.pages.find((p) => p.template === 'favourites')
    if (favourites !== undefined) {
      expect(refused(draft, swap({ page: idOf(favourites), slot: 0 }, here), facts)).toBe(INVALID)
    }
  })

  it('replaces a photograph by one of the tray, which goes back to the tray', () => {
    const page = singles(draft)[0]!
    const old = page.slots[0]!.photoId
    const fresh = tray(draft, facts)[0]!
    const after = roundTrip(
      draft,
      { op: 'replacePhoto', page: idOf(page), slot: 0, photoId: fresh },
      facts,
    )
    expect(photosOf(after)).toContain(fresh)
    expect(tray(after, facts)).toContain(old)
    expect(after.edits.removedPhotos).toEqual([])
  })

  it('refuses to replace by a photograph already in the book or unknown, or in a slot that is not there', () => {
    const page = idOf(singles(draft)[0]!)
    const replace = (slot: number, photoId: PhotoId, at = page): BookEdit => ({
      op: 'replacePhoto',
      page: at,
      slot,
      photoId,
    })
    expect(refused(draft, replace(0, singles(draft)[1]!.slots[0]!.photoId), facts)).toBe(INVALID)
    expect(refused(draft, replace(0, 'nope' as PhotoId), facts)).toBe(INVALID)
    expect(refused(draft, replace(4, tray(draft, facts)[0]!), facts)).toBe(INVALID)
    expect(
      refused(draft, replace(0, tray(draft, facts)[0]!, idOf(draft.plan.pages[0]!)), facts),
    ).toBe(INVALID)
  })

  it('removes a photograph from the book, keeps it in the album, restores it from the tray', () => {
    const id = pairPage(draft).slots[0]!.photoId
    const after = roundTrip(draft, { op: 'removePhoto', photoId: id }, facts)
    expect(photosOf(after)).not.toContain(id)
    expect(after.edits.removedPhotos).toEqual([id])
    expect(facts.photos.has(id)).toBe(true)
    expect(refused(after, { op: 'removePhoto', photoId: id }, facts)).toBe(INVALID)
    const back = must(after, { op: 'restorePhoto', photoId: id }, facts)
    expect(back.draft.edits.removedPhotos).toEqual([])
    expect(photosOf(back.draft)).not.toContain(id)
    expect(refused(draft, { op: 'restorePhoto', photoId: id }, facts)).toBe(INVALID)
    expect(refused(draft, { op: 'removePhoto', photoId: tray(draft, facts)[0]! }, facts)).toBe(
      INVALID,
    )
  })

  it('gives a removed photograph the place of another: it is removed no more, its neighbour stays', () => {
    const id = singles(draft)[0]!.slots[0]!.photoId
    const removed = must(draft, { op: 'removePhoto', photoId: id }, facts).draft
    const page = pairPage(removed)
    const edit: BookEdit = { op: 'replacePhoto', page: idOf(page), slot: 0, photoId: id }
    const after = roundTrip(removed, edit, facts)
    expect(after.edits.removedPhotos).toEqual([])
    expect(after.plan.pages.find((p) => idOf(p) === idOf(page))!.slots).toEqual([
      { photoId: id },
      page.slots[1],
    ])
  })

  it('undoes the return of a removed photograph, and redoes it', () => {
    const id = pairPage(draft).slots[0]!.photoId
    const removed = must(draft, { op: 'removePhoto', photoId: id }, facts)
    const without = removed.draft
    const back = must(without, { op: 'restorePhoto', photoId: id }, facts)
    const undone = must(back.draft, back.inverse, facts)
    expect(undone.draft.edits.removedPhotos).toEqual([id])
    expect(shapeOf(undone.draft)).toBe(shapeOf(without))
    const redone = must(undone.draft, { op: 'restorePhoto', photoId: id }, facts)
    expect(shapeOf(redone.draft)).toBe(shapeOf(back.draft))
    expect(shapeOf(must(undone.draft, undone.inverse, facts).draft)).toBe(shapeOf(back.draft))
    // The gesture before it still undoes: the photograph is on its page again.
    expect(shapeOf(must(undone.draft, removed.inverse, facts).draft)).toBe(shapeOf(draft))
  })

  it('puts photographs of the tray on pages, after a page, and undoes it', () => {
    const after = idOf(pairPage(draft))
    const ids = tray(draft, facts).slice(0, 3)
    const done = roundTrip(draft, { op: 'addPhotoPage', after, photoIds: ids }, facts)
    expect(photosOf(done)).toEqual(expect.arrayContaining(ids))
    expect(done.pageSeq).toBeGreaterThan(draft.pageSeq)
    const eight = tray(draft, facts).slice(0, 8)
    const six = roundTrip(draft, { op: 'addPhotoPage', after, photoIds: eight }, facts)
    expect(photosOf(six)).toHaveLength(photosOf(draft).length + 8)
  })

  it('refuses a new page that repeats a photograph, cites an unknown one, is empty or sits after the end', () => {
    const after = idOf(pairPage(draft))
    const free = tray(draft, facts)[0]!
    const add = (photoIds: PhotoId[], at = after): BookEdit => ({
      op: 'addPhotoPage',
      after: at,
      photoIds,
    })
    expect(refused(draft, add([pairPage(draft).slots[0]!.photoId]), facts)).toBe(INVALID)
    expect(refused(draft, add([free, free]), facts)).toBe(INVALID)
    expect(refused(draft, add([]), facts)).toBe(INVALID)
    expect(refused(draft, add(['nope' as PhotoId]), facts)).toBe(INVALID)
    expect(refused(draft, add([free], 'nope'), facts)).toBe(INVALID)
    expect(refused(draft, add([free], idOf(draft.plan.pages.at(-1)!)), facts)).toBe(INVALID)
  })

  it('takes a removed photograph back onto a new page', () => {
    const id = pairPage(draft).slots[0]!.photoId
    const removed = must(draft, { op: 'removePhoto', photoId: id }, facts).draft
    const edit: BookEdit = { op: 'addPhotoPage', after: idOf(pairPage(removed)), photoIds: [id] }
    const added = must(removed, edit, facts)
    expect(added.draft.edits.removedPhotos).toEqual([])
    expect(photosOf(added.draft)).toContain(id)
  })

  it('deletes a page of photographs (they go back to the tray) and refuses any other', () => {
    const page = pairPage(draft)
    const after = roundTrip(draft, { op: 'deletePage', page: idOf(page) }, facts)
    for (const slot of page.slots) expect(tray(after, facts)).toContain(slot.photoId)
    expect(refused(draft, { op: 'deletePage', page: idOf(draft.plan.pages[0]!) }, facts)).toBe(
      INVALID,
    )
    expect(refused(draft, { op: 'deletePage', page: 'nope' }, facts)).toBe(INVALID)
  })

  it('recomposes a page with its own photographs', () => {
    const page = pairPage(draft)
    const reset = roundTrip(draft, { op: 'resetPage', page: idOf(page) }, facts)
    expect(
      reset.plan.pages
        .find((p) => idOf(p) === idOf(page))!
        .slots.map((s) => s.photoId)
        .sort(),
    ).toEqual(page.slots.map((s) => s.photoId).sort())
    expect(refused(draft, { op: 'resetPage', page: idOf(draft.plan.pages[0]!) }, facts)).toBe(
      INVALID,
    )
    expect(refused(draft, { op: 'resetPage', page: 'nope' }, facts)).toBe(INVALID)
  })

  it('changes the template of a page among those that fit its photographs, and refuses the others', () => {
    const page = pairPage(draft)
    const other = page.template === 'twoStack' ? 'twoSide' : 'twoStack'
    const result = applyBookEdit(
      draft,
      { op: 'setTemplate', page: idOf(page), template: other },
      facts,
    )
    if (result.ok) {
      const template = (d: BookDraft) => d.plan.pages.find((p) => idOf(p) === idOf(page))!.template
      expect(template(result.value.draft)).toBe(other)
      expect(template(must(result.value.draft, result.value.inverse, facts).draft)).toBe(
        page.template,
      )
    } else expect(result.error.details).toEqual({ reason: 'crop' })
    expect(refused(draft, { op: 'setTemplate', page: idOf(page), template: 'grid4' }, facts)).toBe(
      INVALID,
    )
    expect(
      refused(
        draft,
        { op: 'setTemplate', page: idOf(draft.plan.pages[0]!), template: 'full' },
        facts,
      ),
    ).toBe(INVALID)
    expect(refused(draft, { op: 'setTemplate', page: 'nope', template: 'full' }, facts)).toBe(
      INVALID,
    )
  })

  it("a template that crops too far is accepted with a centre focal point, and the host's own focal point is kept", () => {
    const ratio = (p: PlanPage): number => {
      const fact = facts.photos.get(p.slots[0]!.photoId)!
      return fact.width / fact.height
    }
    const lone = singles(draft).find((p) => ratio(p) < 0.7 || ratio(p) > 1.4)
    expect(lone).toBeDefined()
    const edit: BookEdit = { op: 'setTemplate', page: idOf(lone!), template: 'full' }
    const before = applyBookEdit(draft, edit, facts)
    if (!before.ok) throw new Error('refused')
    expect(before.value.draft.edits.focal[lone!.slots[0]!.photoId]).toEqual({ x: 0.5, y: 0.5 })
    const focus: BookEdit = {
      op: 'setFocal',
      photoId: lone!.slots[0]!.photoId,
      focal: { x: 0.1, y: 0.8 },
    }
    const framed = must(must(draft, focus, facts).draft, edit, facts)
    expect(framed.draft.edits.focal[lone!.slots[0]!.photoId]).toEqual({ x: 0.1, y: 0.8 })
  })
})

/** An album whose guest book has a quote, a message to quote and messages too short and too long to be quoted. */
const guestbookCase = () => {
  for (let seed = 31; seed < 200; seed += 1) {
    const c = draftCase(seed)
    const lengths = [...c.facts.messages.values()].map((m) => m.length)
    const quoted = c.draft.plan.pages.some((p) => p.template === 'quote')
    const onBook = c.draft.plan.pages
      .filter((p) => p.template === 'messages')
      .flatMap((p) => p.messageIds ?? [])
      .filter(
        (id) => c.facts.messages.get(id)!.length >= 40 && c.facts.messages.get(id)!.length <= 280,
      )
    if (quoted && onBook.length > 3 && lengths.some((l) => l < 40) && lengths.some((l) => l > 280))
      return c
  }
  throw new Error('no album with a quote')
}

describe('applyBookEdit: the guest book', () => {
  const { draft, facts } = guestbookCase()
  const onPages = (d: BookDraft): GuestbookEntryId[] =>
    d.plan.pages.filter((p) => p.template === 'messages').flatMap((p) => p.messageIds ?? [])
  const quote = (d: BookDraft) => d.plan.pages.find((p) => p.template === 'quote')
  const quotable = (id: GuestbookEntryId): boolean => {
    const length = facts.messages.get(id)!.length
    return length >= 40 && length <= 280
  }

  it('unticks a message and ticks it again', () => {
    const id = onPages(draft)[3]!
    const off: BookEdit = { op: 'setGuestbook', messageId: id, included: false }
    const on: BookEdit = { ...off, included: true }
    const after = must(draft, off, facts)
    expect(onPages(after.draft)).not.toContain(id)
    expect(after.draft.edits.guestbook.excluded).toEqual([id])
    expect(after.draft.plan.includedMessages).toBe(draft.plan.includedMessages - 1)
    expect(refused(after.draft, off, facts)).toBe(INVALID)
    const back = must(after.draft, on, facts)
    expect(onPages(back.draft)).toContain(id)
    expect(back.draft.edits.guestbook.excluded).toEqual([])
    expect(onPages(must(after.draft, after.inverse, facts).draft)).toContain(id)
    expect(refused(draft, on, facts)).toBe(INVALID)
    expect(refused(draft, { ...on, messageId: 'nope' as GuestbookEntryId }, facts)).toBe(INVALID)
  })

  it('lays the guest book out by the draft’s object when a message is ticked again (spec 49)', () => {
    const postcards = { ...draft, options: { ...draft.options, guestbook: 'postcards' as const } }
    const id = onPages(postcards)[3]!
    const off = must(postcards, { op: 'setGuestbook', messageId: id, included: false }, facts)
    const back = must(off.draft, { op: 'setGuestbook', messageId: id, included: true }, facts)
    const sizes = back.draft.plan.pages
      .filter((p) => p.template === 'messages')
      .map((p) => p.messageIds!.length)
    expect(sizes.length).toBeGreaterThan(1)
    // Two postcards a page, or a long message alone: never the four of the plain page.
    expect(Math.max(...sizes)).toBeLessThanOrEqual(2)
  })

  it('refuses to tick a message when the book already holds 60', () => {
    const base = draftCase(32)
    const ids = [...base.facts.messages.keys()]
    const sixty = ids.length >= 61 ? ids : null
    if (sixty !== null) return
    // Fewer than 61 messages in this album: build the case by faking the facts.
    const extra = Array.from({ length: 61 - ids.length }, (_, i) => `extra${i}` as GuestbookEntryId)
    const known = base.facts.messages.values().next().value!
    const facts61 = {
      ...base.facts,
      messages: new Map([...base.facts.messages, ...extra.map((id) => [id, known] as const)]),
    }
    const full = repairDraft(
      {
        ...base.draft,
        plan: {
          ...base.draft.plan,
          pages: [
            ...base.draft.plan.pages.filter(
              (p) => p.template !== 'messages' && p.template !== 'quote',
            ),
          ].flatMap((p) =>
            p.template === 'thanks'
              ? [
                  ...Array.from({ length: 15 }, (_, i) => ({
                    id: `m${i}`,
                    template: 'messages' as const,
                    slots: [],
                    messageIds: [...facts61.messages.keys()].slice(i * 4, i * 4 + 4),
                  })),
                  p,
                ]
              : [p],
          ),
        },
      },
      facts61,
    )
    const last = [...facts61.messages.keys()][60]!
    expect(refused(full, { op: 'setGuestbook', messageId: last, included: true }, facts61)).toBe(
      INVALID,
    )
  })

  it('quotes another message and returns the old quote to the guest book', () => {
    const page = quote(draft)!
    const old = page.messageIds![0]!
    const next = onPages(draft).find(quotable)!
    const done = roundTrip(draft, { op: 'setQuote', messageId: next }, facts)
    expect(quote(done)!.messageIds).toEqual([next])
    expect(onPages(done)).toContain(old)
    expect(onPages(done)).not.toContain(next)
    expect(done.edits.guestbook.quote).toBe(next)
    const same = must(done, { op: 'setQuote', messageId: next }, facts).draft
    expect(quote(same)!.messageIds).toEqual([next])
    expect(
      must(done, { op: 'setQuote', messageId: null }, facts).draft.edits.guestbook.quote,
    ).toBeNull()
  })

  it('refuses a quote that is unknown, unticked, too short or too long', () => {
    const short = [...facts.messages].find(([, m]) => m.length < 40)![0]
    const long = [...facts.messages].find(([, m]) => m.length > 280)![0]
    const quoteOf = (messageId: GuestbookEntryId): BookEdit => ({ op: 'setQuote', messageId })
    expect(refused(draft, quoteOf('nope' as GuestbookEntryId), facts)).toBe(INVALID)
    expect(refused(draft, quoteOf(short), facts)).toBe(INVALID)
    expect(refused(draft, quoteOf(long), facts)).toBe(INVALID)
    const id = onPages(draft).find(quotable)!
    const unticked = must(
      draft,
      { op: 'setGuestbook', messageId: id, included: false },
      facts,
    ).draft
    expect(refused(unticked, quoteOf(id), facts)).toBe(INVALID)
  })

  it('unticks the quoted message: the quote page takes the next one', () => {
    const old = quote(draft)!.messageIds![0]!
    const after = must(draft, { op: 'setGuestbook', messageId: old, included: false }, facts).draft
    expect(quote(after)?.messageIds?.[0]).not.toBe(old)
    expect(JSON.stringify(after.plan.pages)).not.toContain(`"${old}"`)
  })
})

describe('applyBookEdit: undo cannot bring a removed content back', () => {
  const { draft, facts } = draftCase(41)

  it('does not put back a photograph its guest took back since', () => {
    const id = pairPage(draft).slots[0]!.photoId
    const done = must(draft, { op: 'removePhoto', photoId: id }, facts)
    const gone = withoutPhotos(facts, [id])
    const undone = must(repairDraft(done.draft, gone), done.inverse, gone)
    expect(JSON.stringify(undone.draft)).not.toContain(`"${id}"`)
    expect(draftViolations(undone.draft, gone)).toEqual([])
  })

  it('does not name a photograph its guest took back since the host put it back', () => {
    const id = pairPage(draft).slots[0]!.photoId
    const removed = must(draft, { op: 'removePhoto', photoId: id }, facts)
    const back = must(removed.draft, { op: 'restorePhoto', photoId: id }, facts)
    const gone = withoutPhotos(facts, [id])
    const undone = must(repairDraft(back.draft, gone), back.inverse, gone)
    expect(undone.draft.edits.removedPhotos).toEqual([])
    expect(JSON.stringify(undone.draft)).not.toContain(`"${id}"`)
  })

  it('does not put back a photograph the host removed since', () => {
    const lone = singles(draft)[0]!
    const id = lone.slots[0]!.photoId
    const prev = draft.plan.pages[draft.plan.pages.findIndex((p) => idOf(p) === idOf(lone)) - 1]!
    const deleted = must(draft, { op: 'deletePage', page: idOf(lone) }, facts)
    const removed = { ...deleted.draft, edits: { ...deleted.draft.edits, removedPhotos: [id] } }
    const undone = must(removed, deleted.inverse, facts)
    expect(prev).toBeDefined()
    expect(photosOf(undone.draft)).not.toContain(id)
    expect(undone.draft.edits.removedPhotos).toEqual([id])
  })

  it('answers a conflict when a page the undo names is gone', () => {
    const page = pairPage(draft)
    const edit: BookEdit = {
      op: 'restore',
      after: 'ghost',
      replace: [],
      pages: [],
      edits: {},
      removed: { added: [], dropped: [] },
    }
    expect(refused(draft, edit, facts)).toBe('book.draftConflict')
    expect(refused(draft, { ...edit, after: null, replace: ['ghost'] }, facts)).toBe(
      'book.draftConflict',
    )
    expect(refused(draft, { ...edit, after: idOf(page), replace: [idOf(page)] }, facts)).toBe(
      'book.draftConflict',
    )
    expect(refused(draft, { ...edit, after: null, pages: [page] }, facts)).toBe(
      'book.draftConflict',
    )
  })

  it('restores a region that starts the book', () => {
    const first = draft.plan.pages[0]!
    const restore: BookEdit = {
      op: 'restore',
      after: null,
      replace: [idOf(first)],
      pages: [first],
      edits: {},
      removed: { added: [], dropped: [] },
    }
    const back = must(draft, restore, facts)
    expect(idOf(back.draft.plan.pages[0]!)).toBe(idOf(first))
  })
})

describe('properties: any operation, in any style', () => {
  it.each(BOOK_STYLES)('keeps the invariants and undoes itself in %s', (style) => {
    for (const seed of [101, 102, 103]) {
      const { draft: start, facts } = draftCase(seed, style)
      const random = seeded(seed)
      let draft = start
      for (let step = 0; step < 25; step += 1) {
        const pages = draft.plan.pages
        const pick = <T>(list: readonly T[]): T | undefined =>
          list[Math.floor(random() * list.length)]
        const page = pick(pages)!
        const free = tray(draft, facts)
        const candidates: BookEdit[] = [
          { op: 'removePhoto', photoId: pick(photosOf(draft)) ?? ('x' as PhotoId) },
          { op: 'restorePhoto', photoId: pick(draft.edits.removedPhotos) ?? ('x' as PhotoId) },
          { op: 'deletePage', page: idOf(page) },
          { op: 'resetPage', page: idOf(page) },
          {
            op: 'addPhotoPage',
            after: idOf(page),
            photoIds: free.slice(0, 1 + Math.floor(random() * 6)),
          },
          {
            op: 'replacePhoto',
            page: idOf(page),
            slot: 0,
            photoId: pick(free) ?? ('x' as PhotoId),
          },
          {
            op: 'swapSlots',
            a: { page: idOf(page), slot: 0 },
            b: { page: idOf(pick(pages)!), slot: 0 },
          },
          {
            op: 'setTemplate',
            page: idOf(page),
            template: pick(['full', 'single', 'twoStack', 'twoSide', 'grid4', 'heroTwo'] as const)!,
          },
          {
            op: 'setGuestbook',
            messageId: pick([...facts.messages.keys()])!,
            included: random() < 0.5,
          },
        ]
        const edit = pick(candidates)!
        const result = applyBookEdit(draft, edit, facts)
        if (!result.ok) continue
        expect(draftViolations(result.value.draft, facts), `${style} ${seed} ${edit.op}`).toEqual(
          [],
        )
        const back = applyBookEdit(result.value.draft, result.value.inverse, facts)
        expect(back.ok).toBe(true)
        if (back.ok)
          expect(shapeOf(back.value.draft), `${style} ${seed} ${edit.op}`).toBe(shapeOf(draft))
        draft = result.value.draft
      }
    }
  })
})

describe('repairDraft: a content that went (4.5)', () => {
  const { draft, facts } = findCase(
    (c) =>
      c.draft.plan.chapters.length >= 3 &&
      c.draft.plan.pages.some((p) => p.template === 'favourites') &&
      c.facts.messages.size > 8,
  )
  const noRest = (d: BookDraft, id: string): void =>
    expect(JSON.stringify(d)).not.toContain(`"${id}"`)

  it('is the draft itself when nothing went', () => {
    const repaired = repairDraft(draft, facts)
    expect(shapeOf(repaired)).toBe(shapeOf(draft))
    expect(repaired.notices).toEqual([])
  })

  it('takes a photograph out of every field and redoes its page', () => {
    const page = pairPage(draft)
    const id = page.slots[0]!.photoId
    let edited = must(
      draft,
      { op: 'setCaption', photoId: id, caption: { mode: 'own', text: 'x' } },
      facts,
    ).draft
    edited = must(edited, { op: 'setFocal', photoId: id, focal: { x: 0.1, y: 0.1 } }, facts).draft
    edited = must(edited, { op: 'setCover', photoId: id }, facts).draft
    edited = must(edited, { op: 'ackProof', key: proofKey('dpi', [id]) }, facts).draft
    const gone = withoutPhotos(facts, [id])
    const repaired = repairDraft(edited, gone)
    noRest(repaired, id)
    expect(repaired.edits.coverPhoto).toBeNull()
    expect(repaired.notices.map((n) => n.key)).toEqual([
      `refreshed:${idOf(page)}`,
      'cover:reset',
      'photo:removed',
    ])
    expect(repaired.plan.pages.find((p) => idOf(p) === idOf(page))!.slots).toHaveLength(1)
    expect(draftViolations(repaired, gone)).toEqual([])
    expect(repairDraft(repaired, gone).notices).toEqual(repaired.notices)
    expect(repaired.notices.find((n) => n.kind === 'photoRemoved')).toEqual({
      key: 'photo:removed',
      kind: 'photoRemoved',
    })
  })

  it('fails closed: a photograph absent from the facts leaves even when nobody said so, and an id given leaves too', () => {
    const id = photosOf(draft)[5]!
    noRest(repairDraft(draft, withoutPhotos(facts, [id])), id)
    const told = repairDraft(draft, facts, { photoIds: [id] })
    noRest(told, id)
    expect(told.plan.selectedCount).toBe(draft.plan.selectedCount - 1)
  })

  it('removes a page whose only photograph went, and the favourites that fall under 3', () => {
    const lone = singles(draft)[0]!
    const id = lone.slots[0]!.photoId
    const repaired = repairDraft(draft, withoutPhotos(facts, [id]))
    expect(repaired.plan.pages.some((p) => idOf(p) === idOf(lone))).toBe(false)
    expect(repaired.notices.some((n) => n.pageId === idOf(lone))).toBe(false)
    const fav = draft.plan.pages.find((p) => p.template === 'favourites')!
    const two = fav.slots.slice(0, fav.slots.length - 2).map((s) => s.photoId)
    const out = repairDraft(draft, withoutPhotos(facts, two))
    expect(out.plan.pages.some((p) => p.template === 'favourites')).toBe(false)
    expect(out.plan.favouritesPage).toBeNull()
  })

  it('refills an opening with the best photograph of its chapter', () => {
    const lead = draft.plan.pages.find((p) => p.chapter !== undefined && p.slots.length > 0)!
    const id = lead.slots[0]!.photoId
    const gone = withoutPhotos(facts, [id])
    const repaired = repairDraft(draft, gone)
    const after = repaired.plan.pages.find((p) => idOf(p) === idOf(lead))!
    expect(after.slots).toHaveLength(1)
    expect(after.slots[0]!.photoId).not.toBe(id)
    expect(photosOf(repaired).filter((p) => p === after.slots[0]!.photoId)).toHaveLength(1)
    expect(draftViolations(repaired, gone)).toEqual([])
    expect(repaired.notices.map((n) => n.key)).toContain(`refreshed:${idOf(lead)}`)
  })

  it('drops a chapter that has no photograph left, and renumbers the next ones and their titles', () => {
    let edited = must(
      draft,
      { op: 'setChapterText', chapter: 1, field: 'title', text: 'Deuxième' },
      facts,
    ).draft
    edited = must(
      edited,
      { op: 'setChapterText', chapter: 0, field: 'title', text: 'Premier' },
      facts,
    ).draft
    const owned = (d: BookDraft): Record<number, PhotoId[]> => {
      let current: number | null = null
      const out: Record<number, PhotoId[]> = {}
      for (const p of d.plan.pages) {
        if (p.chapter !== undefined) current = p.chapter
        if (['favourites', 'messages', 'thanks', 'end'].includes(p.template)) current = null
        if (current !== null) (out[current] ??= []).push(...p.slots.map((s) => s.photoId))
      }
      return out
    }
    const gone = withoutPhotos(facts, owned(edited)[0]!)
    const repaired = repairDraft(edited, gone)
    expect(repaired.plan.chapters).toHaveLength(edited.plan.chapters.length - 1)
    expect(repaired.plan.chapters.map((c) => c.index)).toEqual(
      repaired.plan.chapters.map((_, i) => i),
    )
    expect(repaired.edits.chapters[0]).toEqual({ title: 'Deuxième' })
    expect(draftViolations(repaired, gone)).toEqual([])
    const alone = repairDraft(edited, withoutPhotos(facts, Object.values(owned(edited)).flat()))
    expect(alone.plan.chapters).toEqual([])
    expect(alone.plan.pages.some((p) => p.template === 'contents')).toBe(false)
  })

  it('takes a message out of the guest book, the exclusions, the quote and the points', () => {
    const id = draft.plan.pages.find((p) => p.template === 'messages')!.messageIds![0]!
    const edited = must(draft, { op: 'setGuestbook', messageId: id, included: false }, facts).draft
    const repaired = repairDraft(edited, withoutMessages(facts, [id]))
    noRest(repaired, id)
    noRest(repairDraft(draft, facts, { messageIds: [id] }), id)
    const quoted = draft.plan.pages.find((p) => p.template === 'quote')!.messageIds![0]!
    const out = repairDraft(draft, withoutMessages(facts, [quoted]))
    noRest(out, quoted)
    expect(out.plan.pages.some((p) => p.template === 'quote')).toBe(true)
    const set = must(draft, { op: 'setQuote', messageId: quoted }, facts).draft
    expect(repairDraft(set, withoutMessages(facts, [quoted])).edits.guestbook.quote).toBeNull()
  })

  it('turns a quote page into a blank when no message can replace it, and empties the guest book', () => {
    const all = [...facts.messages.keys()]
    const bare = withoutMessages(facts, all)
    const out = repairDraft(draft, bare)
    expect(out.plan.pages.some((p) => p.template === 'messages' || p.template === 'quote')).toBe(
      false,
    )
    expect(out.plan.guestbookPage).toBeNull()
    expect(draftViolations(out, bare)).toEqual([])
  })

  it('takes a contact sheet and a sticker page down to the photographs that remain', () => {
    for (const style of ['planche', 'collection'] as const) {
      const c = draftCase(61, style)
      const sheet = c.draft.plan.pages.find(
        (p) => p.template === 'contactSheet' || p.template === 'sticker6',
      )!
      const id = sheet.slots[0]!.photoId
      const gone = withoutPhotos(c.facts, [id])
      const out = repairDraft(c.draft, gone)
      expect(JSON.stringify(out)).not.toContain(`"${id}"`)
      expect(draftViolations(out, gone)).toEqual([])
      const all = withoutPhotos(
        c.facts,
        sheet.slots.map((s) => s.photoId),
      )
      const empty = repairDraft(c.draft, all)
      expect(empty.plan.pages.find((p) => idOf(p) === idOf(sheet))?.slots ?? []).toEqual([])
    }
  })

  it('keeps a page of empty cases when its stickers go', () => {
    const c = findCase(
      (x) => x.draft.plan.pages.some((p) => p.empties !== undefined),
      'collection',
      { emptyCases: true, selection: { kind: 'best', target: 60 } },
    )
    const page = c.draft.plan.pages.find((p) => p.empties !== undefined)!
    const out = repairDraft(
      c.draft,
      withoutPhotos(
        c.facts,
        page.slots.map((s) => s.photoId),
      ),
    )
    expect(out.plan.pages.some((p) => idOf(p) === idOf(page))).toBe(true)
  })
})

describe('recomputePlanSummary and repaginate', () => {
  const { draft, facts } = draftCase(71)

  it('rebuilds the summary from the pages: first pages, counts, hours, hearts, photographers', () => {
    const wrong = {
      ...draft.plan,
      selectedCount: 0,
      hearts: {},
      photographers: [],
      favouritesPage: 99,
      guestbookPage: 99,
      includedMessages: 0,
      extraMessages: 0,
      chapters: draft.plan.chapters.map((c) => ({
        ...c,
        firstPage: 1,
        photoCount: 0,
        startMs: 0,
        endMs: 0,
      })),
    }
    expect(recomputePlanSummary(wrong, facts, true)).toEqual(draft.plan)
  })

  it('gives a draft the counts of the pass before summing it, so the messages left over are the present ones', () => {
    const counts = { ...draft.plan.counts, photos: 7, hearts: 40, messages: 999 }

    const plan = withPresentCounts(draft.plan, counts, facts, true)

    expect(plan.counts).toEqual(counts)
    expect(plan.extraMessages).toBe(999 - plan.includedMessages)
  })

  it('has no extra messages when the guest book is off, and keeps a chapter with no photograph as it was', () => {
    const counts = { ...draft.plan.counts, messages: 999 }
    expect(recomputePlanSummary({ ...draft.plan, counts }, facts, false).extraMessages).toBe(0)
    const more = recomputePlanSummary({ ...draft.plan, counts }, facts, true)
    expect(more.extraMessages).toBe(999 - more.includedMessages)
    const bare = draft.plan.pages.filter((p) => p.chapter === undefined && p.slots.length === 0)
    const stripped = recomputePlanSummary({ ...draft.plan, pages: bare }, facts, true)
    expect(stripped.chapters.map((c) => c.photoCount)).toEqual(draft.plan.chapters.map(() => 0))
    expect(stripped.chapters[0]!.startMs).toBe(draft.plan.chapters[0]!.startMs)
    expect(stripped.chapters[0]!.firstPage).toBe(draft.plan.chapters[0]!.firstPage)
  })

  it('puts a blank page before an opening on an odd page, and one before the thanks', () => {
    const noBlanks = draft.plan.pages.filter((p) => p.template !== 'blank')
    const cut = noBlanks.filter((p) => p !== noBlanks[5])
    const out = repaginate(cut, { next: 5000 }, true)
    expect(out.some((p) => p.template === 'blank')).toBe(true)
    const violations = draftViolations({ ...draft, plan: { ...draft.plan, pages: out } }, facts)
    expect(violations.filter((v) => v.startsWith('parity'))).toEqual([])
  })
})

describe('numbers that count a double page for two (mutation: summary kept an index)', () => {
  it('gives the favourites and the guest book the number of their page after a double page', () => {
    const c = findCase((x) => {
      const pages = x.draft.plan.pages
      const wide = pages.findIndex((p) => p.template === 'wide')
      return (
        wide !== -1 &&
        x.draft.plan.favouritesPage !== null &&
        pages.findIndex((p) => p.template === 'favourites') > wide
      )
    }, 'magazine')
    const { plan } = c.draft
    const stale = { ...plan, favouritesPage: 1, guestbookPage: 1 }
    const fresh = recomputePlanSummary(stale, c.facts, true)
    expect(fresh.favouritesPage).toBe(plan.favouritesPage)
    expect(fresh.favouritesPage).toBeGreaterThan(
      plan.pages.findIndex((p) => p.template === 'favourites') + 1,
    )
  })
})

describe('the inverse of a focal point put over another', () => {
  it('gives the first one back, not none', () => {
    const { draft, facts } = draftCase(71)
    const photoId = draft.plan.pages.find((p) => p.template === 'single')!.slots[0]!.photoId
    const first = must(draft, { op: 'setFocal', photoId, focal: { x: 0.2, y: 0.3 } }, facts).draft
    const second = applyBookEdit(
      first,
      { op: 'setFocal', photoId, focal: { x: 0.8, y: 0.9 } },
      facts,
    )
    if (!second.ok) throw new Error('refused')
    expect(second.value.inverse).toEqual({ op: 'setFocal', photoId, focal: { x: 0.2, y: 0.3 } })
    const back = must(second.value.draft, second.value.inverse, facts).draft
    expect(back.edits.focal[photoId]).toEqual({ x: 0.2, y: 0.3 })
  })
})

describe('repairDraft: programme titles (spec 47, PR 6)', () => {
  it('keeps a chapter’s moment while its first photograph stays, and drops it when that photograph leaves', () => {
    const photos = Array.from({ length: 30 }, (_, i) =>
      makePhoto({ minute: i < 15 ? i : 200 + i, guestId: guest(i + 1) }),
    )
    const input = { photos, messages: [], counts: COUNTS }
    const second = composeBook(input, OPTIONS).chapters[1]!
    const draft = createDraft(
      { ...input, programme: [{ id: 'aaaaaaaa', atMs: second.startMs }] },
      OPTIONS,
      new Date(0),
    )
    const facts = factsOf(input)
    expect(repairDraft(draft, facts).plan.chapters[1]!.programmeMomentId).toBe('aaaaaaaa')
    const first = photos.find((photo) => photo.createdAt.getTime() === second.startMs)!
    const later = repairDraft(draft, withoutPhotos(facts, [first.id]))
    expect(later.plan.chapters[1]!.startMs).toBeGreaterThan(second.startMs)
    expect(later.plan.chapters[1]!.programmeMomentId).toBeUndefined()
  })
})

describe('applyBookEdit: a template that would crop too far (spec 47 UAT)', () => {
  /** A photo page and a template of its count that `templateFits` refuses without a focal point. */
  const tooTight = () => {
    for (let seed = 1; seed < 40; seed++) {
      const { draft, facts } = draftCase(seed)
      for (const page of draft.plan.pages) {
        const ids = page.slots.map((slot) => slot.photoId)
        if (ids.length < 2 || !isPhotoPageOf(page)) continue
        for (const template of templatesFor(draft, ids.length)) {
          const framed = must(
            draft,
            { op: 'setFocal', photoId: ids[0]!, focal: { x: 0.2, y: 0.9 } },
            facts,
          ).draft
          if (template !== page.template && !templateFits(framed, template, ids, facts)) {
            return { draft, facts, page, template, ids }
          }
        }
      }
    }
    throw new Error('no too-tight template in the fixtures')
  }
  const isPhotoPageOf = (page: PlanPage): boolean =>
    page.chapter === undefined && page.template !== 'favourites' && page.template !== 'contactSheet'

  it('accepts it with a centre focal point for the photographs the host has not framed, and undoes both', () => {
    const { draft, facts, page, template, ids } = tooTight()
    const framed = ids[0]!
    const start = must(
      draft,
      { op: 'setFocal', photoId: framed, focal: { x: 0.2, y: 0.9 } },
      facts,
    ).draft
    const done = must(start, { op: 'setTemplate', page: idOf(page), template }, facts)
    expect(done.draft.plan.pages.find((p) => idOf(p) === idOf(page))!.template).toBe(template)
    expect(done.draft.edits.focal[framed]).toEqual({ x: 0.2, y: 0.9 })
    for (const id of ids.slice(1)) expect(done.draft.edits.focal[id]).toEqual({ x: 0.5, y: 0.5 })
    expect(templateFits(done.draft, template, ids, facts)).toBe(true)
    expect(shapeOf(must(done.draft, done.inverse, facts).draft)).toBe(shapeOf(start))
  })
})
