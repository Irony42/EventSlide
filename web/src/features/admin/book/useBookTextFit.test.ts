import { afterEach, describe, expect, it } from 'vitest'
import { fitBookPage } from './useBookTextFit'
import { TRIM_PT } from './bookGeometry'
import styles from './BookPageView.module.css'

/** jsdom lays nothing out: the sizes are stubbed, a box overflowing until `--pt` has shrunk to `fitsAt`. */
const box = (page: HTMLElement, sizePt: number, fitsAt: number): HTMLElement => {
  const el = document.createElement('p')
  el.className = styles['text']!
  el.style.fontSize = `${sizePt}px`
  const factor = (): number => {
    const found = /\* ([\d.]+)\)/.exec(el.style.getPropertyValue('--pt'))
    return found === null ? 1 : Number(found[1])
  }
  Object.defineProperty(el, 'clientHeight', { value: 100 })
  Object.defineProperty(el, 'scrollHeight', {
    configurable: true,
    get: () => (sizePt * factor() <= fitsAt + 1e-3 ? 100 : 200),
  })
  page.append(el)
  return el
}

/** A page one pixel to the point. */
const aPage = (): HTMLElement => {
  const page = document.createElement('div')
  Object.defineProperty(page, 'clientWidth', { value: TRIM_PT })
  document.body.append(page)
  return page
}

const factorOf = (el: HTMLElement): number =>
  Number(/\* ([\d.]+)\)/.exec(el.style.getPropertyValue('--pt'))?.[1] ?? 1)

afterEach(() => {
  document.body.innerHTML = ''
})

describe('fitBookPage (the preview shrinks a text as the PDF does)', () => {
  it('shrinks half a point at a time until the text fits', () => {
    const page = aPage()
    const el = box(page, 20, 17.4)
    fitBookPage(page)
    expect(factorOf(el) * 20).toBeCloseTo(17, 2)
  })

  it('leaves a text that fits as it is', () => {
    const page = aPage()
    const el = box(page, 20, 20)
    fitBookPage(page)
    expect(el.style.getPropertyValue('--pt')).toBe('')
  })

  it('stops at the floor, 6 pt or the box’s own', () => {
    const page = aPage()
    const plain = box(page, 20, 1)
    const titled = box(page, 20, 1)
    titled.dataset['fitMin'] = '14'
    fitBookPage(page)
    expect(factorOf(plain) * 20).toBeCloseTo(6, 2)
    expect(factorOf(titled) * 20).toBeCloseTo(14, 2)
  })

  it('sets the boxes of one group at the smallest of their sizes', () => {
    const page = aPage()
    const long = box(page, 10, 8)
    const short = box(page, 10, 10)
    long.dataset['fitGroup'] = 'grid'
    short.dataset['fitGroup'] = 'grid'
    fitBookPage(page)
    expect(factorOf(short) * 10).toBeCloseTo(8, 2)
  })

  it('measures a centred box from its start, where a spill on both sides shows', () => {
    const page = aPage()
    const el = box(page, 20, 20)
    // A flex box only reports what runs past its end: all of it once its content starts at the top.
    Object.defineProperty(el, 'scrollHeight', {
      get: () => (el.style.alignItems === 'flex-start' && factorOf(el) > 0.8 ? 200 : 100),
    })
    fitBookPage(page)
    expect(factorOf(el)).toBeCloseTo(0.8, 2)
    expect(el.style.alignItems).toBe('')
  })

  it('wraps a line still too wide at its floor, downwards, and starts over on the next fit', () => {
    const page = aPage()
    const el = box(page, 20, 20)
    el.style.whiteSpace = 'nowrap'
    let long = true
    Object.defineProperty(el, 'clientWidth', { value: 100 })
    Object.defineProperty(el, 'scrollWidth', {
      get: () => (long && el.style.whiteSpace !== 'normal' ? 400 : 100),
    })
    fitBookPage(page)
    expect(factorOf(el) * 20).toBeCloseTo(6, 2)
    expect(el.style.whiteSpace).toBe('normal')

    long = false
    fitBookPage(page)
    expect(el.style.whiteSpace).toBe('nowrap')
  })

  it('keeps the lines typed when it lets a text wrap', () => {
    const page = aPage()
    const el = box(page, 20, 1)
    el.style.whiteSpace = 'pre-line'
    fitBookPage(page)
    expect(el.style.whiteSpace).toBe('pre-line')
  })

  it('breaks a word still wider than its box at the floor, as the PDF does', () => {
    const page = aPage()
    const el = box(page, 20, 20)
    Object.defineProperty(el, 'clientWidth', { value: 100 })
    Object.defineProperty(el, 'scrollWidth', {
      get: () => (el.style.overflowWrap === 'anywhere' ? 100 : 400),
    })
    fitBookPage(page)
    expect(el.style.overflowWrap).toBe('anywhere')
  })

  it('starts a wrapped text at the top of a box too low for it', () => {
    const page = aPage()
    const el = box(page, 20, 1)
    fitBookPage(page)
    expect(el.style.alignItems).toBe('flex-start')
  })

  it('keeps a column centred when it wraps it: its lines start at the top, not at the left edge', () => {
    const page = aPage()
    const el = box(page, 20, 1)
    el.style.flexDirection = 'column'
    el.style.alignItems = 'center'
    el.style.justifyContent = 'center'
    fitBookPage(page)
    expect(el.style.alignItems).toBe('center')
    expect(el.style.justifyContent).toBe('flex-start')

    fitBookPage(page)
    expect(el.style.justifyContent).toBe('flex-start')
    expect(el.style.alignItems).toBe('center')
  })

  it('does not count the offset second print of a Riso title as a text too large for its box', () => {
    const page = aPage()
    const el = box(page, 20, 20)
    const second = document.createElement('span')
    second.className = styles['rsSecond']!
    el.append(second)
    Object.defineProperty(el, 'clientWidth', { value: 100 })
    Object.defineProperty(el, 'scrollWidth', {
      get: () => (second.style.display === 'none' ? 100 : 104),
    })
    fitBookPage(page)
    expect(el.style.getPropertyValue('--pt')).toBe('')
    expect(second.style.display).toBe('')
  })
})
