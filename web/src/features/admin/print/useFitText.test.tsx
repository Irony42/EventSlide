import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { useRef, useState } from 'react'
import { useFitText } from './useFitText'

/**
 * jsdom lays nothing out, so the boxes are stated: a card 200 px wide, a text whose content is as
 * tall as its font size times its line count, inside a ceiling of 60 px.
 */
function Card({
  text,
  min,
  floor,
  strict = false,
}: {
  readonly text: string
  readonly min?: string
  readonly floor?: string
  readonly strict?: boolean
}) {
  const root = useRef<HTMLDivElement>(null)
  useFitText(root, text)
  return (
    <div ref={root}>
      <article data-print-card="essentiel">
        <h2
          data-fit
          {...(min === undefined ? {} : { 'data-fit-min': min })}
          {...(floor === undefined ? {} : { 'data-fit-floor': floor })}
          {...(strict ? { 'data-fit-strict': '' } : {})}
        >
          {text}
        </h2>
      </article>
    </div>
  )
}

/**
 * `transformedWidth` is what `getBoundingClientRect` would answer for a card turned by 90 degrees: its
 * height. The hook must not read it: `offsetWidth` is the card's layout width, the one a `cqw` is.
 */
const laidOut = (
  lines: (size: number, wrapped: boolean) => number,
  width = 200,
  transformedWidth = width,
) => {
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(width)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    width: transformedWidth,
  } as DOMRect)
  vi.spyOn(window, 'getComputedStyle').mockImplementation(
    (element: Element) =>
      ({
        fontSize: (element as HTMLElement).style.fontSize === '' ? '40px' : sizeOf(element),
        maxHeight: '60px',
      }) as CSSStyleDeclaration,
  )
  const sizeOf = (element: Element) =>
    `${(parseFloat((element as HTMLElement).style.fontSize) / 100) * width}px`
  const size = (element: HTMLElement) =>
    element.style.fontSize === '' ? 40 : (parseFloat(element.style.fontSize) / 100) * width
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    return size(this) * lines(size(this), this.style.whiteSpace === 'normal')
  })
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(60)
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(100)
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(200)
}

afterEach(() => {
  vi.restoreAllMocks()
  Reflect.deleteProperty(document, 'fonts')
})

/** jsdom has no `document.fonts`: this one says when a face has arrived, as a browser does. */
const fakeFonts = () => {
  const fonts = Object.assign(new EventTarget(), { ready: Promise.resolve() })
  Object.defineProperty(document, 'fonts', { configurable: true, value: fonts })
  return { arrive: () => fonts.dispatchEvent(new Event('loadingdone')) }
}

/**
 * A card whose title comes, or is replaced, by a state below the hook, as under `LocaleOverride`: the
 * hook's owner does not render again, and its key does not change.
 */
function LateTitle({ before }: { readonly before: string | null }) {
  const [text, setText] = useState(before)
  return (
    <>
      {text === null ? null : <h2 data-fit>{text}</h2>}
      <button onClick={() => setText('Anniversaire surprise des quarante ans')}>arrive</button>
    </>
  )
}

function LateCard({ before }: { readonly before: string | null }) {
  const root = useRef<HTMLDivElement>(null)
  useFitText(root, 'same key')
  return (
    <div ref={root}>
      <article data-print-card="essentiel">
        <LateTitle before={before} />
      </article>
    </div>
  )
}

