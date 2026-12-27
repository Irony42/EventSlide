import { describe, expect, it } from 'vitest'
import { emptyEdits, type BookEdits } from './bookDraft'
import {
  chapterSubtitleWith,
  chapterTitleWith,
  dedicationOf,
  effectiveCoverTexts,
  focalOf,
  hostTextsOf,
  printedChapterTextsOf,
  textPageOf,
} from './bookHostTexts'
import { chapterSubtitleText, chapterTitleText } from './bookChapters'

const edits = (over: Partial<BookEdits>): BookEdits => ({ ...emptyEdits(), ...over })
const chapter = {
  index: 1,
  title: { weekday: null, moment: 'evening', continued: false } as never,
  startMs: Date.UTC(2026, 5, 14, 17, 0),
  endMs: Date.UTC(2026, 5, 14, 19, 0),
  photoCount: 12,
}

describe('what the host wrote, as the renderer reads it', () => {
  it('is empty for an untouched draft', () => {
    expect(hostTextsOf(emptyEdits())).toEqual({
      back: null,
      thanksTitle: null,
      endNote: null,
      dedication: null,
      textPages: {},
      chapters: {},
      focal: {},
    })
  })

  it('draws the host words like a guest’s: emoji and glyphs the font lacks are left out', () => {
    const host = hostTextsOf(
      edits({
        texts: { back: 'Merci 🎉 à tous', endNote: '🎉', thanksTitle: 'Bravo' },
        dedication: { text: 'Pour vous ❤️', signature: 'Léa 🙂' },
        textPages: [{ id: 'p4', chapter: null, title: 'Le 🎂', text: 'Brunch 🥐' }],
        focal: { a: { x: 0.2, y: 0.4 } },
      }),
    )
    expect(host.back).toBe('Merci à tous')
    expect(host.endNote).toBeNull()
    expect(host.thanksTitle).toBe('Bravo')
    expect(host.dedication).toEqual({ text: 'Pour vous', signature: 'Léa' })
    expect(host.textPages['p4']).toEqual({ title: 'Le', text: 'Brunch' })
    expect(host.focal).toEqual({ a: { x: 0.2, y: 0.4 } })
  })

  it('cuts nothing it is allowed to keep, and keeps only the chapter fields that say something', () => {
    const host = hostTextsOf(
      edits({
        chapters: {
          0: { title: 'Avant', subtitle: '🎉' },
          1: { subtitle: 'Les rires' },
          2: { title: '🎉' },
        },
      }),
    )
    expect(host.chapters).toEqual({ 0: { title: 'Avant' }, 1: { subtitle: 'Les rires' } })
  })

  it('prints the host’s title and subtitle over the options’, and the options’ when there is none', () => {
    const options = { title: 'Mariage', subtitle: '' }
    expect(effectiveCoverTexts(options, emptyEdits())).toEqual({ title: 'Mariage', subtitle: '' })
    expect(
      effectiveCoverTexts(options, edits({ texts: { title: 'Nos noces', subtitle: 'Juin' } })),
    ).toEqual({ title: 'Nos noces', subtitle: 'Juin' })
  })

  it('names a chapter and its subtitle the way the host did, else the automatic way', () => {
    const host = hostTextsOf(edits({ chapters: { 1: { title: 'Le bal' } } }))
    expect(chapterTitleWith(chapter, 'fr', host)).toBe('Le bal')
    expect(chapterTitleWith(chapter, 'fr', undefined)).toBe(chapterTitleText(chapter.title, 'fr'))
    expect(chapterSubtitleWith(chapter, 'Europe/Paris', 'fr', host)).toBe(
      chapterSubtitleText(chapter, 'Europe/Paris', 'fr'),
    )
    const both = hostTextsOf(edits({ chapters: { 1: { subtitle: 'Les rires' } } }))
    expect(chapterSubtitleWith(chapter, 'Europe/Paris', 'fr', both)).toBe('Les rires')
  })

  it('finds a focal point, or none', () => {
    const host = hostTextsOf(edits({ focal: { a: { x: 0.1, y: 0.9 } } }))
    expect(focalOf(host, 'a' as never)).toEqual({ x: 0.1, y: 0.9 })
    expect(focalOf(host, 'b' as never)).toBeNull()
    expect(focalOf(undefined, 'a' as never)).toBeNull()
  })

  it('gives the words of a dedication page and of a page of text, and only to their own pages', () => {
    const host = hostTextsOf(
      edits({
        dedication: { text: 'Pour vous', signature: 'Léa' },
        textPages: [{ id: 'p4', chapter: null, title: 'T', text: 'Texte' }],
      }),
    )
    expect(dedicationOf({ template: 'dedication' }, host)).toEqual({
      text: 'Pour vous',
      signature: 'Léa',
    })
    expect(dedicationOf({ template: 'dedication' }, undefined)).toBeNull()
    expect(dedicationOf({ template: 'blank' }, host)).toBeNull()
    expect(textPageOf({ template: 'textPage', id: 'p4' }, host)).toEqual({
      title: 'T',
      text: 'Texte',
    })
    expect(textPageOf({ template: 'textPage', id: 'p9' }, host)).toBeNull()
    expect(textPageOf({ template: 'textPage' }, host)).toBeNull()
    expect(textPageOf({ template: 'single', id: 'p4' }, host)).toBeNull()
  })
})

