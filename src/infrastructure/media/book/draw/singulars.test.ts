import { describe, expect, it } from 'vitest'
import { BOOK_STYLES } from '../../../../domain/book/bookOptionsV2'
import { album, drawAll, makeMessage, renderInputOf } from '../testing/renderFixtures'

/** One photograph, one photographer, one heart, one message: nothing the book prints is a plural. */
describe.each(BOOK_STYLES)('%s: a count of one', { timeout: 60_000 }, (style) => {
  it('is written in the singular on the figures, thanks and letters pages', async () => {
    const input = await renderInputOf({
      photos: album(1, () => 1),
      messages: [makeMessage({ n: 1, length: 100 })],
      options: { style, includeGuestbook: true },
      captions: () => null,
      author: 'Jo',
    })
    const counts = { ...input.plan.counts, photos: 1, photographers: 1, hearts: 1, messages: 1 }
    const pages = await drawAll({ ...input, plan: { ...input.plan, counts } })
    const drawn = pages
      .flatMap((page) => page.trace.map((trace) => trace.text.toLowerCase()))
      .join('\n')
    // Where the style has a figures page, its labels are there in the singular.
    if (pages.some((page) => page.name.endsWith(':stats'))) expect(drawn).toContain('photo partagée')
    expect(drawn).not.toMatch(
      /photos partagées|\bphotographes|cœurs envoyés|\bmots dans le livre|\b1 photos\b/,
    )
  })
})
