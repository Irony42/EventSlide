import { describe, expect, it } from 'vitest'
import type { GuestbookEntryId, PhotoId } from '../shared/ids'
import { idOf, type BookDraft } from './bookDraft'
import { applyBookEdit, draftViolations, recomputePlanSummary, type BookEdit } from './bookEditPlan'
import { BOOK_MAX_MESSAGES, BOOK_MAX_TEXT_PAGES, maxDraftPages } from './bookLimits'
import { MISSION_MAX_SHEET } from './bookMissions'
import type { PlanPage } from './bookPlan'
import type { TemplateId } from './bookTemplates'
import { findCase, withoutPhotos } from './testing/draftFixtures'

/**
 * The size of a draft follows the album, never the number of operations sent: a `restore` brings its pages from the request,
 * and everything else reads the whole plan at each operation.
 */

// A book that leaves photographs of the album out, so that the album can shrink without the pages changing.
const { draft, facts } = findCase(
  (c) => c.draft.plan.chapters.length >= 2 && c.facts.photos.size - c.draft.plan.selectedCount >= 8,
  'classique',
  { selection: { kind: 'best', target: 60 } },
)
const ceiling = maxDraftPages(facts.photos.size)

const beforeThanks = (d: BookDraft): string =>
  idOf(d.plan.pages[d.plan.pages.findIndex((page) => page.template === 'thanks') - 1]!)
const restore = (d: BookDraft, pages: readonly PlanPage[], replace: string[] = []): BookEdit => ({
  op: 'restore',
  after: beforeThanks(d),
  replace,
  pages,
  edits: {},
  removed: { added: [], dropped: [] },
})
/** `count` openings with nothing on them, under ids the draft has already given out. */
const openings = (from: number, count: number): PlanPage[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `p${from + i}`,
    template: 'chapter',
    slots: [],
    chapter: 0,
  }))
const withFreeIds = (count: number): { readonly d: BookDraft; readonly from: number } => ({
  d: { ...draft, pageSeq: draft.pageSeq + count },
  from: draft.pageSeq,
})
const reasonOf = (d: BookDraft, edit: BookEdit, f = facts): unknown => {
  const result = applyBookEdit(d, edit, f)
  return result.ok ? null : result.error.details
}

describe('the number of pages of a draft', () => {
  it('stops at the ceiling of the album, however many restores are sent', () => {
    const { d, from } = withFreeIds(5000)
    let current = d
    let refused: unknown = null
    for (let sent = 0; sent < 50 && refused === null; sent += 1) {
      const result = applyBookEdit(
        current,
        restore(current, openings(from + sent * 100, 100)),
        facts,
      )
      if (result.ok) current = result.value.draft
      else refused = result.error.details
    }

    expect(refused).toEqual({ reason: 'pages' })
    expect(current.plan.pages.length).toBeLessThanOrEqual(ceiling)
    expect(current.plan.pages.length).toBeGreaterThan(ceiling - 102)
  })

  it('leaves a draft already past the ceiling editable, as long as it does not grow', () => {
    const { d, from } = withFreeIds(1000)
    const room = ceiling - d.plan.pages.length - 2
    const full = applyBookEdit(d, restore(d, openings(from, room)), facts)
    if (!full.ok) throw new Error('fixture')
    const big = full.value.draft
    // The album lost photographs that are on no page: its ceiling is lower than the draft now.
    const used = new Set(big.plan.pages.flatMap((page) => page.slots.map((slot) => slot.photoId)))
    const free = [...facts.photos.keys()].filter((id) => !used.has(id))
    const smaller = withoutPhotos(facts, free)
    expect(big.plan.pages.length).toBeGreaterThan(maxDraftPages(smaller.photos.size))

    const spare = from + room
    expect(reasonOf(big, { op: 'setText', key: 'title', text: 'Léa' }, smaller)).toBeNull()
    expect(reasonOf(big, restore(big, [], [`p${from}`, `p${from + 1}`]), smaller)).toBeNull()
    expect(reasonOf(big, restore(big, openings(spare, 2)), smaller)).toEqual({ reason: 'pages' })
  })

  it('takes no more pages of text than its storage accepts', () => {
    const textPages = Array.from({ length: BOOK_MAX_TEXT_PAGES - 1 }, (_, i) => ({
      id: `t${i}`,
      chapter: null,
      title: '',
      text: '',
    }))
    const almost = { ...draft, edits: { ...draft.edits, textPages } }
    const last = applyBookEdit(almost, { op: 'addTextPage', chapter: null }, facts)

    if (!last.ok) throw new Error(JSON.stringify(last.error))
    expect(last.value.draft.edits.textPages).toHaveLength(BOOK_MAX_TEXT_PAGES)
    expect(reasonOf(last.value.draft, { op: 'addTextPage', chapter: null })).toEqual({
      reason: 'textPage',
    })
  })
})

