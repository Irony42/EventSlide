import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { BookPreviewDto } from '../../../lib/api/dto'
import { aBookPreview } from '../../../testing/renderWithProviders'
import { ClosingPage, ThankedNames } from './BookEnding'

/** The two last pages of the preview (spec 53, P8): the server lays them out, the browser only places. */

const closing = (over: Partial<NonNullable<BookPreviewDto['closing']>> = {}) => ({
  photo: aBookPreview().cover.photo,
  contain: false,
  focal: null,
  autoFocal: null,
  box: { x: 0, y: 0, w: 100, h: 100 },
  foot: { kind: 'shade' as const, top: 80 },
  rows: [
    {
      text: 'La dernière photo, par Zoé à 1 h 18',
      box: { x: 6, y: 90, w: 58, h: 5 },
      role: 'body' as const,
      size: 12,
      floor: 7,
      align: 'left' as const,
    },
  ],
  ...over,
})

describe('ThankedNames', () => {
  it('prints each line of names as the server set it', () => {
    const preview = aBookPreview({
      thanks: {
        ...aBookPreview().thanks,
        lines: [
          { text: 'Alice, Jean-Baptiste', box: { x: 9, y: 24, w: 82, h: 6 } },
          { text: 'et Zoé', box: { x: 9, y: 30, w: 82, h: 6 } },
        ],
      },
    })

    render(<ThankedNames preview={preview} />)

    expect(screen.getByText('Alice, Jean-Baptiste')).toBeVisible()
    expect(screen.getByText('et Zoé')).toBeVisible()
  })
})

describe('ClosingPage', () => {
  it('shows the photograph, shaded under its line', () => {
    const { container } = render(
      <ClosingPage closing={closing()} quality="display" toned={false} />,
    )

    expect(container.querySelector('img')).toHaveAttribute(
      'src',
      aBookPreview().cover.photo.displayUrl,
    )
    expect(screen.getByText('La dernière photo, par Zoé à 1 h 18')).toBeVisible()
    expect(container.querySelector('i')).not.toBeNull()
  })

  it('aims the crop where the server says', () => {
    const photo = { ...aBookPreview().cover.photo, width: 3000, height: 2000 }
    const { container } = render(
      <ClosingPage
        closing={closing({ photo, focal: { x: 0, y: 0.5 } })}
        quality="display"
        toned={false}
      />,
    )

    expect((container.querySelector('img') as HTMLElement).style.objectPosition).toBe('0% 50%')
  })

  it('aims it on the automatic point when the host gave none', () => {
    const photo = { ...aBookPreview().cover.photo, width: 3000, height: 2000 }
    const { container } = render(
      <ClosingPage
        closing={closing({ photo, autoFocal: { x: 0, y: 0.5 } })}
        quality="display"
        toned={false}
      />,
    )

    expect((container.querySelector('img') as HTMLElement).style.objectPosition).toBe('0% 50%')
  })

  it('shrinks a line of the foot no further than the PDF does, and the names all alike', () => {
    render(<ClosingPage closing={closing()} quality="display" toned={false} />)
    render(
      <ThankedNames
        preview={aBookPreview({
          thanks: {
            ...aBookPreview().thanks,
            lines: [{ text: 'Alice', box: { x: 9, y: 24, w: 82, h: 6 } }],
          },
        })}
      />,
    )

    expect(screen.getByText('La dernière photo, par Zoé à 1 h 18')).toHaveAttribute(
      'data-fit-min',
      '7',
    )
    expect(screen.getByText('Alice')).toHaveAttribute('data-fit-group', 'thanks')
  })

  it('puts no shade where the words are on paper', () => {
    const { container } = render(
      <ClosingPage
        closing={closing({ contain: true, foot: { kind: 'paper', top: 80 } })}
        quality="thumb"
        toned={false}
      />,
    )

    expect(container.querySelector('img')).toHaveAttribute(
      'src',
      aBookPreview().cover.photo.thumbUrl,
    )
    expect(container.querySelector('i')).toBeNull()
  })
})
