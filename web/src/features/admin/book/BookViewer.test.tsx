import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { screen } from '@testing-library/react'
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
