import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { BookPreviewDto, BookPreviewFrontCoverDto } from '../../../lib/api/dto'
import { aBookPreview, aPreviewPhoto } from '../../../testing/renderWithProviders'
import { BookPageView } from './BookPageView'

/** Spec 53, P11: the covers the preview draws from the server's geometry. */

const box = (y: number) => ({ x: 10, y, w: 40, h: 10 })

const GAZETTE: NonNullable<BookPreviewDto['gazette']> = {
  name: 'La Soirée',
  issue: 'N° 1',
  edition: 'Édition du 14 juin',
  photos: '42 photos',
  guests: '9 invités',
  editions: null,
  front: 'À la une',
  standfirst: '42 photos',
  inIssue: 'Dans ce numéro',
  letters: 'Courrier des lecteurs',
  lettersCount: '6 mots',
  classifieds: 'Petites annonces',
  ads: ['Annonce un', 'Annonce deux', 'Annonce trois'],
  ours: 'L’ours',
  made: 'Fabrication : EventSlide',
  circulation: 'Diffusion : un exemplaire',
  signoff: 'À la prochaine !',
}

const front = (kind: BookPreviewFrontCoverDto['kind']): BookPreviewFrontCoverDto => ({
  kind,
  photo: kind === 'planche' ? null : box(9),
  title: box(72),
  titleSize: 51,
  titleMin: 14,
  subtitleSize: 16,
  subtitleMin: 9,
  strips: kind === 'planche' ? [box(5), box(28), box(51)] : [],
  frames: kind === 'planche' ? Array.from({ length: 12 }, (_, i) => box(i)) : [],
})

const withCover = (cover: Partial<BookPreviewDto['cover']>): BookPreviewDto =>
  aBookPreview({ cover: { ...aBookPreview().cover, ...cover } })

const draw = (preview: BookPreviewDto, kind: 'cover' | 'back') =>
  render(<BookPageView preview={preview} sheet={{ kind }} quality="display" />)

describe('the front cover of the style (spec 53, P11)', () => {
  it('puts the title and the date in one block, so that a long title pushes the date down', () => {
    draw(withCover({ front: front('classic') }), 'cover')

    expect(screen.getByText('Mariage').parentElement).toContainElement(
      screen.getByText('14 juin 2026'),
    )
  })

  it('shows the photographs of the roll in order, circles the cover’s one and leaves blank film', () => {
    const roll = ['a', 'p1', 'c'].map((id) => aPreviewPhoto(id))
    const { container } = draw(withCover({ front: front('planche'), roll }), 'cover')

    expect([...container.querySelectorAll('img')].map((img) => img.getAttribute('src'))).toEqual(
      roll.map((photo) => photo.displayUrl),
    )
    expect(container.querySelectorAll('[data-ring]')).toHaveLength(1)
    expect(container.querySelectorAll('[data-strip]')).toHaveLength(3)
  })
})

describe('the back cover (spec 53, P11)', () => {
  const layout = { photo: box(18), title: box(44), aside: null }

  it('shows the photograph the server chose', () => {
    const photo = aPreviewPhoto('last')
    const { container } = draw(withCover({ back: { photo, layout } }), 'back')

    expect(container.querySelector('img')).toHaveAttribute('src', photo.displayUrl)
  })

  it('keeps a long title in capitals whole, small enough for three lines, the date after it', () => {
    const title = 'DIE HOCHZEITSFEIER VON MAXIMILIANE UND FRIEDRICH-WILHELM IM SCHLOSSGARTEN 2026'
    draw(
      withCover({
        title,
        back: {
          photo: aPreviewPhoto('last'),
          layout: { ...layout, title: { x: 15, y: 42, w: 70, h: 11.43 } },
        },
      }),
      'back',
    )
    const heading = screen.getByText(title)

    expect(Number(heading.style.getPropertyValue('--fs'))).toBeLessThanOrEqual(19)
    expect(heading.parentElement).toContainElement(screen.getByText('14 juin 2026'))
  })

  it('lists the Gazette contents across the whole of its box, as the PDF does', () => {
    const base = aBookPreview()
    const gazette = aBookPreview({
      style: 'gazette',
      look: { ...base.look, cover: 'masthead' },
      gazette: GAZETTE,
    })
    const { container } = draw(gazette, 'back')

    expect(container.querySelector('ol')!.style.paddingInline).toBe('0px')
  })

  it('shows none when the book has no other photograph', () => {
    const { container } = draw(withCover({ back: null }), 'back')

    expect(container.querySelector('img')).toBeNull()
  })
})
