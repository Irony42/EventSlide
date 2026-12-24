import { describe, expect, it } from 'vitest'
import type { PhotoId } from '../shared/ids'
import { createDraft, idOf } from './bookDraft'
import { applyBookEdit, repaginate, repairDraft, templatesFor } from './bookEditPlan'
import { recompose } from './bookRecompose'
import {
  heroFills,
  heroLayoutOf,
  holdsFullPage,
  holdsSpread,
  takesFullPage,
  takesSpread,
} from './bookHeroPage'
import { dpiAt, resolutionLevel } from './bookProof'
import type { BookInput, BookPhoto } from './bookInput'
import { composeBook, type BookPlan, type PlanPage } from './bookPlan'
import { BOOK_TEMPLATES, pageCountOf } from './bookTemplates'
import { captionSpec } from './bookTextBoxes'
import { findCase } from './testing/draftFixtures'
import { COUNTS, OPTIONS, generateAlbum } from './testing/bookFixtures'

const off = { x: 0.25, y: 0.5 }
const landscape = { width: 4000, height: 3000, autoFocal: off }

describe('which photograph takes a whole page (spec 53, P12)', () => {
  it('fills the page up to 34 % of crop, and shows the rest whole', () => {
    expect(heroFills('bleedPage', { width: 3000, height: 2000 })).toBe(true) // 33 %
    expect(heroFills('bleedPage', { width: 2000, height: 3000 })).toBe(true)
    expect(heroFills('bleedPage', { width: 3200, height: 2000 })).toBe(false) // 37.5 %
    expect(heroFills('bleedSpread', { width: 3000, height: 2000 })).toBe(true) // 25 % on 2:1
    expect(heroFills('bleedSpread', { width: 2000, height: 3000 })).toBe(false)
  })

  it('composes a whole page only with what the proof says nothing about: 200 dpi', () => {
    for (const [px, level] of [
      [1654, 'sharp'],
      [1653, 'warn'],
    ] as const) {
      const box = { w: 210, h: 210 }
      expect(resolutionLevel(dpiAt({ width: px, height: px }, box, false, 'original'))).toBe(level)
      expect(takesFullPage({ width: px, height: px })).toBe(level === 'sharp')
    }
    // The host, or a stored plan, may keep one the proof only warns about, down to 150 dpi.
    expect(holdsFullPage({ width: 1241, height: 1241 })).toBe(true)
    expect(holdsFullPage({ width: 1239, height: 1239 })).toBe(false)
  })

  it('composes a double page only at 200 dpi across 420 mm', () => {
    const at = (width: number) => ({ width, height: (width * 3) / 4, autoFocal: off })
    expect(takesSpread(at(3308))).toBe(true)
    expect(takesSpread(at(3304))).toBe(false)
    expect(holdsSpread(at(3304))).toBe(true)
    expect(holdsSpread(at(2400))).toBe(false)
  })

  it('gives the double page to a landscape photograph, sharp, with its subject off the fold', () => {
    expect(takesSpread(landscape)).toBe(true)
    expect(takesSpread({ ...landscape, autoFocal: { x: 0.75, y: 0.5 } })).toBe(true)
    // 20 % from the middle is still in the fold; so is an unknown subject.
    expect(takesSpread({ ...landscape, autoFocal: { x: 0.69, y: 0.5 } })).toBe(false)
    expect(takesSpread({ ...landscape, autoFocal: { x: 0.31, y: 0.5 } })).toBe(false)
    // The demo's wedding cake: the point rests on a fruit beside it, the cake itself stands on the fold.
    expect(takesSpread({ width: 2560, height: 1920, autoFocal: { x: 0.654, y: 0.969 } })).toBe(
      false,
    )
    expect(takesSpread({ ...landscape, autoFocal: null })).toBe(false)
    expect(takesSpread({ width: 3000, height: 3000, autoFocal: off })).toBe(false)
    expect(takesSpread({ width: 4000, height: 2500, autoFocal: off })).toBe(true)
    // Under 150 dpi across 420 mm.
    expect(takesSpread({ width: 2400, height: 1800, autoFocal: off })).toBe(false)
  })

  it('looks for the subject in what the two pages show of a photograph wider than them', () => {
    // Cut at the sides around the tempered point, 0.74 is 24 % from the middle of the photograph but only 67 % across
    // what is shown: in the fold.
    const wide = { width: 4800, height: 2000 }
    expect(takesSpread({ ...wide, autoFocal: { x: 0.74, y: 0.5 } })).toBe(false)
    expect(takesSpread({ ...wide, autoFocal: { x: 0.85, y: 0.5 } })).toBe(true)
  })

  it('lays a photograph it would crop too much whole, on the right-hand page of a double one', () => {
    const tall = heroLayoutOf('bleedSpread', { width: 2000, height: 3000 }, true)
    expect(tall.contain).toBe(true)
    expect(tall.photo.x).toBeGreaterThan(50)
    expect(tall.photo.x + tall.photo.w).toBeLessThan(100)
    expect(tall.photo.y).toBe(9)
    expect(tall.author.y + tall.author.h).toBe(88)
    // With no words it reaches the foot line.
    const bare = heroLayoutOf('bleedPage', { width: 3200, height: 2000 }, false)
    expect(bare.photo.y + bare.photo.h).toBe(88)
    expect(heroLayoutOf('bleedPage', landscape, true).photo).toEqual({ x: 0, y: 0, w: 100, h: 100 })
  })
})

