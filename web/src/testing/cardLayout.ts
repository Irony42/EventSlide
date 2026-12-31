import { act } from '@testing-library/react'
import { vi } from 'vitest'

/**
 * The layout of a printed card, which jsdom does not make: every card is 400 px wide, and a text overflows
 * its box when `cut` says so. The fonts are a browser's: there, but told of a moment later.
 *
 * The getters go with `vi.restoreAllMocks()`; the function it returns takes the fonts away.
 */
export const layOutCards = (cut: (text: string, card: HTMLElement) => boolean): (() => void) => {
  Object.defineProperty(document, 'fonts', {
    configurable: true,
    value: Object.assign(new EventTarget(), { ready: Promise.resolve() }),
  })
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(400)
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(100)
  vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(function (this: Element) {
    const card = this.closest<HTMLElement>('[data-print-card]')
    return card !== null && cut(this.textContent ?? '', card) ? 200 : 100
  })
  return () => {
    Reflect.deleteProperty(document, 'fonts')
  }
}

/**
 * Waits until the cards drawn by the last render have been measured (`useDegradedInvitation`): two frames,
 * then the faces. Nothing on the page tells a card that kept everything from one not measured yet, so a test
 * that goes on from "nothing was given up" waits here first; `flushPromises` runs no frame.
 *
 * Call it once the render is done: frames run in the order they were asked for, so these two end after the
 * hook's, however slow the machine.
 */
export const cardsMeasured = (): Promise<void> =>
  act(async () => {
    await new Promise<void>((done) => {
      requestAnimationFrame(() => requestAnimationFrame(() => done()))
    })
    await document.fonts.ready
  })
