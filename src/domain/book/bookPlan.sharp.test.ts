import { describe, expect, it } from 'vitest'
import { takesFullPage, takesSpread } from './bookHeroPage'
import { closingPhotoOf } from './bookClosing'
import { createDraft, factsOf } from './bookDraft'
import { applyBookEdit, draftViolations, repairDraft, type BookEdit } from './bookEditPlan'
import type { BookInput, BookPhoto } from './bookInput'
import type { BookOptionsV2, BookStyle } from './bookOptionsV2'
import { composeBook, type BookPlan } from './bookPlan'
import { proofBook } from './bookProof'
import { recompose } from './bookRecompose'
import { withoutPhotos } from './testing/draftFixtures'
import { COUNTS, OPTIONS, guest, makePhoto } from './testing/bookFixtures'

/**
 * Spec 53: the book never chooses by itself, for a whole page or a double page, a photograph the proof then warns about,
 * and a chapter opens opposite a photograph that fills the page when it has one.
 */

const off = { x: 0.25, y: 0.5 }
const phone = { width: 4000, height: 3000, autoFocal: off }

/** Three chapters of eight photographs, an hour and a half apart. */
const evening = (over: (i: number) => Partial<BookPhoto> = () => ({})): BookPhoto[] =>
  [0, 100, 200].flatMap((start, chapter) =>
    Array.from({ length: 8 }, (_, i) =>
      makePhoto({
        minute: start + i,
        guestId: guest(start + i),
        ...phone,
        ...over(chapter * 8 + i),
      }),
    ),
  )
const inputOf = (photos: BookPhoto[]): BookInput => ({ photos, messages: [], counts: COUNTS })
const optionsFor = (style: BookStyle, printVersion = true): BookOptionsV2 => ({
  ...OPTIONS,
  style,
  printVersion,
  selection: { kind: 'all' },
})
const compose = (photos: BookPhoto[], style: BookStyle) =>
  composeBook(inputOf(photos), optionsFor(style))
/** The page that carries a chapter's lead: the only one with photographs that names the chapter. */
const leadOfChapter = (plan: BookPlan, chapter: number) =>
  plan.pages.find((p) => p.chapter === chapter && p.slots.length > 0)!

describe('the photograph opposite an opening, in the styles with whole pages (spec 53)', () => {
  // Chapter 0: the most loved is far too vertical to fill the page; the next best fills it.
  const photos = () =>
    evening((i) =>
      i === 2
        ? { width: 1800, height: 4000, reactions: 9 }
        : i === 5
          ? { reactions: 4 }
          : i === 6
            ? { reactions: 3 }
            : {},
    )

  it.each(['classique', 'noir'] as const)('is the best one that fills the page: %s', (style) => {
    const album = photos()
    const lead = leadOfChapter(compose(album, style), 0)
    expect(lead.template).not.toBe('single')
    expect(lead.slots[0]!.photoId).toBe(album[5]!.id)
  })

  it('stays the best one when none can fill the page', () => {
    const album = evening((i) => ({
      width: 1800,
      height: 4000,
      reactions: i === 2 ? 9 : 0,
    }))
    const lead = leadOfChapter(compose(album, 'classique'), 0)
    expect(lead.template).toBe('single')
    expect(lead.slots[0]!.photoId).toBe(album[2]!.id)
  })

  // Chapter 0: the most loved fills neither a page nor two; the next best, upright, fills a page.
  const upright = () =>
    evening((i) =>
      i === 2
        ? { width: 1800, height: 4000, reactions: 9 }
        : i === 5
          ? { width: 3000, height: 4000 }
          : { width: 1800, height: 4000 },
    )

  it.each(['magazine', 'riso'] as const)(
    'is the best one that fills the opening, loved or not: %s',
    (style) => {
      const album = upright()
      const lead = leadOfChapter(compose(album, style), 0)
      expect(lead).toMatchObject({ template: 'full', slots: [{ photoId: album[5]!.id }] })
    },
  )

  it.each(['magazine', 'riso'] as const)(
    'runs across two pages when the best one that fills can: %s',
    (style) => {
      const album = evening((i) =>
        i === 2 ? { width: 1800, height: 4000, reactions: 9 } : { width: 4000, height: 2250 },
      )
      const lead = leadOfChapter(compose(album, style), 0)
      expect(lead.template).toBe('wide')
    },
  )

  it.each(['magazine', 'riso'] as const)(
    'stays the best one when none can fill the opening: %s',
    (style) => {
      const album = evening((i) => ({ width: 1800, height: 4000, reactions: i === 2 ? 9 : 0 }))
      const lead = leadOfChapter(compose(album, style), 0)
      expect(lead).toMatchObject({ template: 'single', slots: [{ photoId: album[2]!.id }] })
    },
  )

  it('keeps La Gazette’s rule when the host asks for its opening in a style that bleeds', () => {
    const album = upright()
    const plan = composeBook(inputOf(album), { ...optionsFor('magazine'), opener: 'bandeau' })
    expect(leadOfChapter(plan, 0).slots[0]!.photoId).toBe(album[2]!.id)
  })

  it('does not change in a style whose opening is mounted', () => {
    // A square one fills any page: Souvenir still opens on the most loved, held in its mount.
    const album = evening((i) =>
      i === 2
        ? { width: 1800, height: 4000, reactions: 9 }
        : i === 5
          ? { width: 3000, height: 3000, reactions: 4 }
          : {},
    )
    expect(leadOfChapter(compose(album, 'souvenir'), 0).slots[0]!.photoId).toBe(album[2]!.id)
  })

  it('takes a filling one again when the lead leaves the book', () => {
    // No point of interest: no double page, so the lead keeps its single whole page.
    const album = evening((i) => ({
      autoFocal: null,
      ...(i === 0
        ? { reactions: 9 }
        : i === 1
          ? { width: 1800, height: 4000, reactions: 8 }
          : i === 2
            ? { reactions: 1 }
            : {}),
    }))
    const draft = createDraft(inputOf(album), optionsFor('classique'), new Date(0))
    const repaired = repairDraft(draft, withoutPhotos(factsOf(inputOf(album)), [album[0]!.id])).plan
    expect(leadOfChapter(repaired, 0)).toMatchObject({
      template: 'bleedPage',
      slots: [{ photoId: album[2]!.id }],
    })
  })
})