/** An album whose every photograph is a big landscape one with its subject on the left. */
const album = (seed: number, over: Partial<BookPhoto> = {}): BookInput => {
  const { photos, messages } = generateAlbum(seed)
  return {
    photos: photos.map((p) => ({ ...p, width: 4000, height: 3000, autoFocal: off, ...over })),
    messages,
    counts: { ...COUNTS, messages: messages.length },
  }
}
const options = {
  ...OPTIONS,
  style: 'classique' as const,
  selection: { kind: 'best' as const, target: 60 as const },
}
const numberOf = (plan: BookPlan, page: PlanPage): number =>
  pageCountOf(plan.pages.slice(0, plan.pages.indexOf(page))) + 1
const spreads = (plan: BookPlan): PlanPage[] =>
  plan.pages.filter((p) => p.template === 'bleedSpread')

const seed = Array.from({ length: 200 }, (_, i) => i + 1).find(
  (n) => composeBook(album(n), options).chapters.length >= 3,
)!

describe('composing the whole pages (spec 53, P12)', () => {
  it('puts one double page in the book, on a left page, and a whole page facing every other opening', () => {
    for (const style of ['classique', 'noir'] as const) {
      const plan = composeBook(album(seed), { ...options, style })
      const [spread, ...others] = spreads(plan)
      expect(others).toHaveLength(0)
      expect(numberOf(plan, spread!) % 2).toBe(0)
      const openings = plan.pages.filter((p) => p.template === 'chapter')
      expect(openings).toHaveLength(plan.chapters.length)
      for (const opening of openings) {
        expect(numberOf(plan, opening) % 2).toBe(0)
        const facing = plan.pages[plan.pages.indexOf(opening) + 1]!
        if (opening.chapter === spread!.chapter) expect(facing.template).not.toBe('bleedSpread')
        else expect(facing.template).toBe('bleedPage')
      }
      expect(pageCountOf(plan.pages) % 2).toBe(0)
      // Composing, then repaginating as an edit does, changes nothing.
      expect(
        repaginate(
          plan.pages.map((p, i) => ({ ...p, id: `p${i}` })),
          { next: 999 },
          true,
        ).map((p) => p.template),
      ).toEqual(plan.pages.map((p) => p.template))
    }
  })

  const leadsOf = (plan: BookPlan): PhotoId[] =>
    plan.pages
      .filter((p) => p.template === 'bleedPage' && p.chapter !== undefined)
      .map((p) => p.slots[0]!.photoId)

  it('gives the double page to a chapter lead when no other qualifying photograph is as loved', () => {
    const plain = composeBook(album(seed), options)
    const loved = leadsOf(plain).at(-1)!
    const input = album(seed)
    const plan = composeBook(
      {
        ...input,
        photos: input.photos.map((p) => ({
          ...p,
          reactions: p.id === loved ? 50 : 0,
          highlighted: p.id === loved || p.highlighted,
        })),
      },
      options,
    )
    expect(spreads(plan)[0]!.slots[0]!.photoId).toBe(loved)
    // It left its single whole page: the photograph is printed once.
    expect(leadsOf(plan)).not.toContain(loved)
  })

  /** An album in which only one photograph, not a chapter's lead, is the most loved: `lead` is highlighted. */
  // The whole album, so that the selection does not move with the hearts.
  const all = { ...options, selection: { kind: 'all' as const } }
  const loving = (lovedAt: (leads: readonly PhotoId[], plan: BookPlan) => PhotoId, hearts = 20) => {
    const plain = composeBook(album(seed), all)
    const leads = leadsOf(plain)
    const loved = lovedAt(leads, plain)
    const input = album(seed)
    return {
      loved,
      leads,
      input: {
        ...input,
        photos: input.photos.map((p) => ({
          ...p,
          reactions: p.id === loved ? hearts : 1,
          highlighted: leads.includes(p.id),
        })),
      },
    }
  }
  const plainPhoto = (leads: readonly PhotoId[], plan: BookPlan): PhotoId =>
    plan.pages
      .filter((p) => p.template === 'heroTwo' || p.template === 'twoStack')
      .flatMap((p) => p.slots.map((slot) => slot.photoId))
      .find((id) => !leads.includes(id))!

  it('is not hidden by a highlighted lead: a more loved photograph of its chapter takes the double page', () => {
    const { input, loved, leads } = loving(plainPhoto)
    const plan = composeBook(input, all)
    expect(spreads(plan)[0]!.slots[0]!.photoId).toBe(loved)
    // The highlighted leads keep their own whole page, and the double page is on a left one.
    expect(leadsOf(plan)).toEqual(leads)
    expect(numberOf(plan, spreads(plan)[0]!) % 2).toBe(0)
    // It is one of the chapter's pages, not an opening: the plan opens its chapters as before.
    expect(spreads(plan)[0]!.chapter).toBeUndefined()
    expect(
      repaginate(
        plan.pages.map((p, i) => ({ ...p, id: `p${i}` })),
        { next: 999 },
        true,
      ).map((p) => p.template),
    ).toEqual(plan.pages.map((p) => p.template))
    expect(
      plan.pages
        .flatMap((p) => (p.template === 'favourites' ? [] : p.slots.map((x) => x.photoId)))
        .filter((id) => id === loved),
    ).toHaveLength(1)
  })

  it('takes a loved landscape when no chapter lead may have the double page', () => {
    const { input, loved, leads } = loving(plainPhoto)
    const plan = composeBook(
      {
        ...input,
        // The leads are portraits: none of them may take two pages.
        photos: input.photos.map((p) =>
          leads.includes(p.id) ? { ...p, width: 3000, height: 4000 } : p,
        ),
      },
      all,
    )
    expect(spreads(plan).map((p) => p.slots[0]!.photoId)).toEqual([loved])
  })

  it('leaves a tie to a photograph that is not a lead', () => {
    const plan = composeBook(album(seed), options)
    expect(leadsOf(plan)).toHaveLength(plan.chapters.length)
    expect(spreads(plan)[0]!.chapter).toBeUndefined()
  })

  it('has no double page when no subject is off the fold, and none on a portrait album', () => {
    expect(spreads(composeBook(album(seed, { autoFocal: null }), options))).toHaveLength(0)
    const tall = composeBook(album(seed, { width: 3000, height: 4000 }), options)
    expect(spreads(tall)).toHaveLength(0)
    expect(tall.pages.filter((p) => p.template === 'bleedPage')).toHaveLength(tall.chapters.length)
  })

  it('leaves a panorama whole, as before, and the other styles without whole pages', () => {
    const wide = composeBook(album(seed, { width: 4000, height: 2000, autoFocal: null }), options)
    expect(wide.pages.filter((p) => p.template === 'bleedPage')).toHaveLength(0)
    for (const style of ['magazine', 'souvenir', 'collection'] as const) {
      const plan = composeBook(album(seed), { ...options, style })
      expect(plan.pages.filter((p) => p.template.startsWith('bleed'))).toHaveLength(0)
    }
  })
})

