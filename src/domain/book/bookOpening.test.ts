import { describe, expect, it } from 'vitest'
import type { PlanPage } from './bookPlan'
import {
  creditedPairs,
  openingCredit,
  openingLayout,
  openingMetaLines,
  opensLarge,
  OPENING,
} from './bookOpening'
import { BOOK_STYLE_DEFS } from './bookStyles'
import { BOOK_TEXTS } from './bookTexts'

const { classique, noir, magazine } = BOOK_STYLE_DEFS
const page = (template: PlanPage['template'], chapter?: number): PlanPage => ({
  template,
  slots: [],
  ...(chapter === undefined ? {} : { chapter }),
})

describe('the large chapter opening (spec 53, P18)', () => {
  it('is for the styles with whole pages only, on their own openers', () => {
    expect([classique, noir].map(opensLarge)).toEqual([true, true])
    expect(opensLarge(magazine)).toBe(false)
    expect(opensLarge({ ...classique, chapterOpener: 'hour' })).toBe(false)
  })

  it('reads the hours, place and count a line at a time, in a title size that reaches 13 pt for them', () => {
    expect(openingMetaLines('de 17 h 01 à 18 h 57 · Domaine · 22 photos')).toEqual([
      'de 17 h 01 à 18 h 57',
      'Domaine',
      '22 photos',
    ])
    expect(OPENING.meta.floor).toBeGreaterThanOrEqual(13)
  })

  it('never takes more than three lines, whatever the host’s subtitle holds', () => {
    expect(openingMetaLines('a · b · c · d · e')).toEqual(['a', 'b', 'c · d · e'])
  })

  it('keeps the numeral and the frame’s margins on Album noir’s tracing paper only', () => {
    expect(openingLayout(classique).numeral).toBeNull()
    expect(openingLayout(classique).italic).toBe('body')
    const glass = openingLayout(noir)
    expect(glass.italic).toBe('authors')
    for (const box of [glass.numeral!, glass.title, glass.credit]) {
      expect(box.x).toBeGreaterThan((12 / 210) * 100)
      expect(box.y + box.h).toBeLessThan((198 / 210) * 100)
    }
  })

  it('pairs an opening with the whole page it faces, left or right, and only that one', () => {
    // title (1), opening (2, left) faces page 3; then an opening on a right page (5) faces page 4.
    const pages = [
      page('title'),
      page('chapter', 0),
      page('bleedPage', 0),
      page('bleedPage', 1),
      page('chapter', 1),
    ]
    expect([...creditedPairs(pages, classique)]).toEqual([
      [1, 2],
      [4, 3],
    ])
    expect(creditedPairs(pages, magazine).size).toBe(0)
  })

  it('does not take a page of another chapter, or one that is not to the edge', () => {
    const pages = [page('title'), page('chapter', 0), page('bleedPage', 1)]
    expect(creditedPairs(pages, classique).size).toBe(0)
    expect(creditedPairs([page('title'), page('chapter', 0), page('single', 0)], noir).size).toBe(0)
  })

  it('writes the credit in the book’s language, eliding in French', () => {
    expect(openingCredit('fr', 'Hugo', '17 h 04')).toBe('Photo de Hugo, 17 h 04')
    expect(openingCredit('fr', 'Inès', '17 h 04')).toBe('Photo d’Inès, 17 h 04')
    expect(openingCredit('de', 'Inès', '17:04')).toBe('Foto von Inès, 17:04')
  })
})

describe('the French caption of the photograph under a lone message', () => {
  it('elides before a vowel, as the credit does', () => {
    const { messagePhoto } = BOOK_TEXTS.fr
    expect(messagePhoto('Emma', '21:04')).toBe('Une photo d’Emma, 21:04')
    expect(messagePhoto('Élise', '21:04')).toBe('Une photo d’Élise, 21:04')
    expect(messagePhoto('Hugo', '21:04')).toBe('Une photo de Hugo, 21:04')
  })
})

describe('the credit in each language of the book (spec 53, P18)', () => {
  it('names the guest and the time', () => {
    expect(
      (['en', 'de', 'es', 'it', 'nl', 'pt'] as const).map((l) => openingCredit(l, 'Tom', '17:04')),
    ).toEqual([
      'Photo by Tom, 17:04',
      'Foto von Tom, 17:04',
      'Foto de Tom, 17:04',
      'Foto di Tom, 17:04',
      'Foto van Tom, 17:04',
      'Foto de Tom, 17:04',
    ])
  })
})
