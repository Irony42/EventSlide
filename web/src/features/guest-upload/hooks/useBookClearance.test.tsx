import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { useRef } from 'react'
import { restClearance, useBookClearance } from './useBookClearance'
import PAGE_CSS from '../GuestUploadPage.module.css?raw'

/**
 * Where the guestbook card rests against the pinned upload pane, with the page at its top.
 *
 * jsdom has no layout, so the lines the rule compares are set by hand: the numbers are the ones
 * measured on the upload page at 390x844 (Billet doux, 12/12), where the pane's top edge ran through
 * the card's heading. The real answer, in a real browser, is the guest's phone itself.
 */

/** 390x844: the pane is 274px tall and rests 8px above the bottom edge, so its top is at 562. */
const PHONE = { headTop: 493, headBottom: 587, cardBottom: 756, paneTop: 562, reach: 24 }

describe('restClearance', () => {
  it('moves a card whose heading the pane cuts until the heading starts under the pane', () => {
    expect(restClearance(PHONE)).toBe(69)
  })

  it('leaves a heading that clears the pane and its fade where it is', () => {
    expect(restClearance({ ...PHONE, paneTop: 611 })).toBe(0)
  })

  it('moves a heading that clears the pane but not the fade it casts upward', () => {
    expect(restClearance({ ...PHONE, paneTop: 610 })).toBe(117)
  })

  it('leaves a heading that already starts under the pane where it is', () => {
    expect(restClearance({ ...PHONE, paneTop: 493 })).toBe(0)
  })

  it('leaves a card the pane does not reach at all where it is', () => {
    expect(restClearance({ ...PHONE, cardBottom: 562, headBottom: 540, reach: 40 })).toBe(0)
  })
})

/** The observers the hook created, so a test can say "the pane, or the page, changed size". */
const observers: FakeResizeObserver[] = []

class FakeResizeObserver {
  readonly disconnect = vi.fn()
  readonly observe = vi.fn()
  readonly unobserve = vi.fn()
  constructor(private readonly callback: () => void) {
    observers.push(this)
  }
  fire(): void {
    if (this.observe.mock.calls.length > 0) this.callback()
  }
}

const geometry = {
  headTop: 0,
  headBottom: 0,
  wordsBottom: 0,
  cardBottom: 0,
  cardTop: 0,
  paneHeight: 0,
}

const scrollTo = (y: number): void => {
  Object.defineProperty(window, 'scrollY', { configurable: true, value: y })
}

const setViewport = (width: number, height: number): void => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width })
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: height })
}

/** How far the hook has moved the card: the slot's top margin, as the page's stylesheet applies it. */
const moved = (): number => Number.parseFloat(screen.getByTestId('slot').style.marginTop) || 0

function Page({ pinned = true, shown = true }: { pinned?: boolean; shown?: boolean }) {
  const slot = useRef<HTMLDivElement | null>(null)
  const pane = useRef<HTMLDivElement | null>(null)
  const clearance = useBookClearance(slot, pane, pinned, shown)
  return (
    <div>
      {shown ? (
        <div ref={slot} data-testid="slot" style={{ marginTop: `${clearance}px` }}>
          <div data-testid="head">
            <h2>Livre d’or</h2>
            <p data-testid="eyebrow">Livre d’or</p>
            <p data-testid="words">Un petit mot pour Soirée billetdoux ?</p>
          </div>
          <textarea data-testid="note" aria-label="Un petit mot" />
        </div>
      ) : null}
      <div ref={pane} data-testid="pane" />
    </div>
  )
}

const changed = (): void => {
  act(() => {
    for (const observer of observers) observer.fire()
  })
}

