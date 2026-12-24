import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { BookPreviewDto, BookPreviewPageDto } from '../../../lib/api/dto'
import { HeroPage } from './BookHero'
import { LAYOUT_SLOTS, layoutShown, layoutsFor } from './bookEditorModel'

const preview = { look: { minBodySize: 8 } } as unknown as BookPreviewDto
const box = { x: 0, y: 0, w: 100, h: 100 }
const pageOf = (contain: boolean): BookPreviewPageDto =>
  ({
    template: 'bleedSpread',
    span: 2,
    slots: [{ ...box, focal: null, fit: 'cover' }],
    photos: [
      {
        id: 'a',
        width: 4000,
        height: 3000,
        thumbUrl: '/t',
        displayUrl: '/d',
        caption: 'La première danse',
        author: 'Zoë',
      },
    ],
    hero: { contain, caption: box, author: box },
  }) as unknown as BookPreviewPageDto

describe('a whole page in the preview (spec 53, P12)', () => {
  it('lays the words on a photograph that fills, over a shade, and shows the right half', () => {
    const { container } = render(
      <HeroPage preview={preview} page={pageOf(false)} half="right" quality="display" />,
    )
    expect(container.querySelector('i')).not.toBeNull()
    expect(container.querySelector('p')?.className).toContain('onPhoto')
    expect(container.firstElementChild?.className).toContain('right')
    expect(container.textContent).toBe('La première danseZoë')
  })

  it('sets them on the paper, with no shade, for a photograph shown whole', () => {
    const { container } = render(
      <HeroPage preview={preview} page={pageOf(true)} half="left" quality="thumb" />,
    )
    expect(container.querySelector('i')).toBeNull()
    expect(container.querySelector('p')?.className).not.toContain('onPhoto')
    // The first name takes the accent there, as in the PDF.
    expect(container.querySelectorAll('p')[1]?.className).toMatch(/_author_/)
    expect(container.querySelector('img')?.getAttribute('src')).toBe('/t')
  })
})

describe('a caption’s punctuation on a whole page (spec 53, P18)', () => {
  it('stays on the line of its word', () => {
    const page = pageOf(false)
    const { container } = render(
      <HeroPage
        preview={preview}
        page={{ ...page, photos: [{ ...page.photos[0]!, caption: 'Vive les mariés !' }] }}
        half="right"
        quality="display"
      />,
    )
    expect(container.querySelector('p')?.textContent).toBe(
      `Vive les mariés${String.fromCharCode(0xa0)}!`,
    )
  })
})

describe('the layouts the editor offers for a lone photograph (spec 53, P12)', () => {
  it('offers the whole page in the styles that have it, and never a second double page', () => {
    expect(layoutsFor(1, '', true)).toEqual(['bleedPage', 'single'])
    expect(layoutsFor(1, '', false)).not.toContain('bleedPage')
    expect(layoutsFor(1, '', true)).not.toContain('bleedSpread')
    expect(LAYOUT_SLOTS['bleedPage']).toHaveLength(1)
    expect(layoutShown('full', true)).toBe('single')
  })
})