describe('editing the whole pages (spec 53, P12)', () => {
  const c = findCase((x) => x.draft.plan.chapters.length >= 3, 'classique', options)
  const input = {
    ...c.input,
    photos: c.input.photos.map((p) => ({ ...p, width: 4000, height: 3000, autoFocal: off })),
  }
  // The most loved photograph is the second chapter's lead, so the double page is its lead page.
  const unloved = composeBook(input, c.draft.options)
  const starred = unloved.pages.filter((p) => p.template === 'bleedPage')[1]!.slots[0]!.photoId
  const plan = composeBook(
    {
      ...input,
      photos: input.photos.map((p) => (p.id === starred ? { ...p, reactions: 99 } : p)),
    },
    c.draft.options,
  )
  const facts = {
    ...c.facts,
    photos: new Map(
      [...c.facts.photos].map(([id, f]) => [
        id,
        { ...f, width: 4000, height: 3000, autoFocal: off },
      ]),
    ),
  }
  const draft = {
    ...c.draft,
    plan: { ...plan, pages: plan.pages.map((p, i) => ({ ...p, id: `p${i + 1}` })) },
    pageSeq: plan.pages.length + 1,
  }
  const spread = draft.plan.pages.find((p) => p.template === 'bleedSpread')!
  const single = draft.plan.pages.find((p) => p.template === 'bleedPage')!
  const inBook = new Set(draft.plan.pages.flatMap((p) => p.slots.map((s) => s.photoId)))
  const spare = [...facts.photos.keys()].find((id) => !inBook.has(id)) as PhotoId

  it('takes another photograph on both, even one that does not qualify, and forces no crop on it', () => {
    const tall = {
      ...facts,
      photos: new Map(facts.photos).set(spare, {
        ...facts.photos.get(spare)!,
        width: 2000,
        height: 3000,
      }),
    }
    for (const page of [spread, single]) {
      const done = applyBookEdit(
        draft,
        { op: 'replacePhoto', page: idOf(page), slot: 0, photoId: spare },
        tall,
      )
      expect(done.ok).toBe(true)
      if (!done.ok) continue
      const after = done.value.draft.plan.pages.find((p) => idOf(p) === idOf(page))!
      // A tall photograph may not take the double page: it gets one page to the edge, never a blank left one.
      expect(after).toMatchObject({ template: 'bleedPage', slots: [{ photoId: spare }] })
      expect(spreads(done.value.draft.plan)).toHaveLength(page === spread ? 0 : 1)
      expect(done.value.draft.edits.focal[spare]).toBeUndefined()
      const undone = applyBookEdit(done.value.draft, done.value.inverse, tall)
      expect(undone.ok && undone.value.draft.plan.pages).toEqual(draft.plan.pages)
    }
  })

  it('keeps the double page only for a photograph that may take it, when its own leaves', () => {
    const gone = spread.slots[0]!.photoId
    // Every other photograph is tall, then small and tall: neither may take two pages.
    for (const [size, template] of [
      [{ width: 2000, height: 3000 }, 'bleedPage'],
      [{ width: 600, height: 900 }, 'single'],
    ] as const) {
      const others = {
        ...facts,
        photos: new Map(
          [...facts.photos].map(([id, f]) => [id, id === gone ? f : { ...f, ...size }]),
        ),
      }
      const removed = applyBookEdit(draft, { op: 'removePhoto', photoId: gone }, others)
      const left = new Map(others.photos)
      left.delete(gone)
      const repaired = repairDraft(draft, { ...others, photos: left })
      expect(removed.ok).toBe(true)
      for (const plan of [repaired.plan, ...(removed.ok ? [removed.value.draft.plan] : [])]) {
        const lead = plan.pages.find((p) => idOf(p) === idOf(spread))!
        expect(lead.template).toBe(template)
        expect(spreads(plan)).toHaveLength(0)
      }
    }
    // A photograph that may take it keeps the two pages.
    const left = new Map(facts.photos)
    left.delete(gone)
    const kept = repairDraft(draft, { ...facts, photos: left })
    expect(spreads(kept.plan).map(idOf)).toEqual([idOf(spread)])
  })

  it('changes their layout, keeps the openings on left pages, and undoes it', () => {
    expect(templatesFor(draft, 1)).toContain('bleedPage')
    expect(templatesFor(draft, 1)).not.toContain('bleedSpread')
    const done = applyBookEdit(
      draft,
      { op: 'setTemplate', page: idOf(spread), template: 'single' },
      facts,
    )
    expect(done.ok).toBe(true)
    if (!done.ok) return
    const { pages } = done.value.draft.plan
    expect(pages.filter((p) => p.template === 'bleedSpread')).toHaveLength(0)
    let number = 1
    for (const page of pages) {
      if (page.template === 'chapter') expect(number % 2).toBe(0)
      number += BOOK_TEMPLATES[page.template].span
    }
    const undone = applyBookEdit(done.value.draft, done.value.inverse, facts)
    expect(undone.ok).toBe(true)
    if (undone.ok) expect(undone.value.draft.plan.pages).toEqual(draft.plan.pages)
  })
})