describe('useFitText', () => {
  it('shrinks a text until it fits its box, and writes the size in cqw of the card', () => {
    laidOut(() => 3)
    const { container } = render(<Card text="Anniversaire surprise des quarante ans" />)
    const title = container.querySelector('h2') as HTMLElement

    const size = (parseFloat(title.style.fontSize) / 100) * 200
    expect(title.style.fontSize).toMatch(/cqw$/)
    expect(size * 3).toBeLessThanOrEqual(60 + 1.5)
    expect(size).toBeGreaterThan(17)
  })

  it('tolerates no more than a pixel and a half of overflow, even where 14 % of the size is more', () => {
    // 64 px of text in a 60 px box at 40 px: 14 % would let 5.6 px of the last line be cut.
    laidOut(() => 1.6)
    const { container } = render(<Card text="Une carte dessinée en grand" />)

    expect((container.querySelector('h2') as HTMLElement).style.fontSize).toMatch(/cqw$/)
  })

  it('leaves a text that fits alone', () => {
    laidOut(() => 1)
    const { container } = render(<Card text="Camille & Sacha" />)
    expect((container.querySelector('h2') as HTMLElement).style.fontSize).toBe('')
  })

  it('lets a one-line text wrap rather than fall under its floor, then fits it again', () => {
    // On one line it needs to be tiny; wrapped, two lines of 28 px fit the 60 px ceiling.
    laidOut((_size, wrapped) => (wrapped ? 2 : 8))
    const { container } = render(<Card text="Les quarante ans de Léa" min="9" />)
    const title = container.querySelector('h2') as HTMLElement

    expect(title.style.whiteSpace).toBe('normal')
    expect(parseFloat(title.style.fontSize)).toBeGreaterThanOrEqual(9)
  })

  it('does nothing where nothing is laid out', () => {
    laidOut(() => 3, 0)
    const measured = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get')
    const { container } = render(<Card text="Anniversaire surprise des quarante ans" />)
    expect((container.querySelector('h2') as HTMLElement).style.fontSize).toBe('')
    expect(measured).not.toHaveBeenCalled()
  })

  it('never shrinks a text under its legibility floor: it keeps the first lines and ends them with an ellipsis', () => {
    // Even at the floor the text is 12 lines tall: it cannot fit the 60 px ceiling.
    laidOut(() => 12)
    const { container } = render(<Card text="Un mot beaucoup trop long pour la carte" floor="9" />)
    const title = container.querySelector('h2') as HTMLElement

    expect(parseFloat(title.style.fontSize)).toBeGreaterThanOrEqual(9)
    expect(title.style.display).toBe('-webkit-box')
    expect(title.style.getPropertyValue('-webkit-line-clamp')).toBe('2')
    expect(title.style.overflow).toBe('hidden')
    expect(title.dataset['clamped']).toBeDefined()
  })

  it('shrinks a text with a floor as usual while it stays above it, and clips nothing', () => {
    laidOut(() => 3)
    const { container } = render(<Card text="Un mot un peu long" floor="2" />)
    const title = container.querySelector('h2') as HTMLElement

    expect(parseFloat(title.style.fontSize)).toBeGreaterThanOrEqual(2)
    expect(title.style.display).toBe('')
    expect(title.dataset['clamped']).toBeUndefined()
  })

  it('takes the clip off again when the text changes and fits', () => {
    laidOut(() => 12)
    const { container, rerender } = render(<Card text="Un mot beaucoup trop long" floor="9" />)
    const title = container.querySelector('h2') as HTMLElement
    expect(title.dataset['clamped']).toBeDefined()

    vi.restoreAllMocks()
    laidOut(() => 1)
    rerender(<Card text="Court" floor="9" />)

    expect(title.style.display).toBe('')
    expect(title.dataset['clamped']).toBeUndefined()
  })

  describe('strict mode (spec 46)', () => {
    it('stops at the floor and keeps the text whole: no clamp, no ellipsis, data-clipped instead', () => {
      laidOut(() => 12)
      const { container } = render(
        <Card text="Un mot beaucoup trop long pour la carte" floor="9" strict />,
      )
      const title = container.querySelector('h2') as HTMLElement

      expect(parseFloat(title.style.fontSize)).toBeCloseTo(9, 2)
      expect(title.style.display).toBe('')
      expect(title.style.overflow).toBe('')
      expect(title.style.getPropertyValue('-webkit-line-clamp')).toBe('')
      expect(title.dataset['clamped']).toBeUndefined()
      expect(title.dataset['clipped']).toBe('true')
    })

    it('raises no signal for a text that fits, however far it was shrunk', () => {
      laidOut(() => 3)
      const { container } = render(<Card text="Anniversaire surprise" floor="2" strict />)
      const title = container.querySelector('h2') as HTMLElement

      expect(title.style.fontSize).toMatch(/cqw$/)
      expect(title.dataset['clipped']).toBeUndefined()
    })

    it('has no tolerance: a pixel of overflow shrinks a strict text that a normal one lets be', () => {
      // 61 px of text in a 60 px box at 40 px: inside the normal 1.5 px, outside the strict none.
      laidOut(() => 1.525)
      const normal = render(<Card text="Normal" floor="2" />)
      expect((normal.container.querySelector('h2') as HTMLElement).style.fontSize).toBe('')
      normal.unmount()

      const strict = render(<Card text="Strict" floor="2" strict />)
      expect((strict.container.querySelector('h2') as HTMLElement).style.fontSize).toMatch(/cqw$/)
    })

    it('without a floor there is nothing to stop at and nothing to report', () => {
      laidOut(() => 12)
      const { container } = render(<Card text="Sans plancher" strict />)
      const title = container.querySelector('h2') as HTMLElement

      expect(parseFloat(title.style.fontSize)).toBeLessThan(9)
      expect(title.dataset['clipped']).toBeUndefined()
    })

    it('takes the signal off again when the text changes and fits', () => {
      laidOut(() => 12)
      const { container, rerender } = render(<Card text="Trop long" floor="9" strict />)
      const title = container.querySelector('h2') as HTMLElement
      expect(title.dataset['clipped']).toBe('true')

      vi.restoreAllMocks()
      laidOut(() => 1)
      rerender(<Card text="Court" floor="9" strict />)

      expect(title.dataset['clipped']).toBeUndefined()
    })
  })

  it('measures the card by its layout width, which a rotation does not change', () => {
    // A card turned by 90 degrees: its box says 283, its layout is 200. The size is in cqw of 200.
    laidOut(() => 3, 200, 283)
    const { container } = render(
      <Card text="Une carte tournée sur son chevalet" floor="2" strict />,
    )
    const title = container.querySelector('h2') as HTMLElement

    const written = parseFloat(title.style.fontSize)
    // 3 lines must fit 60 px: at most 20 px = 10 cqw of 200 px (7.07 cqw if 283 were the width).
    expect(written * 2 * 3).toBeLessThanOrEqual(60 + 1)
    expect(written).toBeGreaterThan(8)
  })

  it('fits the texts that arrive after it ran: a print language whose table was still on its way', async () => {
    laidOut(() => 3)
    const { container } = render(<LateCard before={null} />)

    fireEvent.click(screen.getByText('arrive'))
    // The observer answers in a microtask, before the browser paints.
    await act(async () => {})

    expect((container.querySelector('h2') as HTMLElement).style.fontSize).toMatch(/cqw$/)
  })

  it('fits a text replaced in place: a card shown in French until its own language could be read', async () => {
    laidOut(() => 1)
    const { container } = render(<LateCard before="Trinken" />)
    expect((container.querySelector('h2') as HTMLElement).style.fontSize).toBe('')

    vi.restoreAllMocks()
    laidOut(() => 3)
    fireEvent.click(screen.getByText('arrive'))
    await act(async () => {})

    expect((container.querySelector('h2') as HTMLElement).style.fontSize).toMatch(/cqw$/)
  })

  it.each([
    ['a web font', (fonts: ReturnType<typeof fakeFonts>) => fonts.arrive()],
    ['a text', (_: unknown, title: HTMLElement) => title.append(' !')],
  ] as const)(
    'measures the card once when %s arrives, however many titles were typed before',
    async (_what, arrive) => {
      const fonts = fakeFonts()
      laidOut(() => 1)
      const { container, rerender } = render(<Card text="L" />)
      for (const text of ['Lé', 'Léa']) rerender(<Card text={text} />)
      await act(async () => {})
      const measured = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get')
      measured.mockClear()

      arrive(fonts, container.querySelector('h2') as HTMLElement)
      await act(async () => {})

      expect(measured).toHaveBeenCalledTimes(1)
    },
  )

  it('measures again when a web font arrives after the first measure, made with a fallback face', async () => {
    const fonts = fakeFonts()
    // The fallback face is wide: three lines. The real one fits on one.
    laidOut(() => 3)
    const { container } = render(<Card text="Treuekarte" />)
    const title = container.querySelector('h2') as HTMLElement
    await act(async () => {})
    expect(title.style.fontSize).toMatch(/cqw$/)

    vi.restoreAllMocks()
    laidOut(() => 1)
    fonts.arrive()

    expect(title.style.fontSize).toBe('')
  })
})
