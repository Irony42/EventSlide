import { describe, expect, it } from 'vitest'
import type { GuestbookEntryId, PhotoId } from '../shared/ids'
import { idOf, type BookDraft } from './bookDraft'
import {
  applyBookEdit,
  draftViolations,
  recomputePlanSummary,
  repairDraft,
  type BookEdit,
} from './bookEditPlan'
import { MAX_CHAPTERS } from './bookChapters'
import { BOOK_MAX_MESSAGES, BOOK_MAX_TEXT_PAGES, maxDraftPages } from './bookLimits'
import { MISSION_MAX_CHAPTERS, MISSION_MAX_SHEET } from './bookMissions'
import { BOOK_STYLES } from './bookOptionsV2'
import type { PlanPage } from './bookPlan'
import type { TemplateId } from './bookTemplates'
import { draftCase, findCase, withoutPhotos } from './testing/draftFixtures'

/**
 * The size of a draft follows the album, never the number of operations sent: a `restore` brings its pages from the request,
 * and everything else reads the whole plan at each operation.
 */

// A book that leaves photographs of the album out, so that the album can shrink without the pages changing.
const { draft, facts } = findCase(
  (c) =>
    c.draft.plan.chapters.length >= 2 &&
    c.facts.photos.size - c.draft.plan.selectedCount >= 8 &&
    c.facts.messages.size > 0,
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
/** `count` pages that show nothing of the album, under ids the draft has already given out. */
const bare = (from: number, count: number, over: Partial<PlanPage> = {}): PlanPage[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `p${from + i}`,
    template: 'timeline',
    slots: [],
    ...over,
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
      const result = applyBookEdit(current, restore(current, bare(from + sent * 100, 100)), facts)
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
    const full = applyBookEdit(d, restore(d, bare(from, room)), facts)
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
    expect(reasonOf(big, restore(big, bare(spare, 2)), smaller)).toEqual({ reason: 'pages' })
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
    ['a quote', page('quote', { messageIds: ids(2) })],
    ['a page with no message', page('postcards', { messageIds: ids(1) })],
    ['a page with no view to circle', page('grid4', { slots: slots(1), circled: photos(1) })],
    ['a page with no empty case', page('grid4', { slots: slots(1), empties: [1] })],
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

describe('restore: the pages brought back make a book of this album', () => {
  const [photo] = [...facts.photos.keys()] as [PhotoId]
  const [message] = [...facts.messages.keys()] as [GuestbookEntryId]
  const slots = (count: number) => Array.from({ length: count }, () => ({ photoId: photo }))
  const bring = (count: number, over: Partial<PlanPage>): unknown => {
    const { d, from } = withFreeIds(count)
    return reasonOf(d, restore(d, bare(from, count, over)))
  }

  it.each([
    ['openings', 2 * MAX_CHAPTERS + 1, { template: 'chapter', chapter: 0 }],
    ['mission pages', 2 * MISSION_MAX_CHAPTERS + 1, { template: 'missionSheet' }],
    ['quotes', 2 * BOOK_MAX_MESSAGES + 1, { template: 'quote', messageIds: [message] }],
    [
      'messages',
      3,
      { template: 'messages', messageIds: Array.from({ length: 60 }, () => message) },
    ],
    ['a quote of nothing', 1, { template: 'quote' }],
    ['two double pages', 2, { template: 'bleedSpread' }],
    ['a page of no message', 1, { template: 'messages', messageIds: [] }],
    [
      'contact sheets',
      Math.ceil((3 * facts.photos.size + 200) / 36),
      { template: 'contactSheet', slots: slots(36) },
    ],
    [
      'empty cases',
      Math.ceil((3 * facts.photos.size + 200) / 6),
      { template: 'sticker6', empties: [1, 2, 3, 4, 5, 6] },
    ],
  ] as const)('refuses %s past what a book holds', (_name, count, over) => {
    expect(bring(count, over)).toEqual({ reason: 'pages' })
  })

  it('counts what is published only: the rest leaves at the repair', () => {
    const ghosts = Array.from({ length: 36 }, () => ({ photoId: 'ghost' as PhotoId }))
    const count = Math.ceil((3 * facts.photos.size + 200) / 36)
    expect(bring(count, { template: 'contactSheet', slots: ghosts })).toBeNull()
    const gone = Array.from({ length: 60 }, () => 'ghost' as GuestbookEntryId)
    expect(bring(3, { template: 'messages', messageIds: gone })).toBeNull()
  })

  it.each(BOOK_STYLES)('takes back every page of a book in %s', (style) => {
    for (const seed of [101, 102, 103, 104]) {
      const c = draftCase(seed, style, { emptyCases: true, timeline: true } as never)
      const own = c.draft.plan.pages
      const edit: BookEdit = {
        op: 'restore',
        after: null,
        replace: own.map(idOf),
        pages: own,
        edits: {},
        removed: { added: [], dropped: [] },
      }
      expect(reasonOf(c.draft, edit, c.facts)).toBeNull()
    }
  })
})

describe('repairDraft: two openings of one chapter', () => {
  it('drops the chapter once when both lose their only photograph', () => {
    const lead = draft.plan.pages.find((page) => page.chapter === 1 && page.slots.length > 0)!
    const only = lead.slots[0]!.photoId
    const kept = draft.plan.pages.filter(
      (page, index) =>
        page === lead ||
        page.chapter !== undefined ||
        page.slots.length === 0 ||
        index < draft.plan.pages.findIndex((p) => p.chapter === 1),
    )
    const pages = kept.flatMap((page) =>
      page === lead ? [page, { ...page, id: 'p9998' }] : [page],
    )
    const crafted = { ...draft, plan: { ...draft.plan, pages } }

    const repaired = repairDraft(crafted, withoutPhotos(facts, [only]))

    expect(repaired.plan.chapters).toHaveLength(draft.plan.chapters.length - 1)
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
    const alternating = bare(1, count).map((page, i) => ({ ...page, chapter: i % 2 }))
    const missions = bare(1, count).map((page): PlanPage => ({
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
