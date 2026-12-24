import { describe, expect, it } from 'vitest'
import { asPhotoId } from '../shared/ids'
import type { BookPhoto } from './bookInput'
import {
  LEAD_PAGE,
  composeLead,
  leadSources,
  placeWords,
  leadAspect,
  type Lead,
  type LeadColumns,
  type LeadMeasure,
  type LeadWord,
  quotedOnFacing,
} from './bookGazetteLead'
import { composeBook } from './bookPlan'
import { slotForStyle } from './bookSlots'
import { BOOK_STYLE_DEFS } from './bookStyles'
import { BOOK_MAX_CROP } from './bookTemplates'
import { COUNTS, OPTIONS, makeMessage, makePhoto } from './testing/bookFixtures'

/** Spec 53, P14: La Gazette's section opening is a front page. */

const word = (text: string, author: string | null = 'Léa'): LeadWord => ({ text, author })
const WORDS = [word('Une soirée magnifique.'), word('Vive les mariés !', 'Karim'), word('Merci.')]
const ASPECTS = [16 / 9, 3 / 2, 4 / 3, 1, 3 / 4, 9 / 16, 3]

/** A glyph half its size wide, a line 1.25 times its size high. */
const measure: LeadMeasure = ({ text, size, width }) =>
  text
    .split('\n')
    .reduce((sum, p) => sum + Math.ceil(p.length / Math.floor(width / (size * 0.5))), 0) *
  size *
  1.25

const rightOf = (box: { x: number; w: number }) => box.x + box.w
const upright = { width: 1000, height: 1500 }
const bottomOf = (box: { y: number; h: number }) => box.y + box.h
const area = (lead: Lead) => lead.photo!.w * lead.photo!.h

describe('composeLead', () => {
  it('runs a landscape photograph across the page, three columns under it', () => {
    const lead = composeLead(3 / 2, null, WORDS, measure)

    expect(lead.photo!.w).toBeGreaterThan(180)
    expect(lead.columns).toMatchObject({ x: LEAD_PAGE.left, w: LEAD_PAGE.width, count: 3 })
    expect(lead.columns!.y).toBeGreaterThanOrEqual(bottomOf(lead.byline!))
    expect(lead.words.map(({ text, author }) => ({ text, author }))).toEqual(WORDS)
    expect(lead.words.map((w) => w.column)).toEqual([0, 1, 2])
  })

  it('stands an upright photograph beside one column, the two filling the width', () => {
    const lead = composeLead(3 / 4, null, WORDS, measure)

    expect(lead.columns!.count).toBe(1)
    expect(lead.columns!.x).toBeGreaterThan(rightOf(lead.photo!))
    expect(rightOf(lead.columns!)).toBeCloseTo(LEAD_PAGE.left + LEAD_PAGE.width)
    expect(lead.photo!.x - LEAD_PAGE.left).toBeLessThan(3)
  })

  it.each(ASPECTS)(
    'at aspect %s: keeps everything on the page, never cuts more than the crop ceiling, and gives the photograph the room when there is no word',
    (aspect) => {
      for (const caption of ['Le gâteau', null]) {
        const with_ = composeLead(aspect, caption, WORDS, measure)
        const without = composeLead(aspect, caption, [], measure)
        for (const lead of [with_, without]) {
          const shape = lead.photo!.w / lead.photo!.h
          expect(1 - Math.min(shape / aspect, aspect / shape)).toBeLessThanOrEqual(
            BOOK_MAX_CROP + 1e-9,
          )
          for (const box of [lead.photo, lead.byline, lead.caption, lead.columns]) {
            if (box === null) continue
            expect(box.x).toBeGreaterThanOrEqual(LEAD_PAGE.left)
            expect(rightOf(box)).toBeLessThanOrEqual(LEAD_PAGE.left + LEAD_PAGE.width + 1e-9)
            expect(bottomOf(box)).toBeLessThanOrEqual(LEAD_PAGE.bottom + 1e-9)
          }
          expect(lead.caption === null).toBe(caption === null)
        }
        expect(without.columns).toBeNull()
        expect(without.words).toEqual([])
        expect(area(without)).toBeGreaterThanOrEqual(area(with_))
      }
    },
  )

  it('is taller without any word', () => {
    expect(composeLead(4 / 3, null, [], measure).photo!.h).toBeGreaterThan(
      composeLead(4 / 3, null, WORDS, measure).photo!.h + 15,
    )
  })

  it('gives the photograph the room when no word fits', () => {
    const lead = composeLead(3 / 2, null, [word('Trop long. '.repeat(200))], measure)

    expect(lead.columns).toBeNull()
    expect(lead.photo).toEqual(composeLead(3 / 2, null, [], measure).photo)
  })

  it.each(ASPECTS)(
    'at aspect %s: gives a tall caption the room it needs, on the page',
    (aspect) => {
      const tall: LeadMeasure = (r) => (r.role === 'caption' ? 60 : measure(r))
      const lead = composeLead(aspect, 'LE GÂTEAU', WORDS, tall)

      expect(lead.caption!.h).toBeCloseTo((60 * 25.4) / 72)
      expect(bottomOf(lead.caption!)).toBeLessThanOrEqual(LEAD_PAGE.bottom + 1e-9)
    },
  )

  it('says the size at which the whole caption fits its box, the usual one when it can', () => {
    expect(composeLead(3 / 2, 'Le gâteau', WORDS, measure).captionSize).toBe(12.5)
    const long = 'MERCI POUR TOUT '.repeat(9)
    const lead = composeLead(3 / 4, long, WORDS, measure)

    expect(lead.captionSize).toBeLessThan(12.5)
    expect(
      measure({
        text: long,
        role: 'caption',
        size: lead.captionSize,
        width: (lead.caption!.w / 210) * 595.28 * 0.96,
      }),
    ).toBeLessThanOrEqual((lead.caption!.h / 25.4) * 72 + 0.01)
  })

  it('keeps the whole page for the columns when the section has no lead photograph', () => {
    const lead = composeLead(null, null, WORDS, measure)

    expect(lead.photo).toBeNull()
    expect(lead.columns).toMatchObject({ y: LEAD_PAGE.photoTop, count: 3 })
  })
})

