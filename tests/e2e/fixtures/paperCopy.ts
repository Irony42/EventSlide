import { cardsSettled } from './cardsSettled'
import type { Page } from '@playwright/test'

/** One copy of a printed sheet, as the browser lays it out: pixels, and each fitted text's size. */
export interface FittedCopy {
  /** The layout width of its first card, and of its sheet; 0 when the copy is not in the page. */
  readonly card: number
  readonly sheet: number
  /** The width the sheet has around it. */
  readonly room: number
  /** The font size of every fitted text, in pixels, card after card. */
  readonly sizes: readonly number[]
}

/**
 * Reads the copy the paper takes, or the preview the host sees, of a page that prints cards, once the
 * cards are settled (`cardsSettled`) and the fitting has left every size alone for a few frames.
 */
export const fittedCopy = async (page: Page, copy: 'paper' | 'preview'): Promise<FittedCopy> => {
  await cardsSettled(page)
  return page.evaluate(async (name) => {
    const read = () => {
      const sheet = [...document.querySelectorAll<HTMLElement>('[data-format]')].find(
        (each) => (each.closest('[data-print="sheet"]') !== null) === (name === 'paper'),
      )
      return {
        card: sheet?.querySelector<HTMLElement>('[data-print-card]')?.offsetWidth ?? 0,
        sheet: sheet?.offsetWidth ?? 0,
        room: sheet?.parentElement?.clientWidth ?? 0,
        sizes: Array.from(sheet?.querySelectorAll('[data-print-card] [data-fit]') ?? [], (text) =>
          Number(parseFloat(getComputedStyle(text).fontSize).toFixed(2)),
        ),
      }
    }
    const frames = () =>
      new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
    let last = ''
    for (let same = 0, tries = 0; same < 3 && tries < 100; tries += 1) {
      await document.fonts.ready
      await frames()
      const now = JSON.stringify(read())
      same = now === last ? same + 1 : 0
      last = now
    }
    return read()
  }, copy)
}
