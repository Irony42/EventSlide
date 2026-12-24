import { describe, expect, it } from 'vitest'
import type { PhotoId } from '../../../domain/shared/ids'
import type { BookDraft } from '../../../domain/book/bookDraft'
import { captionLayout } from '../../../domain/book/bookCaptionLayout'
import { proofBook } from '../../../domain/book/bookProof'
import { findCase } from '../../../domain/book/testing/draftFixtures'
import type { BookTextMeasurer, TextMeasureRequest } from '../../ports/bookTextMeasurer'
import { measureBookFits } from './bookFits'

/** Says `overflow` for a text of more than 20 characters, and records what it was asked. */
const recording = (): { measurer: BookTextMeasurer; asked: TextMeasureRequest[] } => {
  const asked: TextMeasureRequest[] = []
  return {
    asked,
    measurer: {
      bodyWidth: () => 0,
      authorAdvances: () => [],
      measure(request) {
        asked.push(request)
        const long = request.text.length > 20
        return {
          fit: long ? 'overflow' : request.text.length > 10 ? 'smaller' : 'ok',
          size: request.size,
          height: 0,
          lineHeight: 0,
        }
      },
    },
  }
}

const { draft, facts } = findCase((c) => c.draft.plan.chapters.length >= 2, 'classique')
const placed = draft.plan.pages.find((p) => p.template === 'single' && p.chapter === undefined)!
const photoId = placed.slots[0]!.photoId
const edited = (over: Partial<BookDraft['edits']>): BookDraft => ({
  ...draft,
  edits: { ...draft.edits, ...over },
})