describe('what the book puts on a whole page by itself is never warned about (spec 53)', () => {
  // 2400 x 1800: under 150 dpi across a double page. 1700 x 1300: 157 dpi on a single one.
  const soft = (i: number): Partial<BookPhoto> =>
    i % 3 === 0 ? { width: 1700, height: 1300 } : { width: 2400, height: 1800 }

  it.each(['classique', 'noir', 'magazine', 'souvenir', 'riso'] as const)(
    'has no resolution point in the proof: %s',
    (style) => {
      const album = evening((i) => ({ ...soft(i), reactions: i % 3 === 0 ? 9 : 1 }))
      const draft = createDraft(inputOf(album), optionsFor(style), new Date(0))
      const proof = proofBook(draft, factsOf(inputOf(album)), { texts: {}, captions: {} })
      expect([...proof.block, ...proof.check].filter((p) => p.kind.startsWith('dpi'))).toEqual([])
      expect(draft.plan.pages.map((p) => p.template)).not.toContain('bleedSpread')
    },
  )

  it.each(['classique', 'noir', 'magazine', 'riso'] as const)(
    'gives two pages to a phone’s photograph, and the proof says nothing of it: %s',
    (style) => {
      const album = evening(() => ({ width: 2560, height: 1440 }))
      const draft = createDraft(inputOf(album), optionsFor(style), new Date(0))
      expect(draft.plan.pages.map((p) => p.template)).toContain(
        style === 'classique' || style === 'noir' ? 'bleedSpread' : 'wide',
      )
      const proof = proofBook(draft, factsOf(inputOf(album)), { texts: {}, captions: {} })
      expect([...proof.block, ...proof.check].filter((p) => p.kind.startsWith('dpi'))).toEqual([])
    },
  )

  it.each(['magazine', 'souvenir', 'riso'] as const)(
    'opens on two pages only with a photograph sharp across them: %s',
    (style) => {
      const templates = (width: number) =>
        compose(
          evening(() => ({ width, height: Math.round((width * 9) / 16) })),
          style,
        ).pages.map((p) => p.template)
      expect(templates(2560)).toContain('wide')
      expect(templates(2400)).not.toContain('wide')
    },
  )

  it('lets the host keep a double page with a phone’s photograph', () => {
    const album = evening()
    const draft = createDraft(inputOf(album), optionsFor('classique'), new Date(0))
    const spread = draft.plan.pages.find((p) => p.template === 'bleedSpread')!
    const facts = factsOf(inputOf(album))
    const spare = [...facts.photos.keys()].find(
      (id) => !draft.plan.pages.some((p) => p.slots.some((s) => s.photoId === id)),
    )
    const chosen = spare ?? spread.slots[0]!.photoId
    const soft = { ...facts.photos.get(chosen)!, width: 2560, height: 1920 }
    expect(takesSpread(soft)).toBe(true)
    const done = applyBookEdit(
      draft,
      { op: 'replacePhoto', page: spread.id!, slot: 0, photoId: chosen },
      { ...facts, photos: new Map(facts.photos).set(chosen, soft) },
    )
    // With no spare photograph the stored page is only repaired, against the same, smaller, photograph.
    const plan = done.ok
      ? done.value.draft.plan
      : repairDraft(draft, { ...facts, photos: new Map(facts.photos).set(chosen, soft) }).plan
    expect(plan.pages.find((p) => p.id === spread.id)!.template).toBe('bleedSpread')
    expect(takesFullPage(soft)).toBe(true)
  })

  it('makes a single page of a double one whose photograph no longer holds two pages, nor one', () => {
    const album = evening()
    const draft = createDraft(inputOf(album), optionsFor('classique'), new Date(0))
    const spread = draft.plan.pages.find((p) => p.template === 'bleedSpread')!
    const facts = factsOf(inputOf(album))
    const id = spread.slots[0]!.photoId
    const small = { ...facts.photos.get(id)!, width: 800, height: 600 }
    const plan = repairDraft(draft, { ...facts, photos: new Map(facts.photos).set(id, small) }).plan
    expect(plan.pages.find((p) => p.id === spread.id)!.template).toBe('single')
  })

  it('ends on the last photograph that is sharp on a whole page', () => {
    const photos = new Map(
      [
        ['a', 1, 1654],
        ['b', 2, 1600],
      ].map(([id, minute, px]) => [
        id as never,
        { width: px as number, height: px as number, createdAt: new Date(Number(minute)) },
      ]),
    )
    const plan = {
      pages: [
        {
          template: 'grid4' as const,
          slots: [{ photoId: 'a' as never }, { photoId: 'b' as never }],
        },
      ],
    }
    expect(closingPhotoOf(plan, photos)).toBe('a')
  })
})