describe('leadAspect', () => {
  const rows = new Map([[asPhotoId('p'), { width: 300, height: 200 }]])
  const page = (...ids: string[]) => ({
    template: 'chapter' as const,
    chapter: 0,
    slots: ids.map((id) => ({ photoId: asPhotoId(id) })),
  })

  it('is the shape of the photograph the page holds, and nothing when it holds none', () => {
    expect(leadAspect(page('p'), rows)).toBe(1.5)
    expect(leadAspect(page(), rows)).toBeNull()
    expect(leadAspect(page('gone'), rows)).toBeNull()
  })
})

describe('composeLead, with fewer words than columns', () => {
  it('shares the width between two words', () => {
    expect(composeLead(3 / 2, null, WORDS.slice(0, 2), measure).columns!.count).toBe(2)
  })

  it('has neither columns nor words on a page with no photograph and nothing to say', () => {
    expect(composeLead(null, null, [], measure)).toMatchObject({ photo: null, columns: null })
  })

  it('keeps three columns when the wider one, set larger, would lose a word', () => {
    // Taller than the room as soon as it is set at the single column's size.
    const larger: LeadMeasure = ({ size }) => (size > 10 ? 10_000 : 12)
    const lead = composeLead(3 / 2, null, [word('Merci.', null)], larger)

    expect(lead.columns!.count).toBe(3)
    expect(lead.words).toHaveLength(1)
  })
})

describe('placeWords', () => {
  const box: LeadColumns = {
    x: 12.6,
    y: 170,
    w: 184.8,
    h: 27,
    count: 3,
    size: 10,
    signatureSize: 8.5,
  }

  it('takes a word whole or leaves it, and goes on to the next', () => {
    const long = word('Un message bien trop long pour la place. '.repeat(20))
    const chosen = placeWords([word('Bravo.'), long, word('Merci.')], box, measure)

    expect(chosen.map((w) => w.text)).toEqual(['Bravo.', 'Merci.'])
  })

  it('counts the space under the hairline that opens the columns', () => {
    const flat: LeadMeasure = () => 28
    const oneColumn = { ...box, count: 1 as const }
    // 28 pt are 9.9 mm: with the 2 mm over the first word they do not fit 11.5 mm.
    expect(placeWords([word('Bravo.', null)], { ...oneColumn, h: 11.5 }, flat)).toEqual([])
    expect(placeWords([word('Bravo.', null)], { ...oneColumn, h: 12 }, flat)).toHaveLength(1)
  })

  it('measures in a column narrower than the drawn one, for a browser that wraps earlier', () => {
    const widths: number[] = []
    placeWords([word('Bravo.', null)], { ...box, count: 1 }, (r) => (widths.push(r.width), 10))

    expect(widths[0]!).toBeLessThan((box.w / 210) * 595.28 * 0.97)
  })

  it('drops the empty lines of a message, so what is measured is what is drawn', () => {
    expect(placeWords([word('Oui.\n\n\nNon.', null)], box, measure)[0]!.text).toBe('Oui.\nNon.')
  })

  it('holds no more than the columns do', () => {
    const many = Array.from({ length: 40 }, (_, i) => word(`Message numéro ${i} de la soirée.`))

    expect(placeWords(many, box, measure).length).toBeLessThan(8)
  })
})

