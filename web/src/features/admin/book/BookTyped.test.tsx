import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { BookPreviewDto } from '../../../lib/api/dto'
import { aBookPreview, aPreviewPage } from '../../../testing/renderWithProviders'
import { BookPageView } from './BookPageView'
import type { Sheet } from './bookSpreads'

/** Spec 49, PR 2: the covers and chapter openers the host chose, drawn in the preview as the PDF draws them. */

const withLook = (look: Partial<BookPreviewDto['look']>, over: Partial<BookPreviewDto> = {}) => {
  const base = aBookPreview()
  return aBookPreview({ look: { ...base.look, ...look }, ...over })
}

const draw = (preview: BookPreviewDto, sheet: Sheet) =>
  render(<BookPageView preview={preview} sheet={sheet} quality="display" />)

const chapterPreview = (opener: BookPreviewDto['look']['chapterOpener']): BookPreviewDto =>
  withLook(
    { chapterOpener: opener },
    {
      chapters: [
        {
          index: 0,
          numeral: 'II',
          hour: '21',
          title: 'Le dîner',
          subtitle: 'de 21 h à 23 h · 40 photos',
          firstPage: 4,
          printed: { title: true, subtitle: true },
          series: 'Série 1',
          stickers: '12 vignettes',
          brief: [],
        },
      ],
      pages: [aPreviewPage('chapter', [], [{ x: 20, y: 34, w: 60, h: 32 }], [], { chapter: 0 })],
    },
  )

const chapterSheet = (preview: BookPreviewDto): Sheet => ({
  kind: 'page',
  page: preview.pages[0]!,
  index: 0,
  half: null,
  number: 4,
})

describe('BookPageView, a cover the host chose', () => {
  it('sets the giant title, the small photograph and the subtitle (typeBig), on any style', () => {
    const preview = withLook({ cover: 'typeBig' })
    const { container } = draw(preview, { kind: 'cover' })

    expect(screen.getByText('Mariage')).toBeVisible()
    expect(screen.getByText('14 juin 2026')).toBeVisible()
    expect(container.querySelector('img')).toHaveAttribute('src', preview.cover.photo.displayUrl)
    expect(container.querySelector('img')?.className).toMatch(/outlined/)
  })

  it('fills in the notebook (cahier): the title, the evening’s words, the year and the date', () => {
    draw(withLook({ cover: 'cahier' }), { kind: 'cover' })

    expect(screen.getByText('Nom')).toBeVisible()
    expect(screen.getByText('Mariage')).toBeVisible()
    expect(screen.getByText('Matière')).toBeVisible()
    expect(screen.getAllByText('Les photos de la soirée')).toHaveLength(2)
    expect(screen.getByText('Année')).toBeVisible()
    expect(screen.getByText('2026')).toBeVisible()
    expect(screen.getByText('14 juin 2026')).toBeVisible()
  })

  it('runs the photograph to the edges (photoFull) on a style that does not do it by default', () => {
    const { container } = draw(withLook({ cover: 'photoFull' }), { kind: 'cover' })

    expect(container.querySelector('img')?.className).toMatch(/bleed/)
  })
})

describe('BookPageView, a cover or an opener of another style, on any style', () => {
  it.each([
    ['roll', /film/],
    ['flatColour', /flatColour/],
  ] as const)('draws the %s cover on a style that does not do it by default', (cover, mark) => {
    const { container } = draw(withLook({ cover }), { kind: 'cover' })

    expect(container.textContent?.toLowerCase()).toContain('mariage')
    expect(container.querySelector('i')?.className).toMatch(mark)
  })

  it.each([
    ['series', 'série 1'],
    ['glassine', 'dîner'],
  ] as const)('draws the %s opener over the chapter’s own title', (opener, words) => {
    const preview = chapterPreview(opener)
    const { container } = draw(preview, chapterSheet(preview))

    expect(container.textContent?.toLowerCase()).toContain(words)
  })
})

describe('BookPageView, a chapter opener the host chose', () => {
  it('prints the hour the chapter starts at, giant, with its suffix (hour)', () => {
    const preview = chapterPreview('hour')
    const { container } = draw(preview, chapterSheet(preview))

    expect(container.textContent).toContain('21\u00a0h')
    expect(screen.getByText('Le dîner')).toBeVisible()
    expect(screen.getByText('de 21 h à 23 h · 40 photos')).toBeVisible()
    expect(screen.queryByText('II')).toBeNull()
  })

  it('puts the number of the chapter in a tab beside its name (tab)', () => {
    const preview = chapterPreview('tab')
    const { container } = draw(preview, chapterSheet(preview))

    expect(screen.getByText('II').className).toMatch(/tab/)
    expect(screen.getByText('Le dîner')).toBeVisible()
    expect(container.textContent).not.toContain('21\u00a0h')
  })

  it('keeps the centred opening over a photograph, whatever the choice', () => {
    const preview = chapterPreview('hour')
    draw(preview, chapterSheet(preview))

    expect(screen.getByText('Le dîner')).toBeVisible()
  })
})