describe('a double page after an edit (spec 53, P12)', () => {
  it('is pushed back to a left page by a blank when the pages before it move', () => {
    const pages: PlanPage[] = [
      { id: 'p1', template: 'single', slots: [] },
      { id: 'p2', template: 'single', slots: [] },
      { id: 'p3', template: 'bleedSpread', slots: [] },
    ]
    const done = repaginate(pages, { next: 9 }, true)
    expect(done.map((p) => p.template).slice(0, 4)).toEqual([
      'single',
      'single',
      'blank',
      'bleedSpread',
    ])
  })
})

describe('the words and the layout of a whole page (spec 53, P12)', () => {
  it('measures its caption at the size it is written on the photograph', () => {
    for (const style of ['classique', 'noir'] as const) {
      expect(captionSpec(style, 'bleedPage', 0, { w: 60, h: 8 })).toMatchObject({
        size: 14,
        floor: 8,
      })
    }
  })

  it('takes any photograph from a lone page without forcing a crop on it', () => {
    const { draft, facts } = findCase((x) => x.draft.plan.chapters.length >= 3, 'classique')
    const page = draft.plan.pages.find((p) => p.template === 'single' && p.chapter === undefined)!
    const id = page.slots[0]!.photoId
    const pano = {
      ...facts,
      photos: new Map(facts.photos).set(id, {
        ...facts.photos.get(id)!,
        width: 8000,
        height: 2000,
      }),
    }
    const done = applyBookEdit(
      draft,
      { op: 'setTemplate', page: idOf(page), template: 'bleedPage' },
      pano,
    )
    expect(done.ok && done.value.draft.edits.focal[id]).toBeUndefined()
    expect(done.ok).toBe(true)
  })
})

