import type { Page } from '@playwright/test'

/**
 * Waits until the printed cards of a page can be measured: drawn, in their own faces, and fitted again
 * with them.
 *
 * `document.fonts.ready` read once is not that. A card in another language than the reader's is drawn
 * only when that language's table has arrived, and a face is asked for only once a text wears it: read
 * before the card is there, `ready` is already resolved. The measure then met the cards in a stand-in
 * face, wider than the condensed ones, and called every one of them cut (1 to 3 runs in 24 on a loaded machine).
 */
export const cardsSettled = async (page: Page): Promise<void> => {
  await page.locator('[data-print-card]').first().waitFor({ state: 'attached' })
  await page.evaluate(async () => {
    const frame = () => new Promise((done) => requestAnimationFrame(done))
    do {
      // Laying the texts out is what makes the browser ask for their faces.
      document.body.getBoundingClientRect()
      await document.fonts.ready
      // The texts are fitted again when the faces arrive, and an invitation then gives up what has no room.
      await frame()
      await frame()
    } while (document.fonts.status === 'loading')
  })
}
