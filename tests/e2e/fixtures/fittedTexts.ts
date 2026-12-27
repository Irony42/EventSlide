import { cardsSettled } from './cardsSettled'
import type { Page } from '@playwright/test'

/**
 * What the fitting left on the printed cards of a page: each fitted text's size, in cqw of its card,
 * and whether it was found to have no room. Read once it has stopped changing.
 */
export const fittedTexts = async (page: Page): Promise<readonly string[]> => {
  await cardsSettled(page)
  let last = ''
  let read: readonly string[] = []
  for (let same = 0, tries = 0; same < 3 && tries < 40; tries += 1) {
    await page.evaluate(
      () =>
        new Promise((done) =>
          setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(done)), 150),
        ),
    )
    read = await page.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLElement>('[data-print-card] [data-fit]'), (text) => {
        const width = text.closest<HTMLElement>('[data-print-card]')?.offsetWidth ?? 0
        if (width === 0) return 'hidden'
        const size = (parseFloat(getComputedStyle(text).fontSize) / width) * 100
        return `${size.toFixed(1)}${text.dataset['clipped'] === 'true' ? ' clipped' : ''}`
      }),
    )
    const now = read.join()
    same = now === last ? same + 1 : 0
    last = now
  }
  return read
}
