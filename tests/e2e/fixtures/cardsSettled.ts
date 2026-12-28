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
      // The texts are fitted again when the faces arrive.
      await frame()
      await frame()
    } while (document.fonts.status === 'loading')
  })
}

/** How many frames in a row the cards must stay the same: the fit and each block given up take one or two. */
const STILL_FRAMES = 10

/**
 * Waits until the printed cards have stopped changing: settled (`cardsSettled`), then the same markup, sizes and flags
 * for {@link STILL_FRAMES} frames in a row. The fit writes its sizes and flags in the markup, and what a card gives up
 * for want of room leaves it, so the markup says when both are over. Counted in frames, never in milliseconds: a slow
 * machine draws them later and is waited for, a fast one is not made to wait.
 */
export const cardsStill = async (page: Page): Promise<void> => {
  await cardsSettled(page)
  const still = await page.evaluate(async (wanted) => {
    const read = () =>
      Array.from(document.querySelectorAll('[data-print-card]'), (card) => card.outerHTML).join()
    let last = read()
    for (let same = 0, frames = 0; frames < 600; frames += 1) {
      await new Promise((done) => requestAnimationFrame(done))
      const now = read()
      same = now === last ? same + 1 : 0
      last = now
      if (same >= wanted) return true
    }
    return false
  }, STILL_FRAMES)
  if (!still) throw new Error('the printed cards never stopped changing')
}
