import { describe, expect, it } from 'vitest'
import { EVENT_LANGUAGES } from '../events/eventLanguage'
import { BOOK_LANGUAGES, BOOK_TEXTS, videosNoteFor } from './bookTexts'

describe('book texts', () => {
  it('cover exactly the languages of an event', () => {
    expect([...BOOK_LANGUAGES]).toEqual([...EVENT_LANGUAGES])
    expect(Object.keys(BOOK_TEXTS).sort()).toEqual([...EVENT_LANGUAGES].sort())
  })
  it('says nothing about videos when there are none, and agrees in number otherwise', () => {
    for (const language of EVENT_LANGUAGES) {
      expect(videosNoteFor(0, language)).toBeNull()
      expect(videosNoteFor(1, language)).toContain('1')
      expect(videosNoteFor(3, language)).toContain('3')
      expect(videosNoteFor(1, language)).not.toBe(videosNoteFor(3, language))
      expect(BOOK_TEXTS[language].createdWith).toContain('EventSlide')
    }
  })
})

describe('story texts', () => {
  it('exist in every language, with a singular where the count changes the sentence', () => {
    for (const language of EVENT_LANGUAGES) {
      const t = BOOK_TEXTS[language]
      expect(t.weekdays).toHaveLength(7)
      for (const moment of ['morning', 'afternoon', 'evening', 'night'] as const) {
        expect(t.moments[moment].title.length).toBeGreaterThan(2)
        expect(t.moments[moment].inline.length).toBeGreaterThan(2)
      }
      for (const text of [
        t.contents,
        t.statsTitle,
        t.statPhotos(3),
        t.statPhotographers(3),
        t.statHearts(3),
        t.statMessages(3),
        t.favourites,
        t.guestbook,
      ]) {
        expect(text.length).toBeGreaterThan(2)
      }
      expect(t.photoCount(1)).not.toBe(t.photoCount(3))
      expect(t.photoCount(3)).toContain('3')
      expect(t.extraMessages(1)).not.toBe(t.extraMessages(3))
      expect(t.extraMessages(3)).toContain('3')
      expect(t.voicesNotIncluded(1)).not.toBe(t.voicesNotIncluded(3))
      expect(t.voicesNotIncluded(3)).toContain('3')
      expect(t.thanksTo(12)).toContain('12')
      expect(t.thanksAnonymous(12)).toContain('12')
      expect(t.thanksTo(12)).not.toBe(t.thanksAnonymous(12))
      expect(t.timeRange('A', 'B')).toMatch(/A.*B/)
      expect(t.timeAt('A')).toContain('A')
      expect(t.timeAt('A')).not.toBe(t.timeRange('A', 'A'))
      expect(t.withDay('X', 'y')).toMatch(/X.*y/)
      expect(t.continued('T')).toContain('T')
      expect(t.mission('boire')).toContain('boire')
      expect(t.photoBy('Léa')).toMatch(/^\S+ Léa$/)
    }
  })

  it('agrees with a count of one on the figures and thanks pages', () => {
    for (const language of EVENT_LANGUAGES) {
      const t = BOOK_TEXTS[language]
      for (const label of [t.statPhotos, t.statPhotographers, t.statHearts, t.statMessages]) {
        expect(label(1), language).not.toBe(label(2))
      }
      expect(t.thanksTo(1), language).not.toContain('1')
      expect(t.thanksAnonymous(1), language).not.toContain('1')
    }
    const fr = BOOK_TEXTS.fr
    expect([fr.statPhotos(1), fr.statPhotographers(1), fr.thanksTo(1)]).toEqual([
      'photo partagée',
      'photographe',
      'Merci à notre photographe',
    ])
    // French and Portuguese put zero in the singular, as `formatters.ts` says for the app.
    for (const language of ['fr', 'pt'] as const) {
      const t = BOOK_TEXTS[language]
      for (const label of [t.statPhotos, t.statPhotographers, t.statHearts, t.statMessages]) {
        expect(label(0), language).toBe(label(1))
      }
    }
    expect(BOOK_TEXTS.en.statHearts(0)).toBe('hearts sent')
  })

  it('puts a non-breaking space before the colon of the French mission label', () => {
    expect(BOOK_TEXTS.fr.mission('x')).toBe('Mission : x')
  })
})

describe('the words of Planche-contact and Collection (spec 46)', () => {
  it('exist in every language, with a singular for one sticker and numbers in the sentences that carry them', () => {
    for (const language of EVENT_LANGUAGES) {
      const t = BOOK_TEXTS[language]
      expect(t.plate(3)).toContain('3')
      expect(t.views(12, 36)).toContain('12')
      expect(t.views(12, 36)).toContain('36')
      expect(t.views(36, 36)).toContain('36')
      expect(t.views(36, 36)).not.toBe(t.views(12, 36))
      expect(t.series(2)).toContain('2')
      expect(t.numbersRange('003', '014')).toContain('003')
      expect(t.numbersRange('003', '014')).toContain('014')
      expect(t.stickersIn(1)).toContain('1')
      expect(t.stickersIn(7)).toContain('7')
      for (const text of [t.circledNote, t.collectionComplete, t.emptyCase]) {
        expect(text.length).toBeGreaterThan(2)
      }
    }
  })
})

describe('the line under the photograph of a message alone on its page (spec 53, P7)', () => {
  it('is written in the language of the book', () => {
    const lines = EVENT_LANGUAGES.map((l) => [l, BOOK_TEXTS[l].messagePhoto('Léa', 'T')])

    expect(Object.fromEntries(lines)).toEqual({
      fr: 'Une photo de Léa, T',
      en: 'A photo by Léa, T',
      de: 'Ein Foto von Léa, T',
      es: 'Una foto de Léa, T',
      it: 'Una foto di Léa, T',
      nl: 'Een foto van Léa, T',
      pt: 'Uma foto de Léa, T',
    })
  })
})
