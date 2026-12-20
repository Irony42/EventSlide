import { asPhotoId } from '../shared/ids'
import { describe, expect, it } from 'vitest'
import { EVENT_LANGUAGES } from '../events/eventLanguage'
import type { BookInput, BookPhoto } from './bookInput'
import { chapterBrief, chapterTopHearts, editionsLine, standfirst } from './bookGazette'
import { GAZETTE_TEXTS } from './bookGazetteTexts'
import { composeBook } from './bookPlan'
import { BOOK_STYLE_DEFS } from './bookStyles'
import { BANDEAU_SLOT, BOOK_TEMPLATES } from './bookTemplates'
import { BOOK_TEXTS } from './bookTexts'
import { COUNTS, OPTIONS, makePhoto } from './testing/bookFixtures'

/** Spec 46, 7.3: La Gazette's lines come from the plan, its words from the style. */

const inputOf = (photos: BookPhoto[]): BookInput => ({
  photos,
  messages: [],
  counts: { ...COUNTS, photos: photos.length, photographers: 7, hearts: 12 },
})

/** Two evenings' halves, two hours apart, so the book opens two sections; the 3rd photograph of the first is loved. */
const twoSections = (): BookPhoto[] => [
  ...Array.from({ length: 8 }, (_, i) => makePhoto({ minute: i, reactions: i === 2 ? 5 : 0 })),
  ...Array.from({ length: 8 }, (_, i) => makePhoto({ minute: 200 + i })),
]

const gazette = (photos: BookPhoto[]) =>
  composeBook(inputOf(photos), { ...OPTIONS, style: 'gazette' })

describe('La Gazette in the plan', () => {
  it('puts the lead photograph of a section on its opening page, in the one page the other styles spend on two', () => {
    const plan = gazette(twoSections())
    const openings = plan.pages.filter((page) => page.template === 'chapter')

    expect(plan.chapters).toHaveLength(2)
    expect(openings).toHaveLength(2)
    for (const opening of openings) expect(opening.slots).toHaveLength(1)
    const classic = composeBook(inputOf(twoSections()), { ...OPTIONS, style: 'classique' })
    expect(
      classic.pages
        .filter((page) => page.template === 'chapter')
        .every((page) => page.slots.length === 0),
    ).toBe(true)
  })

  it('shows every photograph once: the lead on the opening page, the others after it', () => {
    const photos = twoSections()
    const plan = gazette(photos)
    const shown = plan.pages.flatMap((page) => page.slots.map((slot) => slot.photoId))

    expect(new Set(shown).size).toBe(photos.length)
    expect(shown).toHaveLength(photos.length)
  })

  it('has no double-page photograph, and sets its photographs whole in a white frame', () => {
    const plan = gazette(twoSections())

    expect(plan.pages.some((page) => page.template === 'wide')).toBe(false)
    expect(BOOK_STYLE_DEFS.gazette).toMatchObject({
      mount: 'whiteFrame',
      cover: 'masthead',
      chapterOpener: 'bandeau',
      columns: true,
      ours: true,
    })
  })

  it('gives the opening page its photograph a slot that holds it whole, 15 mm from the edge', () => {
    expect(BANDEAU_SLOT.contain).toBe(true)
    expect((BANDEAU_SLOT.x / 100) * 210).toBeGreaterThanOrEqual(15 - 0.01)
    expect(BOOK_TEMPLATES.chapter.slots).toHaveLength(0)
  })
})

describe('chapterTopHearts', () => {
  it('reads the most hearts a photograph of each section got, from the pages between its opening and the next', () => {
    expect(chapterTopHearts(gazette(twoSections()))).toEqual([5, 0])
  })

  it('does not count the favourites page, which repeats loved photographs of every section', () => {
    const photos = [
      ...Array.from({ length: 8 }, (_, i) => makePhoto({ minute: i, reactions: 1 })),
      ...Array.from({ length: 8 }, (_, i) =>
        makePhoto({ minute: 200 + i, reactions: i < 3 ? 9 : 0 }),
      ),
    ]
    const plan = gazette(photos)

    expect(plan.pages.some((page) => page.template === 'favourites')).toBe(true)
    expect(chapterTopHearts(plan)[0]).toBe(1)
    expect(chapterTopHearts(plan)[1]).toBe(9)
  })
})

describe('chapterTopHearts, the missions', () => {
  it('does not count a mission page: its photographs are copies the chapters already counted', () => {
    const plan = gazette(twoSections())
    const loved = asPhotoId('loved')
    const withMission = {
      ...plan,
      hearts: { ...plan.hearts, [loved]: 99 },
      pages: [
        ...plan.pages,
        { template: 'missionOpen' as const, slots: [{ photoId: loved }], missionId: 'm' as never },
      ],
    }
    expect(chapterTopHearts(withMission)).toEqual(chapterTopHearts(plan))
  })
})

