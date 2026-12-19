import { describe, expect, it } from 'vitest'
import type { GuestbookEntryId, PhotoId } from '../shared/ids'
import { idOf, type BookDraft } from './bookDraft'
import {
  applyBookEdit,
  draftViolations,
  proofKey,
  repairDraft,
  type BookEdit,
} from './bookEditPlan'
import type { PlanPage } from './bookPlan'
import { draftCase, findCase, withoutPhotos } from './testing/draftFixtures'

const base = findCase((c) => c.draft.plan.chapters.length >= 2 && c.facts.messages.size > 8)
const { draft, facts } = base
const withPages = (pages: readonly PlanPage[]): BookDraft => ({
  ...draft,
  plan: { ...draft.plan, pages },
})
/** The chapter whose pages hold the page `id`. */
const chapterOf = (d: BookDraft, id: string): number | null => {
  let current: number | null = null
  for (const p of d.plan.pages) {
    if (p.chapter !== undefined) current = p.chapter
    if (idOf(p) === id) return current
  }
  return null
}
const pageIndex = (template: string): number =>
  draft.plan.pages.findIndex((p) => p.template === template)
const photoPage = (): PlanPage =>
  draft.plan.pages.find((p) => p.template === 'single' && p.chapter === undefined)!

describe('draftViolations: each invariant of 4.4 is checked', () => {
  it('has none on a draft just composed', () => {
    expect(draftViolations(draft, facts)).toEqual([])
  })

  it.each([
    [
      'a photograph that is not published',
      () =>
        withPages(
          draft.plan.pages.map((p) =>
            p === photoPage() ? { ...p, slots: [{ photoId: 'ghost' as PhotoId }] } : p,
          ),
        ),
      'photo.unavailable',
    ],
    [
      'a photograph the host removed, still on a page',
      () => ({
        ...draft,
        edits: { ...draft.edits, removedPhotos: [photoPage().slots[0]!.photoId] },
      }),
      'photo.unavailable',
    ],
    [
      'a photograph twice',
      () => withPages([...draft.plan.pages.slice(0, 4), photoPage(), ...draft.plan.pages.slice(4)]),
      'photo.twice',
    ],
    [
      'a cover that is not published',
      () => ({ ...draft, edits: { ...draft.edits, coverPhoto: 'ghost' as PhotoId } }),
      'cover',
    ],
    [
      'a message that is not published',
      () =>
        withPages(
          draft.plan.pages.map((p) =>
            p.template === 'messages' ? { ...p, messageIds: ['ghost' as GuestbookEntryId] } : p,
          ),
        ),
      'message.unavailable',
    ],
    [
      'a message the host unticked, still on a page',
      () => ({
        ...draft,
        edits: {
          ...draft.edits,
          guestbook: {
            quote: null,
            excluded: [draft.plan.pages.find((p) => p.template === 'messages')!.messageIds![0]!],
          },
        },
      }),
      'message.unavailable',
    ],
    [
      'an odd total',
      () => {
        const at = pageIndex('thanks')
        return withPages([
          ...draft.plan.pages.slice(0, at),
          { template: 'blank', slots: [], id: 'x' },
          ...draft.plan.pages.slice(at),
        ])
      },
      'parity.total',
    ],
    [
      'a book that does not start with its title',
      () => withPages([draft.plan.pages[1]!, draft.plan.pages[0]!, ...draft.plan.pages.slice(2)]),
      'title.first',
    ],
    [
      'a book that does not end with its thanks and end pages',
      () => withPages(draft.plan.pages.filter((p) => p.template !== 'end')),
      'end.last',
    ],
    [
      'a second stats page',
      () => withPages([...draft.plan.pages, draft.plan.pages[pageIndex('stats')]!]),
      'end.last',
    ],
    [
      'a missing contents page',
      () => withPages(draft.plan.pages.filter((p) => p.template !== 'contents')),
      'contents',
    ],
    [
      'an opening on an odd page',
      () => {
        const at = draft.plan.pages.findIndex((p) => p.chapter === 1)
        return withPages([
          ...draft.plan.pages.slice(0, at),
          { template: 'single', slots: [], id: 'y' },
          ...draft.plan.pages.slice(at),
        ])
      },
      'parity.opening',
    ],
  ] as const)('refuses %s', (_name, build, expected) => {
    expect(draftViolations(build(), facts)).toContain(expected)
  })

  it('counts a title or stats page that is there twice', () => {
    const twice = withPages([
      ...draft.plan.pages.slice(0, 3),
      draft.plan.pages[2]!,
      ...draft.plan.pages.slice(3),
    ])
    expect(draftViolations(twice, facts)).toContain('stats.once')
  })

  it('lets a restore that would break an invariant go no further', () => {
    const page = photoPage()
    const edit: BookEdit = {
      op: 'restore',
      after: idOf(page),
      replace: [],
      pages: [{ ...page, id: `p${draft.pageSeq + 1}` }],
      edits: {},
      removed: { added: [], dropped: [] },
    }
    const result = applyBookEdit({ ...draft, pageSeq: draft.pageSeq + 5 }, edit, facts)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.details).toEqual({ reason: 'invariant' })
  })
})