describe('leadSources', () => {
  const photos = (): BookPhoto[] => [
    ...Array.from({ length: 10 }, (_, i) => makePhoto({ minute: i })),
    ...Array.from({ length: 10 }, (_, i) => makePhoto({ minute: 200 + i })),
  ]
  const planOf = () =>
    composeBook(
      {
        photos: photos(),
        messages: Array.from({ length: 6 }, (_, i) => makeMessage({ n: i + 1, length: 20 })),
        counts: COUNTS,
      },
      { ...OPTIONS, style: 'gazette', includeGuestbook: true },
    )

  it('takes the captions the section prints elsewhere, never the lead one, then its share of the guest book', () => {
    const plan = planOf()
    const openings = plan.pages.filter((page) => page.template === 'chapter')
    const printed = leadSources(plan, 'gazette', 0)
    const captions = printed.flatMap((s) => (s.kind === 'caption' ? [s.photoId] : []))

    expect(captions).not.toContain(openings[0]!.slots[0]!.photoId)
    // Gazette prints a caption only under a large photograph: a small cell's is never taken.
    for (const id of captions) {
      const page = plan.pages.find((p) => p.slots.some((slot) => slot.photoId === id))!
      const at = page.slots.findIndex((slot) => slot.photoId === id)
      expect(slotForStyle(BOOK_STYLE_DEFS.gazette, page.template, at).w).toBeGreaterThanOrEqual(50)
    }
    expect(printed.filter((s) => s.kind === 'message').length).toBeGreaterThan(0)
  })

  it('gives each section its own messages, every one once', () => {
    const plan = planOf()
    const messagesOf = (index: number) =>
      leadSources(plan, 'gazette', index).flatMap((s) =>
        s.kind === 'message' ? [s.messageId] : [],
      )
    const all = plan.chapters.flatMap((c) => messagesOf(c.index))

    expect(plan.chapters).toHaveLength(2)
    expect(new Set(all).size).toBe(6)
    expect(all).toHaveLength(6)
  })
})

describe('leadSources, after the last section', () => {
  it('leaves the captions of the mission and favourites pages to those pages', () => {
    const plan = composeBook(
      {
        photos: [
          ...Array.from({ length: 10 }, (_, i) => makePhoto({ minute: i })),
          ...Array.from({ length: 10 }, (_, i) => makePhoto({ minute: 200 + i })),
        ],
        messages: [],
        counts: COUNTS,
      },
      { ...OPTIONS, style: 'gazette' },
    )
    const after = (id: string, over: object) => ({
      template: 'single' as const,
      slots: [{ photoId: asPhotoId(id) }],
      ...over,
    })
    const extended = {
      ...plan,
      pages: [...plan.pages, after('mission', { missionId: 'm-1' }), after('later', {})],
    }
    const favourites = {
      ...plan,
      pages: [...plan.pages, after('favourite', { template: 'favourites' }), after('later', {})],
    }
    const taken = (p: typeof plan) =>
      leadSources(p, 'gazette', plan.chapters.length - 1).flatMap((source) =>
        source.kind === 'caption' ? [source.photoId] : [],
      )

    expect(taken(plan).length).toBeGreaterThan(0)
    expect(taken(extended)).toEqual(taken(plan))
    expect(taken(favourites)).toEqual(taken(plan))
  })
})

describe('the lead of a Gazette section', () => {
  const section = (over: Partial<BookPhoto>[]) => {
    const rows = [
      ...over.map((o, i) => makePhoto({ minute: i, ...o })),
      ...Array.from({ length: 6 }, (_, i) => makePhoto({ minute: 10 + i, ...upright })),
      ...Array.from({ length: 6 }, (_, i) => makePhoto({ minute: 200 + i })),
    ]
    const plan = composeBook(
      { photos: rows, messages: [], counts: COUNTS },
      { ...OPTIONS, style: 'gazette' },
    )
    return plan.pages.find((page) => page.template === 'chapter')!.slots[0]!.photoId
  }
  const id = (value: string) => asPhotoId(value)

  it('is the most prominent landscape photograph', () => {
    const lead = section([
      { id: id('upright-loved'), ...upright, reactions: 9 },
      { id: id('landscape'), reactions: 1 },
      { id: id('plain'), ...upright },
    ])

    expect(lead).toBe('landscape')
  })

  it('is never a photograph the host did not highlight in place of one they did', () => {
    const lead = section([
      { id: id('upright-highlighted'), ...upright, highlighted: true },
      { id: id('landscape'), reactions: 9 },
    ])

    expect(lead).toBe('upright-highlighted')
  })
})

describe('a caption the columns quote from the facing page (spec 53)', () => {
  const [a, b] = ['a', 'b'].map(asPhotoId)
  const facing = { template: 'twoStack' as const, slots: [{ photoId: a! }, { photoId: b! }] }
  const words = [
    { text: 'Santé !', author: 'Léa', photoId: b! },
    { text: 'Merci', author: null },
  ]

  it('is not printed under its photograph: only those the columns carry', () => {
    expect(quotedOnFacing(facing, words)).toEqual(new Set([b]))
    expect(quotedOnFacing(facing, [])).toEqual(new Set())
  })

  it('has nothing to leave out when the opening faces no page', () => {
    expect(quotedOnFacing(undefined, words)).toEqual(new Set())
  })
})
