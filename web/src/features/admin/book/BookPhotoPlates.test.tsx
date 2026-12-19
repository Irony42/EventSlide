import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { aBookPreview, aPreviewPage, aPreviewPhoto } from '../../../testing/renderWithProviders'
import { FramePhoto } from './BookPlanche'
import { ContactSheet } from './BookPlanche'
import { CornerPhoto } from './BookNoir'
import { Completion, Series, StickerPhoto } from './BookCollection'

const SMALL = { x: 10, y: 10, w: 30, h: 30 }
const LARGE = { x: 10, y: 10, w: 80, h: 60 }
// The caption places the server sends (`captionPlace`, in points of the slot): Noir's pen, Planche's line under the chip, the hero sticker's.
const place = (room: number, h: number, credit: 'pen' | 'below' | null) => ({
  room,
  box: { x: 0, y: 0, w: 0, h },
  credit,
})
const SMALL_GEL = { ...SMALL, caption: place(31, 25, 'pen') }
const LARGE_GEL = { ...LARGE, caption: place(43.5, 37.5, 'pen') }
const SMALL_FRAME = { ...SMALL, caption: place(33, 16, 'below') }
const LARGE_FRAME = { ...LARGE, caption: place(47, 26, 'below') }
const LARGE_STICKER = { ...LARGE, caption: place(30, 22, null) }
const style = (el: Element, name: string): number =>
  Number.parseFloat((el as HTMLElement).style.getPropertyValue(name))

describe('a photograph on a Planche-contact page (FramePhoto)', () => {
  it('writes the view number on its chip and the hour then the first name beside it', () => {
    render(
      <FramePhoto
        photo={aPreviewPhoto('a', { selectionNumber: 7, time: '21:47', author: 'Léa' })}
        slot={SMALL_FRAME}
        url="/u"
        enlarged={false}
      />,
    )
    expect(screen.getByText('7')).toBeInTheDocument()
    expect(screen.getByText('21:47 Léa')).toBeInTheDocument()
  })

  it('marks an enlarged view with an A after its number', () => {
    render(
      <FramePhoto
        photo={aPreviewPhoto('a', { selectionNumber: 7 })}
        slot={SMALL_FRAME}
        url="/u"
        enlarged
      />,
    )
    expect(screen.getByText('7A')).toBeInTheDocument()
  })

  it('writes the caption under a photograph that has one, and nothing for one that has none', () => {
    const { rerender } = render(
      <FramePhoto
        photo={aPreviewPhoto('a', { caption: 'Le gâteau' })}
        slot={LARGE_FRAME}
        url="/u"
        enlarged={false}
      />,
    )
    expect(screen.getByText('Le gâteau')).toBeInTheDocument()
    rerender(<FramePhoto photo={aPreviewPhoto('a')} slot={LARGE_FRAME} url="/u" enlarged={false} />)
    expect(screen.queryByText('Le gâteau')).toBeNull()
  })

  it('sets the caption of a large slot bigger than that of a small one', () => {
    const photo = aPreviewPhoto('a', { caption: 'Le gâteau' })
    const { rerender } = render(
      <FramePhoto photo={photo} slot={LARGE_FRAME} url="/u" enlarged={false} />,
    )
    const large = style(screen.getByText('Le gâteau'), '--fs')
    rerender(<FramePhoto photo={photo} slot={SMALL_FRAME} url="/u" enlarged={false} />)
    expect(style(screen.getByText('Le gâteau'), '--fs')).toBeLessThan(large)
  })

  it('leaves the hour alone when the photograph has no author', () => {
    render(
      <FramePhoto
        photo={aPreviewPhoto('a', { author: null, time: '22:05' })}
        slot={SMALL_FRAME}
        url="/u"
        enlarged={false}
      />,
    )
    expect(screen.getByText('22:05')).toBeInTheDocument()
  })
})

describe('the contact sheet page without its heading', () => {
  it('draws the strips and the views but no plate when the page has no sheet', () => {
    const photos = [aPreviewPhoto('p1', { selectionNumber: 1 })]
    const slots = [
      {
        x: 9,
        y: 17,
        w: 12,
        h: 8,
        contain: true,
        hero: false,
        caption: { room: 0, box: null, credit: null },
      },
    ]
    const page = aPreviewPage(
      'contactSheet',
      photos,
      [0, 1, 2, 3].map((i) => ({ x: 9, y: 4 + i, w: 40, h: 3 })),
      slots,
      { sheet: null },
    )
    const { container } = render(
      <ContactSheet preview={aBookPreview()} page={page} quality="display" />,
    )
    expect(container.querySelectorAll('[data-strip]')).toHaveLength(1)
    expect(container.querySelector('img')).toHaveAttribute('src', photos[0]!.displayUrl)
    expect(screen.queryByText('Planche 1')).toBeNull()
  })
})