describe('the book asks as much of the photograph a repair brings to an opening (spec 53)', () => {
  /** The chapter's two most loved are sharp everywhere; what is left after the first one varies. */
  const album = (second: Partial<BookPhoto>, third: Partial<BookPhoto> = {}) =>
    evening((i) => ({
      autoFocal: null,
      ...(i === 0
        ? { reactions: 9 }
        : i === 1
          ? { reactions: 8, ...second }
          : i === 2
            ? { reactions: 1, ...third }
            : {}),
    }))
  const soft = { width: 1700, height: 1300 }
  const without = (photos: BookPhoto[], style: BookStyle, template: string) => {
    const draft = createDraft(inputOf(photos), optionsFor(style), new Date(0))
    const lead = leadOfChapter(draft.plan, 0)
    expect(lead.template).toBe(template)
    const facts = withoutPhotos(factsOf(inputOf(photos)), [lead.slots[0]!.photoId])
    const after = repairDraft(draft, facts).plan.pages.find((p) => p.id === lead.id)!
    const proof = proofBook(draft, facts, { texts: {}, captions: {} })
    const warned = [...proof.block, ...proof.check].filter(
      (p) => p.kind.startsWith('dpi') && p.pageId === lead.id,
    )
    return { after, warned }
  }

  it.each([
    ['magazine', 'full'],
    ['classique', 'bleedPage'],
  ] as const)('passes over a soft one for a sharp one: %s', (style, template) => {
    const photos = album(soft)
    const { after, warned } = without(photos, style, template)
    expect(after).toMatchObject({ template, slots: [{ photoId: photos[2]!.id }] })
    expect(warned).toEqual([])
  })

  it.each([
    ['magazine', 'full'],
    ['classique', 'bleedPage'],
  ] as const)('gives the whole page up when none is sharp: %s', (style, template) => {
    const photos = evening((i) => ({ autoFocal: null, ...(i === 0 ? { reactions: 9 } : soft) }))
    const { after, warned } = without(photos, style, template)
    expect(after.template).toBe('single')
    expect(warned).toEqual([])
  })

  it.each([
    ['a whole page', { width: 2400, height: 1800 }, 'bleedPage'],
    ['a single one', soft, 'single'],
  ] as const)('steps a double page down to %s', (_, rest, template) => {
    // Only the first may take the double page: it has a point of interest off the fold.
    const photos = evening((i) =>
      i === 0 ? { reactions: 9 } : { ...rest, autoFocal: null, reactions: 0 },
    )
    const draft = createDraft(inputOf(photos), optionsFor('classique'), new Date(0))
    const spread = draft.plan.pages.find((p) => p.template === 'bleedSpread')!
    const facts = withoutPhotos(factsOf(inputOf(photos)), [spread.slots[0]!.photoId])
    expect(spread.chapter).toBe(0)
    const after = repairDraft(draft, facts).plan.pages.find((p) => p.id === spread.id)!
    expect(after.template).toBe(template)
  })

  const wide = { width: 3840, height: 2160 }

  it('keeps a wide opening on a sharp photograph when there is one', () => {
    const photos = evening((i) => ({
      ...wide,
      ...(i === 0
        ? { reactions: 9 }
        : i === 1
          ? { width: 2400, height: 1350, reactions: 8 }
          : i === 2
            ? { reactions: 1 }
            : {}),
    }))
    const sharp = without(photos, 'magazine', 'wide')
    expect(sharp.after).toMatchObject({ template: 'wide', slots: [{ photoId: photos[2]!.id }] })
    expect(sharp.warned).toEqual([])
  })

  it.each([
    ['magazine', 'full', { width: 2400, height: 1800 }],
    ['magazine', 'single', { width: 1667, height: 4000 }],
    ['souvenir', 'single', { width: 1667, height: 4000 }],
  ] as const)(
    'gives up a wide opening for an opening page and a facing one when none holds two pages: %s, %s',
    (style, template, rest) => {
      const photos = evening((i) =>
        i === 0 ? { ...wide, reactions: 9 } : { ...rest, autoFocal: null },
      )
      const draft = createDraft(inputOf(photos), optionsFor(style), new Date(0))
      const lead = leadOfChapter(draft.plan, 0)
      expect(lead.template).toBe('wide')
      const facts = withoutPhotos(factsOf(inputOf(photos)), [photos[0]!.id])
      const repaired = repairDraft(draft, facts)
      const at = repaired.plan.pages.findIndex((p) => p.id === lead.id)
      expect(repaired.plan.pages[at]).toMatchObject({ template, chapter: 0 })
      expect(repaired.plan.pages[at - 1]).toMatchObject({
        template: 'chapter',
        slots: [],
        chapter: 0,
      })
      expect(repaired.plan.chapters[0]!.firstPage).toBe(draft.plan.chapters[0]!.firstPage)
      expect(repaired.plan.chapters[1]!.firstPage % 2).toBe(draft.plan.chapters[1]!.firstPage % 2)
      expect(repairDraft(repaired, facts).plan).toEqual(repaired.plan)
      const proof = proofBook(draft, facts, { texts: {}, captions: {} })
      expect([...proof.block, ...proof.check].filter((p) => p.kind.startsWith('dpi'))).toEqual([])
    },
  )
})