describe('repairDraft: the corners', () => {
  it('splits a page of five into two when one of six went, and names the new page', () => {
    const c = findCase((x) => x.facts.photos.size - x.draft.plan.selectedCount >= 8, 'classique', {
      selection: { kind: 'best', target: 60 },
    })
    const used = new Set(c.draft.plan.pages.flatMap((p) => p.slots.map((s) => s.photoId)))
    const six = [...c.facts.photos.keys()].filter((id) => !used.has(id)).slice(0, 6)
    const strip: PlanPage = {
      template: 'strip6',
      slots: six.map((photoId) => ({ photoId })),
      id: 'six',
    }
    const at = c.draft.plan.pages.findIndex((p) => p.template === 'stats') + 1
    const pages = [...c.draft.plan.pages.slice(0, at), strip, ...c.draft.plan.pages.slice(at)]
    const crafted = { ...c.draft, plan: { ...c.draft.plan, pages } }
    const landscape = {
      ...c.facts,
      photos: new Map(c.facts.photos),
    }
    for (const id of six)
      landscape.photos.set(id, { ...c.facts.photos.get(id)!, width: 1500, height: 1000 })
    const gone = withoutPhotos(landscape, [six[0]!])
    const repaired = repairDraft(crafted, gone)
    const rebuilt = repaired.plan.pages.filter((p) =>
      p.slots.some((s) => six.slice(1).includes(s.photoId)),
    )
    expect(rebuilt).toHaveLength(2)
    expect(rebuilt.map((p) => p.slots.length)).toEqual([3, 2])
    expect(new Set(rebuilt.map(idOf)).size).toBe(2)
    expect(idOf(rebuilt[0]!)).toBe('six')
    expect(JSON.stringify(repaired)).not.toContain(`"${six[0]}"`)
    expect(draftViolations(repaired, gone)).toEqual([])
  })

  it('keeps no notice for a lead the host removed: only a photograph taken back is noted', () => {
    const lead = draft.plan.pages.find((p) => p.chapter !== undefined && p.slots.length > 0)!
    const edit: BookEdit = { op: 'removePhoto', photoId: lead.slots[0]!.photoId }
    const result = applyBookEdit(draft, edit, facts)
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.value.draft.notices).toEqual([])
  })

  it('refills an opening from a page of several photographs, which is rebuilt without it', () => {
    const c = findCase(
      (x) =>
        x.draft.plan.chapters.length >= 2 &&
        x.draft.plan.pages.some((p) => p.template === 'heroTwo' || p.template === 'portraitHero'),
    )
    const lead = c.draft.plan.pages.find((p) => p.chapter !== undefined && p.slots.length > 0)!
    const loved = c.draft.plan.pages.find(
      (p) => p.template === 'heroTwo' || p.template === 'portraitHero',
    )!
    const star = loved.slots[1]!.photoId
    const owner = chapterOf(c.draft, idOf(loved))
    const leadOwner = lead.chapter
    const facts = {
      ...c.facts,
      photos: new Map(c.facts.photos).set(star, {
        ...c.facts.photos.get(star)!,
        highlighted: true,
      }),
    }
    const gone = withoutPhotos(facts, [lead.slots[0]!.photoId])
    const repaired = repairDraft(c.draft, gone)
    expect(draftViolations(repaired, gone)).toEqual([])
    if (owner === leadOwner) {
      const after = repaired.plan.pages.find((p) => idOf(p) === idOf(lead))!
      expect(after.slots[0]!.photoId).toBe(star)
    }
  })

  it('reads a contact sheet that carries no circled views', () => {
    const c = draftCase(101, 'planche')
    const sheet = c.draft.plan.pages.find((p) => p.template === 'contactSheet')!
    const { circled: _circled, ...bare } = sheet
    const edited = {
      ...c.draft,
      plan: { ...c.draft.plan, pages: c.draft.plan.pages.map((p) => (p === sheet ? bare : p)) },
    }
    const gone = withoutPhotos(c.facts, [sheet.slots[0]!.photoId])
    expect(draftViolations(repairDraft(edited, gone), gone)).toEqual([])
  })

  it('drops a point left on a content that no longer exists, whatever its kind', () => {
    const noted = { ...draft, acks: [proofKey('dpiWarn', ['ghost'])] }
    expect(repairDraft(noted, facts).acks).toEqual([])
    const kept = { ...draft, acks: ['refreshed:p3', 'cover:reset'] }
    expect(repairDraft(kept, facts).acks).toEqual(['refreshed:p3', 'cover:reset'])
    // A point that names no photograph (the length of the printer's book, the guest book's digest) stays whatever it counts.
    const general = {
      ...draft,
      acks: [proofKey('printPages', ['240']), proofKey('guestbookOut', ['2', 'x1'])],
    }
    expect(repairDraft(general, facts).acks).toEqual(general.acks)
    expect(applyBookEdit(draft, { op: 'ackProof', key: 'printPages:240' }, facts)).toMatchObject({
      ok: true,
      value: { draft: { acks: ['printPages:240'] } },
    })
  })
})

