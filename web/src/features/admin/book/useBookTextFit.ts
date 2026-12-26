import { useLayoutEffect, type RefObject } from 'react'
import { TEXT_FIT_FLOOR_PT, TEXT_FIT_STEP_PT } from './bookPreviewMatch'
import { TRIM_PT } from './bookGeometry'
import styles from './BookPageView.module.css'

/**
 * The preview's answer to a text that does not fit, the PDF's own (`drawText`): it shrinks by half a point until it fits,
 * down to its floor (`data-fit-min`, else 6 pt), and is then shown whole, never cut: a one-line text still too wide there
 * wraps, as pdfkit wraps it. The sizes a page asks for are an
 * estimate (`fitSize`); this measures what the browser really laid out. Every size of a face is written in `--pt`, so
 * scaling that one property on a box shrinks its whole text. Boxes of one `data-fit-group` share the smallest size, as the
 * PDF sets one size for them all. Nothing is measured where nothing is laid out (jsdom).
 */

/** The boxes of a face that hold text. A photograph's credit stacks lines the PDF places one by one: left alone. */
const boxes = (): string =>
  [
    `.${styles['text']}:not(.${styles['credit']}):not(.${styles['bar']})`,
    `.${styles['bar']} > span`,
    `.${styles['polaroidCaption']}`,
    `.${styles['polaroidMission']}`,
    `.${styles['stickerLabel']}`,
    `.${styles['gzBandText']}`,
    `.${styles['gzGrid']} span`,
    `.${styles['gzEar']}`,
  ].join(', ')

/** Glyphs of a tall face reach past their line box by a little: that is ink, not text that does not fit. */
const overflows = (box: HTMLElement, sizePx: number): boolean => {
  const slack = Math.max(1, sizePx * 0.15)
  // A centred (or foot-aligned) flex box spills past its start too, which no scroll size reports: measure from the start.
  const { alignItems, justifyContent } = box.style
  box.style.alignItems = 'flex-start'
  box.style.justifyContent = 'flex-start'
  // Riso's second print stands off the first by design: it is not a text that does not fit.
  const offsets = [...box.querySelectorAll<HTMLElement>(`.${styles['rsSecond']}`)]
  for (const second of offsets) second.style.display = 'none'
  const spills =
    box.scrollHeight > box.clientHeight + slack || box.scrollWidth > box.clientWidth + 1
  for (const second of offsets) second.style.removeProperty('display')
  box.style.alignItems = alignItems
  box.style.justifyContent = justifyContent
  return spills
}

/** The largest size set in the box, in pixels: the one the shrinking counts down from. */
const largestSize = (box: HTMLElement): number =>
  Math.max(
    ...[box, ...box.querySelectorAll<HTMLElement>('*')].map(
      (el) => parseFloat(getComputedStyle(el).fontSize) || 0,
    ),
  )

const scale = (box: HTMLElement, factor: number): void => {
  box.style.setProperty('--pt', `calc(100cqw / ${TRIM_PT.toFixed(2)} * ${factor.toFixed(4)})`)
}

/** Shrinks one box and answers the factor it ended at. */
const fit = (box: HTMLElement, pointPx: number): number => {
  if (!overflows(box, parseFloat(getComputedStyle(box).fontSize))) return 1
  const sizePx = largestSize(box)
  const size = sizePx / pointPx
  const floor = Number(box.dataset['fitMin']) || TEXT_FIT_FLOOR_PT
  let current = size
  let factor = 1
  while (current > floor && overflows(box, sizePx * factor)) {
    current = Math.max(floor, current - TEXT_FIT_STEP_PT)
    factor = current / size
    scale(box, factor)
  }
  return factor
}

/** The inline styles `wrap` may take over. */
const WRAPPED = ['whiteSpace', 'overflowWrap', 'alignItems', 'justifyContent'] as const

/** Past its floor the PDF wraps a line and runs it downwards from its box's top: it never prints over its neighbour. */
const wrap = (box: HTMLElement): void => {
  if (!overflows(box, parseFloat(getComputedStyle(box).fontSize))) return
  box.dataset['fitWrapped'] = JSON.stringify(WRAPPED.map((name) => box.style[name]))
  // Words typed on several lines keep them: only a line set to never break is let go.
  if (getComputedStyle(box).whiteSpace !== 'pre-line') box.style.whiteSpace = 'normal'
  if (!overflows(box, parseFloat(getComputedStyle(box).fontSize))) return
  // A word wider than its box even at the floor is broken, as pdfkit breaks it, never left to run off the page.
  box.style.overflowWrap = 'anywhere'
  if (!overflows(box, parseFloat(getComputedStyle(box).fontSize))) return
  // The top of a column is its justification: there, `align-items` would push its lines to the left edge.
  if (getComputedStyle(box).flexDirection === 'column') box.style.justifyContent = 'flex-start'
  else box.style.alignItems = 'flex-start'
}

/** Gives a box back the inline styles `wrap` took over. */
const unwrap = (box: HTMLElement): void => {
  const kept = box.dataset['fitWrapped']
  if (kept === undefined) return
  const values = JSON.parse(kept) as string[]
  WRAPPED.forEach((name, i) => (box.style[name] = values[i] ?? ''))
  delete box.dataset['fitWrapped']
}

export const fitBookPage = (page: HTMLElement): void => {
  const pointPx = page.clientWidth / TRIM_PT
  if (pointPx === 0) return
  const found = [...page.querySelectorAll<HTMLElement>(boxes())]
  for (const box of found) {
    box.style.removeProperty('--pt')
    unwrap(box)
  }
  const groups = new Map<string, { factor: number; members: HTMLElement[] }>()
  for (const box of found) {
    const factor = fit(box, pointPx)
    const name = box.dataset['fitGroup']
    if (name === undefined) continue
    const group = groups.get(name) ?? { factor: 1, members: [] }
    group.factor = Math.min(group.factor, factor)
    group.members.push(box)
    groups.set(name, group)
  }
  for (const { factor, members } of groups.values())
    if (factor < 1) for (const box of members) scale(box, factor)
  for (const box of found) wrap(box)
}

/** Fits the texts of a page after every render, and again once its faces have arrived. `off` for the miniatures. */
export function useBookTextFit(page: RefObject<HTMLElement | null>, off: boolean): void {
  useLayoutEffect(() => {
    const element = page.current
    if (element === null || off) return undefined
    const run = (): void => fitBookPage(element)
    run()
    let cancelled = false
    void document.fonts?.ready.then(() => {
      if (!cancelled) run()
    })
    document.fonts?.addEventListener?.('loadingdone', run)
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(run)
    observer?.observe(element)
    return () => {
      cancelled = true
      document.fonts?.removeEventListener?.('loadingdone', run)
      observer?.disconnect()
    }
  })
}
