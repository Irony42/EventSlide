import { describe, expect, it } from 'vitest'
import type { BookPreviewDto, BookPreviewLeadDto } from '../../../lib/api/dto/host'
import { fr } from '../../../lib/i18n/fr'
import { aBookPreview, aPreviewPage, aPreviewPhoto } from '../../../testing/renderWithProviders'
import { textsSummary } from './bookSettingSummaries'

const captioned = aPreviewPhoto('p1', { caption: 'Le bal' })

describe('the folded line of « Textes » (spec 53, P15)', () => {
  it('says there is a dedication once the book has its page', () => {
    expect(textsSummary(fr, aBookPreview({ pages: [] }))).toMatch(/^Pas de dédicace/)
    expect(textsSummary(fr, aBookPreview({ pages: [aPreviewPage('dedication', [])] }))).toMatch(
      /^Une dédicace/,
    )
  })

  it('counts only the chapters that have a text to write', () => {
    const chapter = (title: boolean) =>
      ({ printed: { title, subtitle: false } }) as unknown as BookPreviewDto['chapters'][number]

    expect(textsSummary(fr, aBookPreview({ chapters: [chapter(false)] }))).toContain('0 chapitre')
    expect(textsSummary(fr, aBookPreview({ chapters: [chapter(true), chapter(false)] }))).toContain(
      '1 chapitre',
    )
  })

  it('counts a caption La Gazette’s columns quote, which is not under its photograph (spec 53)', () => {
    const lead = { words: [{ text: 'Le bal', author: null, column: 0, photoId: 'p1' }] }
    const preview = aBookPreview({
      pages: [
        aPreviewPage('chapter', [], [], [], { lead: lead as unknown as BookPreviewLeadDto }),
        aPreviewPage('single', [aPreviewPhoto('p1', { caption: null })]),
      ],
    })

    expect(textsSummary(fr, preview)).toMatch(/ 1 légende$/)
  })

  it('counts a repeated photograph’s caption once', () => {
    const preview = aBookPreview({
      pages: [aPreviewPage('single', [captioned]), aPreviewPage('favourites', [captioned])],
    })

    expect(textsSummary(fr, preview)).toMatch(/ 1 légende$/)
  })
})
