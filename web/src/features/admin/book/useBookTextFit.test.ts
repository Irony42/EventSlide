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
})
