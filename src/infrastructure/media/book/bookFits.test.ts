import { describe, expect, it } from 'vitest'
import { measureBookFits } from '../../../application/usecases/book/bookFits'
import type { PhotoId } from '../../../domain/shared/ids'
import type { BookStyle } from '../../../domain/book/bookOptionsV2'
import { BOOK_EDIT_LIMITS } from '../../../domain/book/bookDraft'
import { BOOK_STYLE_DEFS } from '../../../domain/book/bookStyles'
import { proofBook } from '../../../domain/book/bookProof'
import { draftCase } from '../../../domain/book/testing/draftFixtures'
import { createPdfkitTextMeasurer } from './bookTextMeasurer'

const STYLES = Object.keys(BOOK_STYLE_DEFS) as BookStyle[]
const measurer = createPdfkitTextMeasurer()

describe('the fits of a draft, measured with pdfkit in the 8 styles (spec 47, 4.8)', () => {
  it.each(STYLES)('%s: usual texts fit, a text far over its limit does not', (style) => {
    const { draft } = draftCase(3, style)
    const usual = {
      ...draft,
      edits: {
        ...draft.edits,
        texts: { title: 'Mariage de Léa et Tom', subtitle: '14 juin 2026', thanksTitle: 'Merci à tous', endNote: 'À bientôt.' },
        chapters: { 0: { title: 'Le cocktail', subtitle: 'Vers 18 h' } },
      },
    }
    const ok = measureBookFits(usual, new Map(), measurer)
    expect(Object.values(ok.texts)).not.toContain('overflow')
    expect(Object.keys(ok.texts).length).toBeGreaterThanOrEqual(3)
    const huge = 'Un mot très long qui n’en finit pas, '.repeat(400)
    const over = measureBookFits(
      { ...draft, edits: { ...draft.edits, texts: { title: huge, thanksTitle: huge, endNote: huge } } },
      new Map(),
      measurer,
    )
    expect(over.texts).toEqual({
      ...(style === 'riso' ? {} : { title: 'overflow' }),
      thanksTitle: 'overflow',
      endNote: 'overflow',
    })
  })

  it('a title at its 80 characters still fits every cover (the limit is held by the boxes)', () => {
    const title = 'Anniversaire de Marie-Charlotte et Jean-Baptiste, '.slice(0, BOOK_EDIT_LIMITS.title)
    for (const style of STYLES) {
      const { draft } = draftCase(3, style)
      const fits = measureBookFits({ ...draft, edits: { ...draft.edits, texts: { title } } }, new Map(), measurer)
      expect(fits.texts['title'], style).not.toBe('overflow')
    }
  })

  it('reaches the proof: a caption of 140 characters on a thin place is flagged, a short one is not', () => {
    const { draft, facts } = draftCase(3, 'classique')
    const multi = draft.plan.pages.find((p) => p.template === 'grid4')
    const id = (multi ?? draft.plan.pages.find((p) => p.slots.length > 1)!).slots[0]!.photoId
    const long = 'Une légende vraiment très longue qui ne tient pas dans une barre de quinze points. '.repeat(12)
    const withCaption = { ...facts, photos: new Map(facts.photos).set(id, { ...facts.photos.get(id)!, hasCaption: true }) }
    const flagged = proofBook(draft, withCaption, measureBookFits(draft, new Map<PhotoId, string>([[id, long]]), measurer))
    const fine = proofBook(draft, withCaption, measureBookFits(draft, new Map<PhotoId, string>([[id, 'Joli']]), measurer))
    expect(flagged.check.map((c) => c.kind)).toContain('captionTooLong')
    expect(fine.check.map((c) => c.kind)).not.toContain('captionTooLong')
  })

  it('measures a whole book of captions well under the 500 ms of the preview', () => {
    const { draft, facts } = draftCase(7, 'classique', { selection: { kind: 'best', target: 200 } })
    const captions = new Map([...facts.photos.keys()].map((id, i) => [id, `Légende numéro ${i} ${'très '.repeat(i % 9)}longue`] as const))
    const started = performance.now()
    measureBookFits(draft, captions, createPdfkitTextMeasurer())
    expect(performance.now() - started).toBeLessThan(500)
  })
})