describe('a photograph on corners (CornerPhoto)', () => {
  it('writes the caption, then the author and the mission as a credit', () => {
    render(
      <CornerPhoto
        photo={aPreviewPhoto('a', {
          caption: 'Les mariés',
          authorLabel: 'Léa',
          missionLabel: 'Danse',
        })}
        slot={LARGE_GEL}
        url="/u"
      />,
    )
    expect(screen.getByText('Les mariés')).toBeInTheDocument()
    expect(screen.getByText(/Léa.+Danse/)).toBeInTheDocument()
  })

  it('writes no credit line for a photograph that has neither author nor mission', () => {
    const { container } = render(
      <CornerPhoto
        photo={aPreviewPhoto('a', { caption: 'Les mariés' })}
        slot={SMALL_GEL}
        url="/u"
      />,
    )
    expect(container.querySelectorAll('p')).toHaveLength(1)
  })

  it('credits the author alone when there is no mission, with no caption line', () => {
    const { container } = render(
      <CornerPhoto photo={aPreviewPhoto('a', { authorLabel: 'Léa' })} slot={SMALL_GEL} url="/u" />,
    )
    expect(screen.getByText('Léa')).toBeInTheDocument()
    expect(container.querySelectorAll('p')).toHaveLength(1)
  })

  it('writes the caption of a large slot bigger than that of a small one', () => {
    const photo = aPreviewPhoto('a', { caption: 'Les mariés' })
    const { rerender } = render(<CornerPhoto photo={photo} slot={LARGE_GEL} url="/u" />)
    const large = style(screen.getByText('Les mariés'), '--fs')
    rerender(<CornerPhoto photo={photo} slot={SMALL_GEL} url="/u" />)
    expect(style(screen.getByText('Les mariés'), '--fs')).toBeLessThan(large)
  })
})

describe('a sticker (StickerPhoto)', () => {
  const stick = (hero: boolean, loved: boolean, caption: string | null) =>
    render(
      <StickerPhoto
        photo={aPreviewPhoto('a', { photoNumber: 12, caption })}
        slot={hero ? LARGE_STICKER : { ...LARGE, caption: { room: 0, box: null, credit: null } }}
        url="/u"
        hero={hero}
        loved={loved}
      />,
    )

  it('edges a loved photograph in silver and leaves the others white', () => {
    expect(stick(false, true, null).container.querySelector('[data-sticker]')?.className).toMatch(
      /silver/,
    )
  })

  it('does not edge a photograph nobody loved in silver', () => {
    expect(
      stick(false, false, null).container.querySelector('[data-sticker]')?.className,
    ).not.toMatch(/silver/)
  })

  it('writes the real number of the photograph on its pastille, over three digits', () => {
    stick(false, false, null)
    expect(screen.getByText('012')).toBeInTheDocument()
  })

  it('writes the caption under the hero sticker only', () => {
    stick(true, false, 'Le grand soir')
    expect(screen.getByText('Le grand soir')).toBeInTheDocument()
  })

  it('does not write the caption under a small sticker', () => {
    stick(false, false, 'Le grand soir')
    expect(screen.queryByText('Le grand soir')).toBeNull()
  })
})

describe('the Collection series opener and tally', () => {
  it('draws nothing for a series the book does not have', () => {
    const { container } = render(
      <Series preview={aBookPreview({ style: 'collection' })} index={99} />,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('counts what is stuck out of the photographs kept when the selection left no holes', () => {
    const { container } = render(
      <Completion preview={aBookPreview({ completion: { kept: 5, total: 9, holes: false } })} />,
    )
    expect(container.querySelector('[data-tally]')).toHaveTextContent('5 / 5')
  })

  it('counts what is stuck out of the whole collection when the selection left holes', () => {
    const { container } = render(
      <Completion preview={aBookPreview({ completion: { kept: 5, total: 9, holes: true } })} />,
    )
    expect(container.querySelector('[data-tally]')).toHaveTextContent('5 / 9')
  })

  it('draws an empty bar, not NaN, for a book with nothing kept', () => {
    const { container } = render(
      <Completion preview={aBookPreview({ completion: { kept: 0, total: 0, holes: false } })} />,
    )
    expect(container.querySelector('[data-tally]')).toHaveTextContent('0 / 0')
    expect(container.innerHTML).not.toContain('NaN')
  })
})
