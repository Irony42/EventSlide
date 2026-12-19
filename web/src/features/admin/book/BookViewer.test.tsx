import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../../lib/i18n/fr'
import { aBookPreview, renderWithProviders } from '../../../testing/renderWithProviders'
import { BookViewer } from './BookViewer'

const plan = aBookPreview()
// The file: the cover, its inside, the plan; the reader adds the back cover and its inside.
const FILE_PAGES = plan.pages.reduce((sum, page) => sum + page.span, 0) + 2

function Harness() {
  const [face, setFace] = useState(0)
  return <BookViewer preview={plan} face={face} onFace={setFace} single strip={false} />
}

describe('BookViewer, one face at a time', () => {
  it('counts the pages of the file the header announces, not the two faces only the reader has', async () => {
    renderWithProviders(<Harness />, { route: '/' })
    expect(screen.getByText(`1 / ${FILE_PAGES}`)).toBeVisible()

    for (let i = 0; i < FILE_PAGES + 1; i += 1) {
      await userEvent.click(screen.getByRole('button', { name: fr.bookPage.next }))
    }
    expect(screen.getByText(`${FILE_PAGES} / ${FILE_PAGES}`)).toBeVisible()
  })
})

describe('BookViewer, swipe on a phone', () => {
  const swipe = (stage: HTMLElement, from: [number, number], to: [number, number]): void => {
    fireEvent.touchStart(stage, { touches: [{ clientX: from[0], clientY: from[1] }] })
    fireEvent.touchEnd(stage, { changedTouches: [{ clientX: to[0], clientY: to[1] }] })
  }
  const stage = (): HTMLElement => screen.getByRole('group', { name: fr.bookPage.previewLabel })

  it('turns to the next page on a swipe to the left and back on a swipe to the right', () => {
    renderWithProviders(<Harness />, { route: '/' })
    swipe(stage(), [300, 200], [120, 210])
    expect(screen.getByText(`2 / ${FILE_PAGES}`)).toBeVisible()
    swipe(stage(), [100, 200], [260, 190])
    expect(screen.getByText(`1 / ${FILE_PAGES}`)).toBeVisible()
  })

  it('leaves a short move and a mostly vertical one alone: that is the page scrolling', () => {
    renderWithProviders(<Harness />, { route: '/' })
    swipe(stage(), [300, 200], [270, 200])
    swipe(stage(), [300, 200], [220, 420])
    expect(screen.getByText(`1 / ${FILE_PAGES}`)).toBeVisible()
  })

  it('does not go before the first page', () => {
    renderWithProviders(<Harness />, { route: '/' })
    swipe(stage(), [100, 200], [300, 200])
    expect(screen.getByText(`1 / ${FILE_PAGES}`)).toBeVisible()
  })
})
