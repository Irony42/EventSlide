import { describe, expect, it } from 'vitest'
import { holdsSpread, takesFullPage } from './bookHeroPage'
import { closingPhotoOf } from './bookClosing'
import { createDraft, factsOf } from './bookDraft'
import { applyBookEdit, repairDraft } from './bookEditPlan'
import type { BookInput, BookPhoto } from './bookInput'
import type { BookOptionsV2, BookStyle } from './bookOptionsV2'
import { composeBook, type BookPlan } from './bookPlan'
import { proofBook } from './bookProof'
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

  it('does not change in a style without whole pages', () => {
    const album = photos()
    expect(leadOfChapter(compose(album, 'magazine'), 0).slots[0]!.photoId).toBe(album[2]!.id)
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
  // 2600 x 1950: 157 dpi across a double page, 236 on a single one. 1700 x 1300: 157 dpi on a single one.
  const soft = (i: number): Partial<BookPhoto> =>
    i % 3 === 0 ? { width: 1700, height: 1300 } : { width: 2600, height: 1950 }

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

  it.each(['magazine', 'souvenir', 'riso'] as const)(
    'opens on two pages only with a photograph sharp across them: %s',
    (style) => {
      const templates = (width: number) =>
        compose(
          evening(() => ({ width, height: Math.round((width * 9) / 16) })),
          style,
        ).pages.map((p) => p.template)
      expect(templates(3308)).toContain('wide')
      expect(templates(3200)).not.toContain('wide')
    },
  )

  it('lets the host keep a double page the proof only warns about', () => {
    const album = evening()
    const draft = createDraft(inputOf(album), optionsFor('classique'), new Date(0))
    const spread = draft.plan.pages.find((p) => p.template === 'bleedSpread')!
    const facts = factsOf(inputOf(album))
    const spare = [...facts.photos.keys()].find(
      (id) => !draft.plan.pages.some((p) => p.slots.some((s) => s.photoId === id)),
    )
    const chosen = spare ?? spread.slots[0]!.photoId
    const soft = { ...facts.photos.get(chosen)!, width: 2600, height: 1950 }
    expect(holdsSpread(soft)).toBe(true)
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