describe('chapterBrief', () => {
  it('says how many photographs came and when, the heart count only when there is one, and the order', () => {
    const plan = gazette(twoSections())
    const first = chapterBrief(plan, 0, 'Europe/Paris', 'en')
    const second = chapterBrief(plan, 1, 'Europe/Paris', 'en')

    expect(first).toHaveLength(3)
    expect(first[0]).toContain('8 photos')
    expect(first[1]).toContain('5 hearts')
    expect(second).toHaveLength(2)
    expect(second.join(' ')).not.toContain('heart')
    expect(first.at(-1)).toBe(GAZETTE_TEXTS.en.briefOrder)
  })

  it('says the time once when the section starts and ends on the same minute, in the seven languages', () => {
    const plan = gazette(twoSections())
    const lone = {
      ...plan,
      chapters: [{ ...plan.chapters[0]!, endMs: plan.chapters[0]!.startMs, photoCount: 1 }],
    }
    for (const language of ['fr', 'de', 'en', 'es', 'it', 'nl', 'pt'] as const) {
      const clocks = chapterBrief(lone, 0, 'Europe/Paris', language)[0]!.match(
        /\d{1,2}(?::|\s?h\s?)\d{2}/g,
      )!
      expect(clocks).toHaveLength(1)
      const edition = editionsLine(lone, 'Europe/Paris', language)!.match(
        /\d{1,2}(?::|\s?h\s?)\d{2}/g,
      )!
      expect(edition).toHaveLength(1)
    }
    expect(chapterBrief(lone, 0, 'Europe/Paris', 'en')[0]).toMatch(/^At \d/)
    expect(chapterBrief(lone, 0, 'Europe/Paris', 'fr')[0]).toMatch(/^À \d/)
  })

  it('is empty for a section the plan does not have', () => {
    expect(chapterBrief(gazette(twoSections()), 9, 'Europe/Paris', 'fr')).toEqual([])
  })
})

describe('editionsLine and standfirst', () => {
  it('counts the sections and reads the hours of the first and of the last in the book zone', () => {
    const plan = gazette(twoSections())

    expect(editionsLine(plan, 'Europe/Paris', 'en')).toMatch(/^2 editions, from .+ to .+$/)
    expect(editionsLine({ ...plan, chapters: [] }, 'Europe/Paris', 'en')).toBeNull()
  })

  it("lists the counts of the evening: the photographs and the photographers in the language's number, hearts and words when several", () => {
    const plan = gazette(twoSections())
    const t = BOOK_TEXTS.en

    expect(standfirst({ ...plan, includedMessages: 6 }, 'en')).toBe(
      `16 photos, 7 guests, 12 ${t.statHearts}, 6 ${t.statMessages}.`,
    )
  })

  it.each(EVENT_LANGUAGES)(
    '%s: a small evening reads in the singular and drops what is zero or one',
    (language) => {
      const plan = gazette(twoSections())
      const small = {
        ...plan,
        counts: { ...plan.counts, photos: 1, photographers: 1, hearts: 0 },
        includedMessages: 0,
      }
      const one = standfirst(small, language)

      expect(one).toBe(
        `${BOOK_TEXTS[language].photoCount(1)}, ${GAZETTE_TEXTS[language].guests(1)}.`,
      )
      expect(one).not.toMatch(/\b[01] \p{L}+s\b/u)
      expect(
        standfirst(
          { ...small, counts: { ...small.counts, hearts: 1 }, includedMessages: 1 },
          language,
        ),
      ).toBe(one)
    },
  )

  it('tells the French apostrophe typographically', () => {
    const plan = { ...gazette(twoSections()), includedMessages: 6 }

    expect(standfirst(plan, 'fr')).not.toContain("'")
  })
})

describe('the words of La Gazette', () => {
  it.each(EVENT_LANGUAGES)(
    '%s: every string is there, the counts agree in number and the credit line has its parts',
    (language) => {
      const t = GAZETTE_TEXTS[language]
      for (const text of [
        t.name,
        t.issue,
        t.edition,
        t.front,
        t.inIssue,
        t.letters,
        t.classifieds,
        t.ours,
        t.made,
        t.circulation,
        t.signoff,
        t.briefOrder,
        ...t.ads,
      ]) {
        expect(text.trim().length, text).toBeGreaterThan(2)
      }
      expect(t.ads).toHaveLength(3)
      expect(t.guests(1)).not.toBe(t.guests(5))
      expect(t.guests(5)).toContain('5')
      expect(t.editions(1, 'A')).not.toBe(t.editions(3, 'A'))
      expect(t.editions(3, 'A')).toMatch(/3.*A/)
      expect(t.briefArrived(1, 'A')).not.toBe(t.briefArrived(4, 'A'))
      expect(t.briefArrived(4, 'A')).toMatch(/4/)
      expect(t.briefLoved(1)).not.toBe(t.briefLoved(7))
      expect(t.briefLoved(7)).toContain('7')
      expect(t.byline('Léa', '21:47')).toMatch(/Léa.*21:47/)
      expect(t.byline(null, '21:47')).toBe('21:47')
    },
  )

  it('writes the French credit line with a non-breaking space before its colon', () => {
    expect(GAZETTE_TEXTS.fr.byline('Léa', '21:47')).toBe('Photo : Léa, 21:47')
  })

  it('is part of the book texts of every language', () => {
    for (const language of EVENT_LANGUAGES)
      expect(BOOK_TEXTS[language].gazette).toBe(GAZETTE_TEXTS[language])
  })
})
