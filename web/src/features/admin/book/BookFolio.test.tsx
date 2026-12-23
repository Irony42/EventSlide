import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { BookPreviewFolioDto } from '../../../lib/api/dto/host'
import { aBookPreview, aPreviewPage, aPreviewPhoto } from '../../../testing/renderWithProviders'
import { Folio } from './BookFolio'
import { BookPageView } from './BookPageView'
import { sheetsOf } from './bookSpreads'

const folio: BookPreviewFolioDto = {
  number: '19',
  title: 'Vin d’honneur',
  side: 'right',
  box: { x: 29, y: 92, w: 62, h: 3 },
  size: 12,
  minSize: 9,
  gap: 1.6,
  numberColor: '#a62f78',
  titleColor: '#2b2622',
}

describe('the foot of a page in the preview', () => {
  it('writes the number and the name of the part, placed as the server says', () => {
    const { container } = render(<Folio folio={folio} />)
    expect(screen.getByText('19')).toBeVisible()
    expect(screen.getByText('Vin d’honneur')).toBeVisible()
    const line = container.querySelector('[data-folio]') as HTMLElement
    expect(line.dataset['folio']).toBe('right')
    expect(line.style.getPropertyValue('--x')).toBe('29')
    expect(line.style.getPropertyValue('--y')).toBe('92')
  })

  it('is drawn on the face the server numbered', () => {
    const preview = aBookPreview({
      pages: [
        aPreviewPage(
          'single',
          [aPreviewPhoto('p1')],
          [],
          [
            {
              x: 7,
              y: 7,
              w: 86,
              h: 70,
              contain: false,
              hero: true,
              caption: { room: 0, box: { x: 0, y: 0, w: 0, h: 0 }, credit: null },
            },
          ],
          { folio },
        ),
      ],
    })
    const sheet = sheetsOf(preview).find((each) => each.kind === 'page')!
    render(<BookPageView preview={preview} sheet={sheet} quality="display" />)
    expect(screen.getByText('19')).toBeVisible()
  })

  it('writes the number alone on a page that belongs to no part', () => {
    const { container } = render(<Folio folio={{ ...folio, title: null }} />)
    expect(container.textContent).toBe('19')
  })
})
