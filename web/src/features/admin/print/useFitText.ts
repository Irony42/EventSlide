import { useLayoutEffect, type RefObject } from 'react'

/** Shrink factor per step, and the most steps taken: 0.94^40 is a twelfth of the size. */
const STEP = 0.94
const MAX_STEPS = 40
/** The most a text may spill out of its box, in pixels, whatever its size. */
const MAX_TOLERANCE_PX = 1.5

/**
 * Shrinks every `[data-fit]` text inside each printed card until it fits its box (spec 28).
 *
 * A host's title can be "Camille & Sacha" or seventy characters; the designs give each text a
 * box (`max-block-size`, a width) and this brings the type down until it stays inside, so a long
 * name never pushes the QR off the card. The size found is written in `cqw` of the card, so it
 * follows the card when the preview is resized. It is not the size the paper needs: a browser prints with
 * the sizes found on screen, without fitting again, and the tolerance below is in pixels, so a card fitted
 * smaller than the paper may be cut there. What is printed is therefore a copy laid out at the size of the
 * paper on screen too (`data-print="sheet"`, `PrintSheet.module.css`), and it is that copy this fits.
 *
 * A text written on one line (`white-space: nowrap`) that would fall under `data-fit-min` (in
 * `cqw`) is allowed to wrap instead, and fitted again: a masthead stays one line when it can.
 * Script faces draw past their line box, so an overflow of under 14 % of the size is tolerated, up
 * to a pixel and a half: a card drawn big must not cut a line of its text.
 *
 * **Strict mode** (spec 46, `data-fit-strict`): a branch of the `data-fit-floor` path for the texts of the
 * designs that may never be cut. Same loop, but it measures with no tolerance, and on reaching the
 * floor it neither clamps nor ends with an ellipsis: the text stays whole, and if it still overflows
 * the hook writes `data-clipped="true"` (what the tests read: the design has no room for it). The
 * card's width is its layout width (`offsetWidth`): `getBoundingClientRect` of a card turned by
 * `rotate(90deg)` (the tent, spec 46 §8.1) is its height, and every `cqw` would be about 1.41 off.
 *
 * Measured, so it does nothing where nothing is laid out (jsdom), and runs again:
 *
 * - when `key` changes, and when the sheet is resized;
 * - when texts are added to it or replaced in it. `LocaleOverride` draws nothing until its language's table is here and
 *   then renders by its own state, so on a German card in a French console the texts come after this
 *   ran, with the same key, and in a sheet of fixed size no resize tells of them;
 * - when fonts arrive, each time (`loadingdone`): a fallback face measures differently, and a browser
 *   asks for a face only once a text wears it. `document.fonts.ready` alone is not enough: read
 *   before the texts exist, it is already resolved and says nothing of the faces they will load.
 */
export function useFitText(root: RefObject<HTMLElement | null>, key: string): void {
  useLayoutEffect(() => {
    const element = root.current
    if (element === null) return
    const run = () => fitAll(element)
    run()
    let cancelled = false
    void document.fonts?.ready.then(() => {
      if (!cancelled) run()
    })
    document.fonts?.addEventListener('loadingdone', run)
    // The fit writes styles and data attributes, never nodes or texts: it cannot call itself back.
    const texts = new MutationObserver(run)
    texts.observe(element, { childList: true, characterData: true, subtree: true })
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(run)
    observer?.observe(element)
    return () => {
      cancelled = true
      document.fonts?.removeEventListener('loadingdone', run)
      texts.disconnect()
      observer?.disconnect()
    }
  }, [root, key])
}

const fitAll = (root: HTMLElement): void => {
  for (const card of root.querySelectorAll<HTMLElement>('[data-print-card]')) {
    const width = card.offsetWidth
    if (width === 0) continue
    for (const text of card.querySelectorAll<HTMLElement>('[data-fit]')) fit(text, width)
  }
}