describe('the layouts offered beside the whole page (spec 53, P12)', () => {
  it('offers the whole page for one photograph only, and only the grid for four stickers', () => {
    const album = (style: 'classique' | 'collection') => findCase(() => true, style).draft
    expect(templatesFor(album('classique'), 1)).toContain('bleedPage')
    expect(templatesFor(album('collection'), 1)).toEqual(['full', 'single'])
    expect(templatesFor(album('collection'), 4)).toEqual(['grid4'])
    expect(templatesFor(album('classique'), 4)).toContain('grid4')
  })
})

describe('a change to a style without whole pages (spec 53, P12)', () => {
  it('composes again a draft whose only whole pages are the chapter leads', () => {
    // Every subject in the middle: whole pages, and no double page.
    const input = album(seed, { autoFocal: { x: 0.5, y: 0.5 } })
    const draft = createDraft(input, options, new Date(0))
    const templates = (plan: BookPlan): string[] => plan.pages.map((p) => p.template)
    expect(templates(draft.plan)).toContain('bleedPage')
    expect(templates(draft.plan)).not.toContain('bleedSpread')

    const after = recompose(draft, { ...draft.options, style: 'collection' }, input)

    expect(after.report.planKept).toBe(false)
    expect(templates(after.draft.plan)).not.toContain('bleedPage')
  })
})
