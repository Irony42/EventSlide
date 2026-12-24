import { describe, expect, it } from 'vitest'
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

  it('counts a repeated photograph’s caption once', () => {
    const preview = aBookPreview({
      pages: [aPreviewPage('single', [captioned]), aPreviewPage('favourites', [captioned])],
    })

    expect(textsSummary(fr, preview)).toMatch(/ 1 légende$/)
  })
})
