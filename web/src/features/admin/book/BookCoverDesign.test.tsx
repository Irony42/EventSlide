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

describe('each cover in the colours and mounts of its style (spec 53, P11)', () => {
  const base = aBookPreview()

  it.each(['classic', 'noir', 'planche'] as const)(
    'draws the %s front cover with its title and date',
    (kind) => {
      draw(withCover({ front: front(kind) }), 'cover')

      expect(screen.getByText('Mariage')).toBeInTheDocument()
      expect(screen.getByText('14 juin 2026')).toBeInTheDocument()
    },
  )

  it('mounts no photograph on an Album noir cover that has no box for one', () => {
    const { container } = draw(withCover({ front: { ...front('noir'), photo: null } }), 'cover')

    expect(container.querySelector('img')).toBeNull()
  })

  it.each([
    ['cloth', 'none'],
    ['roll', 'none'],
    ['flatColour', 'none'],
    ['plain', 'corners'],
    ['plain', 'polaroid'],
    ['masthead', 'whiteFrame'],
    ['duotone', 'duotone'],
  ] as const)('shows the back photograph on a %s cover mounted as %s', (cover, mount) => {
    const photo = aPreviewPhoto('last')
    const preview = aBookPreview({
      look: { ...base.look, cover, mount },
      gazette: cover === 'masthead' ? GAZETTE : null,
      cover: {
        ...base.cover,
        back: {
          photo,
          layout:
            cover === 'masthead' || cover === 'duotone'
              ? { photo: box(18), title: null, aside: box(60) }
              : { photo: box(18), title: box(44), aside: null },
        },
      },
    })
    const { container } = draw(preview, 'back')

    expect(container.innerHTML).toContain(photo.displayUrl)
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

    // Its own module sets no inner margin: the list's browser default is gone and nothing puts one back.
    expect(container.querySelector('ol')!.style.paddingInline).toBe('')
  })

  it('shows none when the book has no other photograph', () => {
    const { container } = draw(withCover({ back: null }), 'back')

    expect(container.querySelector('img')).toBeNull()
  })
})

describe('the covers crop on the points the PDF uses (spec 53, P2 and P11)', () => {
  const base = aBookPreview()
  const TOP = { x: 0.5, y: 0 }
  const tall = (id: string) => aPreviewPhoto(id, { width: 1000, height: 4000 })
  const positions = (container: HTMLElement) =>
    [...container.querySelectorAll('img')].map((img) => img.style.objectPosition)

  it.each(['classic', 'noir'] as const)('aims the %s front cover photograph', (kind) => {
    const cover = { front: front(kind), photo: tall('c1'), autoFocal: TOP }

    expect(positions(draw(withCover(cover), 'cover').container)).toEqual(['50% 0%'])
  })

  it('aims each photograph of the roll, the host’s point before the automatic one', () => {
    const roll = [
      { ...tall('a'), autoFocal: TOP },
      { ...tall('b'), autoFocal: TOP, focal: { x: 0.5, y: 1 } },
      tall('c'),
    ]
    const { container } = draw(withCover({ front: front('planche'), roll }), 'cover')

    expect(positions(container)).toEqual(['50% 0%', '50% 100%', ''])
  })

  it.each([
    ['plain', 'none'],
    ['plain', 'corners'],
    ['duotone', 'duotone'],
  ] as const)('aims the back photograph of a %s cover mounted as %s', (cover, mount) => {
    const preview = aBookPreview({
      look: { ...base.look, cover, mount },
      cover: {
        ...base.cover,
        back: {
          photo: { ...tall('last'), autoFocal: TOP },
          layout: { photo: box(18), title: null, aside: null },
        },
      },
    })

    expect(positions(draw(preview, 'back').container)).toContain('50% 0%')
  })
})