describe('the fits of a draft (spec 47, 4.8)', () => {
  it('hands a Riso doubled title to the measurer as one: its own big and small sizes, and none for another style', () => {
    const riso = findCase((c) => c.draft.plan.chapters.length >= 1, 'riso').draft
    const { measurer, asked } = recording()
    measureBookFits(
      {
        ...riso,
        edits: { ...riso.edits, texts: { title: 'Mariage' }, chapters: { 0: { title: 'Le bal' } } },
      },
      new Map(),
      measurer,
    )
    expect(asked.map((r) => r.doubled)).toEqual([
      { big: 52, small: 28 },
      { big: 56, small: 38 },
    ])
    const plain = recording()
    measureBookFits(edited({ texts: { title: 'Mariage' } }), new Map(), plain.measurer)
    expect(plain.asked[0]!.doubled).toBeUndefined()
  })

  it('measures the host texts he wrote, in the box of his style, and nothing else', () => {
    const { measurer, asked } = recording()
    const fits = measureBookFits(
      edited({
        texts: { title: 'Mariage', endNote: 'x'.repeat(30) },
        chapters: { 1: { title: 'Un chapitre' } },
      }),
      new Map(),
      measurer,
    )
    expect(fits.texts).toEqual({ title: 'ok', endNote: 'overflow', 'chapter:1:title': 'smaller' })
    expect(asked.map((r) => r.style)).toEqual(['classique', 'classique', 'classique'])
    expect(asked[0]).toMatchObject({ role: 'title', size: 51, floor: 14, text: 'Mariage' })
  })

  it('measures the back, the dedication, its signature and the page of text and its title in their own boxes', () => {
    const { measurer, asked } = recording()
    const fits = measureBookFits(
      edited({
        texts: { back: 'x'.repeat(100) },
        dedication: { text: 'y'.repeat(100), signature: 'Léa' },
        textPages: [{ id: 'p9', chapter: null, title: 'Titre', text: 'z'.repeat(5) }],
      }),
      new Map(),
      measurer,
    )
    expect(fits.texts).toEqual({
      back: 'overflow',
      dedication: 'overflow',
      dedicationSignature: 'ok',
      'textPage:p9': 'ok',
      'textPageTitle:p9': 'ok',
    })
    expect(asked.map((r) => r.text)).toEqual([
      'x'.repeat(100),
      'y'.repeat(100),
      'Léa',
      'zzzzz',
      'Titre',
    ])
    expect(asked[2]).toMatchObject({ role: 'authors', size: 11 })
    expect(asked[4]).toMatchObject({ role: 'title', size: 22, floor: 14 })
  })

  it('leaves out a signature and a title that are empty', () => {
    const { measurer } = recording()
    const fits = measureBookFits(
      edited({
        dedication: { text: 'y', signature: '' },
        textPages: [{ id: 'p9', chapter: null, title: '', text: 'z' }],
      }),
      new Map(),
      measurer,
    )
    expect(Object.keys(fits.texts).sort()).toEqual(['dedication', 'textPage:p9'])
  })

  it('leaves a text with no box of its own out, which the proof reads as fitting', () => {
    const { measurer, asked } = recording()
    const planche = findCase((c) => c.draft.plan.chapters.length >= 2, 'planche').draft
    const fits = measureBookFits(
      { ...planche, edits: { ...planche.edits, chapters: { 1: { subtitle: 'x'.repeat(30) } } } },
      new Map(),
      measurer,
    )
    expect(fits.texts).toEqual({})
    expect(asked).toEqual([])
  })

  it('measures a text in capitals when its style prints it so, and passes the kicker flag on', () => {
    const { measurer, asked } = recording()
    measureBookFits(
      {
        ...edited({ texts: { title: 'abc', subtitle: 'def' } }),
        options: { ...draft.options, style: 'collection' },
      },
      new Map(),
      measurer,
    )
    expect(asked[0]!.text).toBe('ABC')
    expect(asked[1]!.text).toBe('def')
    const second = recording()
    measureBookFits(
      {
        ...edited({ texts: { subtitle: 'def' } }),
        options: { ...draft.options, style: 'magazine' },
      },
      new Map(),
      second.measurer,
    )
    expect(second.asked[0]).toMatchObject({ kicker: true })
  })

  it('measures the caption of a placed photograph in the room the layout leaves it', () => {
    const { measurer, asked } = recording()
    const fits = measureBookFits(
      draft,
      new Map<PhotoId, string>([[photoId, 'y'.repeat(30)]]),
      measurer,
    )
    expect(fits.captions[photoId]).toBe('overflow')
    expect(asked).toHaveLength(1)
    expect(asked[0]).toMatchObject({ role: 'body', size: 11, floor: 7 })
  })

  it("measures the host's own caption instead of the guest's, and a hidden one not at all", () => {
    const own = measureBookFits(
      edited({ captions: { [photoId]: { mode: 'own', text: 'court' } } }),
      new Map([[photoId, 'y'.repeat(30)]]),
      recording().measurer,
    )
    expect(own.captions[photoId]).toBe('ok')
    const { measurer, asked } = recording()
    const hidden = measureBookFits(
      edited({ captions: { [photoId]: { mode: 'hidden' } } }),
      new Map([[photoId, 'y'.repeat(30)]]),
      measurer,
    )
    expect(hidden.captions).toEqual({})
    expect(asked).toEqual([])
  })

  it('skips a photograph with no caption, an empty one, and the pages that have no box for one', () => {
    expect(measureBookFits(draft, new Map([[photoId, '']]), recording().measurer).captions).toEqual(
      {},
    )
    const sheet = findCase(
      (c) => c.draft.plan.pages.some((p) => p.template === 'contactSheet'),
      'planche',
    )
    const normal = new Set(
      sheet.draft.plan.pages
        .filter((p) => p.template !== 'contactSheet' && p.template !== 'favourites')
        .flatMap((p) => p.slots.map((s) => s.photoId)),
    )
    const everyone = new Map([...sheet.facts.photos.keys()].map((id) => [id, 'a caption'] as const))
    const { measurer, asked } = recording()
    const fits = measureBookFits(sheet.draft, everyone, measurer)
    expect(Object.keys(fits.captions).every((id) => normal.has(id as PhotoId))).toBe(true)
    expect(asked.length).toBeGreaterThan(0)
    expect(asked.length).toBe(Object.keys(fits.captions).length)
  })

  it('leaves out a photograph whose place has no room for a caption', () => {
    const gazette = findCase((c) => c.draft.plan.pages.some((p) => p.slots.length > 2), 'gazette')
    const everyone = new Map(
      [...gazette.facts.photos.keys()].map((id) => [id, 'a caption'] as const),
    )
    const { measurer, asked } = recording()
    const fits = measureBookFits(gazette.draft, everyone, measurer)
    const boxed = gazette.draft.plan.pages
      .filter((p) => p.template !== 'contactSheet' && p.template !== 'favourites')
      .flatMap((p) => p.slots.map((_, i) => captionLayout('gazette', p.template, i, true).caption))
    expect(boxed.some((box) => box === null)).toBe(true)
    expect(asked).toHaveLength(boxed.filter((box) => box !== null).length)
    expect(Object.keys(fits.captions)).toHaveLength(asked.length)
  })

  it('feeds the proof: a title too long for its box blocks, a caption too long is a yellow point', () => {
    const long = edited({
      texts: { title: 'x'.repeat(30) },
      captions: {},
    })
    const fits = measureBookFits(long, new Map([[photoId, 'z'.repeat(30)]]), recording().measurer)
    const captioned = {
      ...facts,
      photos: new Map(facts.photos).set(photoId, {
        ...facts.photos.get(photoId)!,
        hasCaption: true,
      }),
    }
    const proof = proofBook(long, captioned, fits)
    expect(proof.block.map((b) => b.kind)).toContain('textOverflow')
    expect(proof.check.map((c) => c.kind)).toContain('captionTooLong')
  })
})

describe('measureBookFits, the cover and the opener the host chose (spec 49, PR 2)', () => {
  it('measures the title in the box of the chosen cover and a chapter in the box of the chosen opener', () => {
    const { measurer, asked } = recording()
    const chosen: BookDraft = {
      ...draft,
      options: { ...draft.options, cover: 'typeBig', opener: 'tab' },
      edits: {
        ...draft.edits,
        texts: { title: 'Notre soirée' },
        chapters: { 0: { title: 'Le dîner' } },
      },
    }
    measureBookFits(chosen, new Map(), measurer)

    expect(asked.find((r) => r.text === 'Notre soirée')!.size).toBe(110)
    expect(asked.find((r) => r.text === 'Le dîner')!.width).toBeCloseTo(160 * (72 / 25.4))
    asked.length = 0
    measureBookFits({ ...chosen, options: draft.options }, new Map(), measurer)
    expect(asked.find((r) => r.text === 'Notre soirée')!.size).toBe(51)
  })
})