describe('restore: a page brought back is the size of a page', () => {
  const photo = [...facts.photos.keys()][0]!
  const slots = (count: number) => Array.from({ length: count }, () => ({ photoId: photo }))
  const ids = (count: number): GuestbookEntryId[] =>
    Array.from({ length: count }, () => 'm' as GuestbookEntryId)
  const photos = (count: number): PhotoId[] => Array.from({ length: count }, () => photo)
  const page = (template: TemplateId, over: Partial<PlanPage> = {}): PlanPage => ({
    id: `p${draft.pageSeq}`,
    template,
    slots: [],
    ...over,
  })
  const outcome = (brought: PlanPage): unknown => {
    const d = { ...draft, pageSeq: draft.pageSeq + 1 }
    return reasonOf(d, restore(d, [brought]))
  }

  it.each([
    ['favourites', page('favourites', { slots: slots(6) })],
    ['a grid', page('grid4', { slots: slots(5) })],
    ['a contact sheet', page('contactSheet', { slots: slots(37) })],
    ['an opening', page('chapter', { slots: slots(2), chapter: 0 })],
    ['a mission opening', page('missionOpen', { slots: slots(2) })],
    ['a mission sheet', page('missionSheet', { slots: slots(MISSION_MAX_SHEET + 1) })],
    ['a page of words', page('stats', { slots: slots(1) })],
    [
      'stickers and their empty cases',
      page('sticker6', { slots: slots(1), empties: [1, 2, 3, 4, 5, 6] }),
    ],
    ['circled views', page('contactSheet', { slots: slots(1), circled: photos(2) })],
    ['messages', page('messages', { messageIds: ids(BOOK_MAX_MESSAGES + 1) })],
  ])('refuses more than %s can hold', (_name, brought) => {
    expect(outcome(brought)).toEqual({ reason: 'page' })
  })

  it.each([
    ['favourites', page('favourites', { slots: slots(5) })],
    ['a contact sheet', page('contactSheet', { slots: slots(36), circled: photos(36) })],
    ['an opening', page('chapter', { slots: slots(1), chapter: 0 })],
    ['a mission opening', page('missionOpen', { slots: slots(1) })],
    ['a mission sheet', page('missionSheet', { slots: slots(MISSION_MAX_SHEET) })],
    [
      'stickers and their empty cases',
      page('sticker6', { slots: slots(1), empties: [1, 2, 3, 4, 5] }),
    ],
    ['messages', page('messages', { messageIds: ids(BOOK_MAX_MESSAGES) })],
  ])('does not refuse %s for its size when it is just full', (_name, brought) => {
    expect(outcome(brought)).not.toEqual({ reason: 'page' })
  })
})

describe('the cost of reading a plan', () => {
  /** How many times the template of a page is read: what numbering the pages costs. */
  const readsOf = (count: number, read: (d: BookDraft) => unknown): number => {
    let reads = 0
    const counted = (page: PlanPage): PlanPage => ({
      ...page,
      get template() {
        reads += 1
        return page.template
      },
    })
    const alternating = openings(1, count).map((page, i) => ({ ...page, chapter: i % 2 }))
    const missions = openings(1, count).map((page): PlanPage => ({
      ...page,
      template: 'missionOpen',
      chapter: undefined,
      missionId: 'm' as never,
    }))
    const pages = [...alternating, ...missions].map(counted)
    read({ ...draft, plan: { ...draft.plan, pages } })
    return reads
  }

  it.each([
    ['draftViolations', (d: BookDraft) => draftViolations(d, facts)],
    ['recomputePlanSummary', (d: BookDraft) => recomputePlanSummary(d.plan, facts, true)],
  ])('grows with the pages and not with their square: %s', (_name, read) => {
    expect(readsOf(400, read)).toBeLessThanOrEqual(2.1 * readsOf(200, read))
  })
})
