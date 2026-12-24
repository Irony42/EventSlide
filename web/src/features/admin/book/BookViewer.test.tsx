import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../../lib/i18n/fr'
import { aBookPreview, renderWithProviders } from '../../../testing/renderWithProviders'
import { BookViewer } from './BookViewer'

const plan = aBookPreview()
// The pages of the book itself: the title page is 1; the covers and their insides carry no number.
const PAGES = plan.pages.reduce((sum, page) => sum + page.span, 0)

function Harness({ start = 0 }: { readonly start?: number }) {
  const [face, setFace] = useState(start)
  return <BookViewer preview={plan} face={face} onFace={setFace} single strip={false} />
}

describe('BookViewer, one face at a time', () => {
  it('has one numbering: the page numbers of the book, and no count on the covers', async () => {
    renderWithProviders(<Harness />, { route: '/' })
    const position = (): HTMLElement => screen.getByRole('status')
    // The cover and its inside are not pages: no « 2 / 18 » next to a label that says something else.
    expect(position().textContent).not.toMatch(/\d+ \/ \d+/)
    const next = screen.getByRole('button', { name: fr.bookPage.next })
    await userEvent.click(next)
    expect(position().textContent).not.toMatch(/\d+ \/ \d+/)
    await userEvent.click(next)
    expect(position()).toHaveTextContent(fr.bookPage.pageNumber(1))
    expect(position()).toHaveTextContent(`1 / ${PAGES}`)

    for (let i = 0; i < PAGES - 1; i += 1) await userEvent.click(next)
    expect(position()).toHaveTextContent(`${PAGES} / ${PAGES}`)
    await userEvent.click(next)
    await userEvent.click(next)
    expect(position()).toHaveTextContent(fr.bookPage.backCover)
    expect(position().textContent).not.toMatch(/\d+ \/ \d+/)
  })
})

describe('BookViewer, swipe on a phone', () => {
  const swipe = (stage: HTMLElement, from: [number, number], to: [number, number]): void => {
    fireEvent.touchStart(stage, { touches: [{ clientX: from[0], clientY: from[1] }] })
    fireEvent.touchEnd(stage, { changedTouches: [{ clientX: to[0], clientY: to[1] }] })
  }
  const stage = (): HTMLElement => screen.getByRole('group', { name: fr.bookPage.previewLabel })

  it('turns to the next page on a swipe to the left and back on a swipe to the right', () => {
    renderWithProviders(<Harness start={2} />, { route: '/' })
    swipe(stage(), [300, 200], [120, 210])
    expect(screen.getByText(`2 / ${PAGES}`)).toBeVisible()
    swipe(stage(), [100, 200], [260, 190])
    expect(screen.getByText(`1 / ${PAGES}`)).toBeVisible()
  })

  it('leaves a short move and a mostly vertical one alone: that is the page scrolling', () => {
    renderWithProviders(<Harness start={2} />, { route: '/' })
    swipe(stage(), [300, 200], [270, 200])
    swipe(stage(), [300, 200], [220, 420])
    expect(screen.getByText(`1 / ${PAGES}`)).toBeVisible()
  })

  it('does not go before the first page', () => {
    renderWithProviders(<Harness />, { route: '/' })
    swipe(stage(), [100, 200], [300, 200])
    expect(screen.getByText(fr.bookPage.cover)).toBeVisible()
  })
})

describe('BookViewer, the back cover', () => {
  it('says it is in the print-shop version only, on the face that shows it and nowhere else', () => {
    const last = 999
    const { rerender } = renderWithProviders(
      <BookViewer preview={plan} face={0} onFace={() => {}} strip={false} />,
    )
    expect(screen.queryByText(fr.bookPage.backCoverPrintOnly)).toBeNull()

    rerender(<BookViewer preview={plan} face={last} onFace={() => {}} strip={false} />)
    const note = screen.getByText(fr.bookPage.backCoverPrintOnly)
    expect(note).toBeVisible()
    // Outside the open book: the note hides nothing of the page.
    const book = screen.getByRole('group', { name: fr.bookPage.previewLabel })
    expect(book.contains(note)).toBe(false)
  })
})

describe('BookViewer, the strip of miniatures', () => {
  it('slides only itself to the open spread: the page stays where the host is reading', async () => {
    const scrolled: Element[] = []
    const intoView: Element[] = []
    const set = (name: string, seen: Element[]): void => {
      Object.defineProperty(Element.prototype, name, {
        configurable: true,
        value(this: Element) {
          seen.push(this)
        },
      })
    }
    set('scrollTo', scrolled)
    set('scrollIntoView', intoView)
    try {
      renderWithProviders(<BookViewer preview={plan} face={0} onFace={() => {}} strip />)
      expect(scrolled.at(-1)).toContainElement(screen.getByRole('button', { current: true }))
      expect(intoView).toEqual([])
    } finally {
      Reflect.deleteProperty(Element.prototype, 'scrollTo')
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
    }
  })
})