/**
 * A text overflows when its content is taller than its box allows or wider than its box. The box
 * is the `max-block-size` the design gives it: a text of automatic height is as tall as its lines,
 * and comparing it with itself would read the ink of a tall face (Anton, a script) as overflow.
 */
const overflows = (text: HTMLElement, size: number, strict = false): boolean => {
  // Strict texts: the box is the box, to the pixel. The browser rounds both numbers the same way.
  if (strict) return text.scrollHeight > text.clientHeight || text.scrollWidth > text.clientWidth
  const ceiling = parseFloat(getComputedStyle(text).maxHeight)
  const limit = Number.isFinite(ceiling) ? ceiling : text.clientHeight
  // 14 % of the size, but never more than a pixel and a half: on a card drawn big (the invitation's
  // own screen) 14 % is several pixels of a last line cut by the box, which is not ink but text.
  const tolerance = Math.max(1, Math.min(size * 0.14, MAX_TOLERANCE_PX))
  return text.scrollHeight > limit + tolerance || text.scrollWidth > text.clientWidth + 1
}

const shrink = (text: HTMLElement, cardWidth: number, floor: number, strict: boolean): number => {
  let size = parseFloat(getComputedStyle(text).fontSize)
  for (let step = 0; step < MAX_STEPS && overflows(text, size, strict); step++) {
    // A text with a legibility floor never goes under it: what does not fit is clipped below.
    if (floor > 0 && ((size * STEP) / cardWidth) * 100 < floor) {
      // A strict text takes one last step down to the floor itself, so none of its room is wasted.
      if (!strict || (size / cardWidth) * 100 <= floor + 0.001) break
      size = (floor / 100) * cardWidth
      text.style.fontSize = `${floor.toFixed(3)}cqw`
      continue
    }
    size *= STEP
    text.style.fontSize = `${((size / cardWidth) * 100).toFixed(3)}cqw`
  }
  return (size / cardWidth) * 100
}

/**
 * Keeps the first lines that fit the box and ends them with an ellipsis, for a text that is still
 * too long at its legibility floor: the reader sees a shortened text, never a smaller one.
 */
const clamp = (text: HTMLElement): void => {
  // Lines are only counted in a text of its own: a block of several paragraphs is sized, not clamped.
  if (text.children.length > 0) return
  const style = getComputedStyle(text)
  const ceiling = parseFloat(style.maxHeight)
  const lineHeight = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.2
  if (!Number.isFinite(ceiling) || lineHeight <= 0) return
  const lines = Math.max(1, Math.floor(ceiling / lineHeight))
  text.style.display = '-webkit-box'
  text.style.setProperty('-webkit-box-orient', 'vertical')
  text.style.setProperty('-webkit-line-clamp', String(lines))
  text.style.overflow = 'hidden'
  text.dataset['clamped'] = ''
}

const fit = (text: HTMLElement, cardWidth: number): void => {
  text.style.fontSize = ''
  text.style.whiteSpace = ''
  text.style.display = ''
  text.style.overflow = ''
  delete text.dataset['clamped']
  text.style.removeProperty('-webkit-box-orient')
  text.style.removeProperty('-webkit-line-clamp')
  delete text.dataset['clipped']
  const strict = text.dataset['fitStrict'] !== undefined
  const legible = Number(text.dataset['fitFloor'])
  const floorCqw = Number.isFinite(legible) && legible > 0 ? legible : 0
  const found = shrink(text, cardWidth, floorCqw, strict)
  const floor = Number(text.dataset['fitMin'])
  if (Number.isFinite(floor) && floor > 0 && found < floor) {
    text.style.fontSize = ''
    text.style.whiteSpace = 'normal'
    shrink(text, cardWidth, floorCqw, strict)
  }
  if (floorCqw > 0 && overflows(text, parseFloat(getComputedStyle(text).fontSize), strict)) {
    if (strict) text.dataset['clipped'] = 'true'
    else clamp(text)
  }
}
