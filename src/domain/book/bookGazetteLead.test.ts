import { describe, expect, it } from 'vitest'
import { asPhotoId } from '../shared/ids'
import type { BookPhoto } from './bookInput'
import {
  LEAD_PAGE,
  composeLead,
  leadSources,
  placeWords,
  type Lead,
  type LeadWord,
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

const rightOf = (box: { x: number; w: number }) => box.x + box.w
const upright = { width: 1000, height: 1500 }
const bottomOf = (box: { y: number; h: number }) => box.y + box.h
const area = (lead: Lead) => lead.photo!.w * lead.photo!.h

describe('composeLead', () => {
  it('runs a landscape photograph across the page, three columns under it', () => {
    const lead = composeLead(3 / 2, false, WORDS)

    expect(lead.photo!.w).toBeGreaterThan(180)
    expect(lead.columns).toMatchObject({ x: LEAD_PAGE.left, w: LEAD_PAGE.width, count: 3 })
    expect(lead.columns!.y).toBeGreaterThanOrEqual(bottomOf(lead.byline!))
    expect(lead.words.map(({ text, author }) => ({ text, author }))).toEqual(WORDS)
    expect(lead.words.map((w) => w.column)).toEqual([0, 1, 2])
  })

  it('stands an upright photograph beside one column, the two filling the width', () => {
    const lead = composeLead(3 / 4, false, WORDS)

    expect(lead.columns!.count).toBe(1)
    expect(lead.columns!.x).toBeGreaterThan(rightOf(lead.photo!))
    expect(rightOf(lead.columns!)).toBeCloseTo(LEAD_PAGE.left + LEAD_PAGE.width)
    expect(lead.photo!.x - LEAD_PAGE.left).toBeLessThan(3)
  })

  it.each(ASPECTS)(
    'at aspect %s: keeps everything on the page, never cuts more than the crop ceiling, and gives the photograph the room when there is no word',
    (aspect) => {
      for (const hasCaption of [true, false]) {
        const with_ = composeLead(aspect, hasCaption, WORDS)
        const without = composeLead(aspect, hasCaption, [])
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
          expect(lead.caption === null).toBe(!hasCaption)
        }
        expect(without.columns).toBeNull()
        expect(without.words).toEqual([])
        expect(area(without)).toBeGreaterThanOrEqual(area(with_))
      }
    },
  )

  it('is taller without any word', () => {
    expect(composeLead(4 / 3, false, []).photo!.h).toBeGreaterThan(
      composeLead(4 / 3, false, WORDS).photo!.h + 15,
    )
  })

  it('gives the photograph the room when no word fits', () => {
    const lead = composeLead(3 / 2, false, [word('Trop long. '.repeat(200))])

    expect(lead.columns).toBeNull()
    expect(lead.photo).toEqual(composeLead(3 / 2, false, []).photo)
  })

  it('keeps the whole page for the columns when the section has no lead photograph', () => {
    const lead = composeLead(null, false, WORDS)

    expect(lead.photo).toBeNull()
    expect(lead.columns).toMatchObject({ y: LEAD_PAGE.photoTop, count: 3 })
  })
})

describe('placeWords', () => {
  const box = { x: 12.6, y: 170, w: 184.8, h: 27, count: 3 }

  it('takes a word whole or leaves it, and goes on to the next', () => {
    const long = word('Un message bien trop long pour la place. '.repeat(20))
    const chosen = placeWords([word('Bravo.'), long, word('Merci.')], box)

    expect(chosen.map((w) => w.text)).toEqual(['Bravo.', 'Merci.'])
  })

  it('holds no more than the columns do', () => {
    const many = Array.from({ length: 40 }, (_, i) => word(`Message numéro ${i} de la soirée.`))

    expect(placeWords(many, box).length).toBeLessThan(8)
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