describe('a draft with a composed double page (review of 24/12/2026)', () => {
  /** The only photograph fit for two pages: a chapter's lead (`lead`), or another one of the chapter. */
  const album = (lead: boolean) =>
    evening((i) => ({
      autoFocal: i === (lead ? 0 : 12) ? off : null,
      reactions: i === 0 || i === 8 ? 9 : i === 12 ? 5 : 0,
    }))
  const drafted = (style: BookStyle, lead: boolean) => {
    const input = inputOf(album(lead))
    const draft = createDraft(input, optionsFor(style, false), new Date(0))
    const spread = draft.plan.pages.find((p) => p.template === 'bleedSpread')!
    expect(spread.chapter).toBe(lead ? 0 : undefined)
    return { input, draft, spread, facts: factsOf(input) }
  }

  it.each([
    ['classique', 'noir', false],
    ['noir', 'classique', false],
    ['classique', 'noir', true],
  ] as const)('keeps its pages from %s to %s (a lead: %s)', (from, to, lead) => {
    const { input, draft } = drafted(from, lead)
    const { draft: after, report } = recompose(draft, { ...draft.options, style: to }, input)
    expect(report.planKept).toBe(true)
    expect(after.plan).toBe(draft.plan)
  })

  it('is still composed again for a style without double pages of that kind', () => {
    const { input, draft } = drafted('classique', false)
    const next = { ...draft.options, style: 'magazine' as const }
    expect(recompose(draft, next, input).report.planKept).toBe(false)
  })

  it('stays open to edits once pages stand before a lead that loses its double page', () => {
    const { draft, spread, facts } = drafted('classique', true)
    const must = (from: typeof draft, edit: BookEdit) => {
      const done = applyBookEdit(from, edit, facts)
      if (!done.ok) throw new Error(JSON.stringify(done.error))
      return done.value.draft
    }
    const opening = draft.plan.pages.find((p) => p.template === 'chapter' && p.chapter === 0)!
    const spare = draft.plan.pages.flatMap((p) => p.slots.map((s) => s.photoId)).slice(-4)
    let d = draft
    for (const photoId of spare) d = must(d, { op: 'removePhoto', photoId })
    for (const photoId of spare.slice(0, 2))
      d = must(d, { op: 'addPhotoPage', after: opening.id!, photoIds: [photoId] })
    d = must(d, { op: 'removePhoto', photoId: spread.slots[0]!.photoId })
    expect(draftViolations(d, facts)).toEqual([])
    expect(must(d, { op: 'setText', key: 'title', text: 'Nos 30 ans' }).edits).toBeDefined()
  })
})