describe('applyBookEdit: the corners', () => {
  it('changes an opening on a double page to a single opening, and refuses another template', () => {
    const c = findCase((x) => x.draft.plan.pages.some((p) => p.template === 'wide'), 'magazine')
    const wide = c.draft.plan.pages.find((p) => p.template === 'wide')!
    const done = applyBookEdit(
      c.draft,
      { op: 'setTemplate', page: idOf(wide), template: 'single' },
      c.facts,
    )
    expect(done.ok).toBe(true)
    if (!done.ok) return
    const at = done.value.draft.plan.pages.findIndex((p) => idOf(p) === idOf(wide))
    expect(done.value.draft.plan.pages[at]!.template).toBe('single')
    expect(done.value.draft.plan.pages[at - 1]!.template).toBe('chapter')
    const back = applyBookEdit(done.value.draft, done.value.inverse, c.facts)
    expect(back.ok).toBe(true)
    if (back.ok) expect(back.value.draft.plan.pages.some((p) => p.template === 'wide')).toBe(true)
    const refused = applyBookEdit(
      c.draft,
      { op: 'setTemplate', page: idOf(wide), template: 'twoStack' },
      c.facts,
    )
    expect(refused.ok).toBe(false)
  })

  it('quotes a message when the book has no quote page, and ticks one when it has no guest book page', () => {
    const noQuote = {
      ...draft,
      plan: { ...draft.plan, pages: draft.plan.pages.filter((p) => p.template !== 'quote') },
    }
    const repairedNoQuote = repairDraft(noQuote, facts)
    const onBook = repairedNoQuote.plan.pages.find((p) => p.template === 'messages')!.messageIds!
    const quotable = onBook.find(
      (id) => facts.messages.get(id)!.length >= 40 && facts.messages.get(id)!.length <= 280,
    )!
    const quoted = applyBookEdit(repairedNoQuote, { op: 'setQuote', messageId: quotable }, facts)
    expect(quoted.ok).toBe(true)
    if (quoted.ok) expect(quoted.value.draft.edits.guestbook.quote).toBe(quotable)
    const none = repairDraft(
      {
        ...draft,
        plan: {
          ...draft.plan,
          pages: draft.plan.pages.filter(
            (p) => p.template !== 'messages' && p.template !== 'quote',
          ),
        },
      },
      facts,
    )
    const add = applyBookEdit(
      none,
      { op: 'setGuestbook', messageId: onBook[0]!, included: true },
      facts,
    )
    expect(add.ok).toBe(true)
    if (add.ok) {
      const at = add.value.draft.plan.pages.findIndex((p) => p.template === 'messages')
      expect(add.value.draft.plan.pages.slice(at).map((p) => p.template)).toContain('thanks')
    }
  })

  it('unticking the message that was chosen as the quote forgets the choice', () => {
    const c = findCase((x) => {
      const q = x.draft.plan.pages.find((p) => p.template === 'quote')
      return q !== undefined && x.draft.plan.pages.some((p) => p.template === 'messages')
    })
    const book = c.draft.plan.pages.find((p) => p.template === 'messages')!.messageIds!
    const fit = book.find(
      (id) => c.facts.messages.get(id)!.length >= 40 && c.facts.messages.get(id)!.length <= 280,
    )
    if (fit === undefined) return
    const set = applyBookEdit(c.draft, { op: 'setQuote', messageId: fit }, c.facts)
    expect(set.ok).toBe(true)
    if (!set.ok) return
    const off = applyBookEdit(
      set.value.draft,
      { op: 'setGuestbook', messageId: fit, included: false },
      c.facts,
    )
    expect(off.ok).toBe(true)
    if (off.ok) expect(off.value.draft.edits.guestbook.quote).toBeNull()
  })
})