describe('the line breaks of the host’s words', () => {
  const typed = 'Chers amis,\n\nMerci pour tout.\nLou & Sam'
  const host = hostTextsOf(
    edits({
      texts: { back: typed, endNote: typed, thanksTitle: typed, title: typed },
      dedication: { text: typed, signature: 'Lou\nSam' },
      textPages: [{ id: 'p4', chapter: null, title: 'Menu\ndu soir', text: typed }],
      chapters: { 0: { title: 'Le\ncocktail', subtitle: 'au\njardin' } },
    }),
  )

  it('are kept in the dedication, the added pages and the closing words', () => {
    expect(host.dedication!.text).toBe(typed)
    expect(host.textPages['p4']!.text).toBe(typed)
    expect(host.endNote).toBe(typed)
  })

  it('are folded into one line everywhere else', () => {
    const one = 'Chers amis, Merci pour tout. Lou & Sam'
    expect(host.back).toBe(one)
    expect(host.thanksTitle).toBe(one)
    expect(host.dedication!.signature).toBe('Lou Sam')
    expect(host.textPages['p4']!.title).toBe('Menu du soir')
    expect(host.chapters[0]).toEqual({ title: 'Le cocktail', subtitle: 'au jardin' })
  })
})

describe('the chapter texts a book prints', () => {
  const chapters = [{ index: 0 }, { index: 1 }] as never
  const printed = (pages: readonly object[], cover = 'photo') =>
    printedChapterTextsOf({ chapters, pages: pages as never }, { cover: cover as never })
  const none = { title: false, subtitle: false }
  const both = { title: true, subtitle: true }
  const titleOnly = { title: true, subtitle: false }

  it('are none for a chapter nothing opens, lists or heads', () => {
    expect(printed([{ template: 'single', chapter: 0 }])).toEqual([none, none])
  })

  it('are both for the chapter with an opening page or a double page over its photograph', () => {
    expect(printed([{ template: 'chapter', chapter: 1 }])).toEqual([none, both])
    expect(printed([{ template: 'wide', chapter: 0 }])).toEqual([both, none])
    // A page that names no chapter is drawn as the first one's.
    expect(printed([{ template: 'wide' }])).toEqual([both, none])
  })

  it('are the title alone on the contents page and on a contact sheet', () => {
    expect(printed([{ template: 'contents' }])).toEqual([titleOnly, titleOnly])
    expect(printed([{ template: 'contactSheet', chapter: 1 }])).toEqual([none, titleOnly])
  })

  it('are both on La Gazette’s front page, which lists every chapter', () => {
    expect(printed([], 'masthead')).toEqual([both, both])
  })
})