describe('useBookClearance', () => {
  beforeEach(() => {
    observers.length = 0
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      const shift = this.dataset['testid'] === 'pane' ? 0 : moved()
      if (this.dataset['testid'] === 'pane') return { height: geometry.paneHeight } as DOMRect
      if (this.dataset['testid'] === 'words')
        return {
          top: geometry.wordsBottom - 68 + shift,
          bottom: geometry.wordsBottom + shift,
        } as DOMRect
      if (this.dataset['testid'] === 'eyebrow')
        return { top: geometry.headTop + shift, bottom: geometry.headTop + 18 + shift } as DOMRect
      if (this.dataset['testid'] === 'head')
        return { top: geometry.headTop + shift, bottom: geometry.headBottom + shift } as DOMRect
      return { top: geometry.cardTop + shift, bottom: geometry.cardBottom + shift } as DOMRect
    })
    // jsdom resolves neither the sticky inset nor the scroll margin: the values the stylesheet sets.
    const real = window.getComputedStyle.bind(window)
    vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => {
      const style = real(element)
      const testid = (element as HTMLElement).dataset['testid']
      return {
        marginTop: style.marginTop,
        bottom: testid === 'pane' ? '8px' : 'auto',
        scrollMarginBottom: testid === 'slot' ? '24px' : '0px',
      } as CSSStyleDeclaration
    })
    setViewport(390, 844)
    scrollTo(0)
    Object.assign(geometry, {
      cardTop: 468,
      headTop: 493,
      headBottom: 604,
      wordsBottom: 587,
      cardBottom: 756,
    })
    geometry.paneHeight = 274
  })

  afterEach(() => {
    scrollTo(0)
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('moves the card down when the pane at rest would cut through its heading', () => {
    render(<Page />)

    expect(moved()).toBe(69)
  })

  it('holds the same place when it measures again with the card already moved', () => {
    render(<Page />)

    changed()
    changed()

    expect(moved()).toBe(69)
  })

  it('reads the heading by its words: the ornament under them may pass into the fade', () => {
    // 587 + 24 clears a pane at 611 though the ornament ends at 604: a screen 893 high.
    setViewport(390, 893)

    render(<Page />)

    expect(moved()).toBe(0)
  })

  it('leaves the card where it is on a screen tall enough for its heading', () => {
    setViewport(430, 932)

    render(<Page />)

    expect(moved()).toBe(0)
  })

  it('leaves the card where it is on a screen short enough that it starts under the pane', () => {
    setViewport(375, 667)

    render(<Page />)

    expect(moved()).toBe(0)
  })

  it('follows the pane as it folds into one bar, and the card back', () => {
    render(<Page />)

    geometry.paneHeight = 60
    changed()
    expect(moved()).toBe(0)

    geometry.paneHeight = 274
    changed()
    expect(moved()).toBe(69)
  })

  it('does not move the card when only the height of the screen changes', () => {
    // A keyboard opening under the guestbook's own field.
    render(<Page />)

    setViewport(390, 500)
    act(() => {
      window.dispatchEvent(new Event('resize'))
    })
    changed()

    expect(moved()).toBe(69)
  })

  it('does not move the card while the guest is down the page, and settles it back at the top', () => {
    render(<Page />)
    expect(moved()).toBe(69)

    // Scrolled down, the pane folds and the page above grows: the card stays under the guest's eyes.
    scrollTo(300)
    geometry.paneHeight = 60
    changed()
    setViewport(430, 932)
    act(() => {
      window.dispatchEvent(new Event('resize'))
    })
    expect(moved()).toBe(69)

    // Back at the top: the change seen meanwhile is applied.
    scrollTo(0)
    act(() => {
      window.dispatchEvent(new Event('scroll'))
    })
    expect(moved()).toBe(0)
  })

  it('does not move the card while the guest is writing in it, and settles it once they leave the field', () => {
    vi.useFakeTimers()
    try {
      render(<Page />)
      expect(moved()).toBe(69)
      const note = screen.getByTestId('note')
      act(() => {
        note.focus()
      })

      geometry.paneHeight = 60
      changed()
      expect(moved()).toBe(69)

      act(() => {
        note.blur()
        vi.runAllTimers()
      })
      expect(moved()).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('leaves the card in place while the pane is in the flow rather than pinned', () => {
    render(<Page pinned={false} />)

    expect(moved()).toBe(0)
  })

  it('names in the stylesheet the reach it reads and the margin it moves the card by', () => {
    const slot = /\.bookSlot \{([^}]*)\}/.exec(PAGE_CSS)?.[1] ?? ''
    expect(slot).toMatch(/margin-block-start:\s*var\(--book-clearance, 0\);/)
    expect(slot).toMatch(/scroll-margin-block-end:\s*var\(--space-5\);/)
  })
})
