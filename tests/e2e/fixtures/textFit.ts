import { cardsSettled } from './cardsSettled'
import type { Page } from '@playwright/test'

/**
 * The measuring half of "no text is ever cut" (spec 46 §4.2, §12): it reads the real layout of
 * every printed card in a page and lists what breaks the five rules. Run in the browser, so it is
 * one `evaluate` for any number of cards, whatever the matrix around it.
 *
 *  1. **No clipped text.** For each `[data-text]`: `scrollWidth <= clientWidth + 0.5` and
 *     `scrollHeight <= clientHeight + 0.5` (sub-pixel rounding only: the strict path of the hook
 *     has no tolerance either), no `data-clipped="true"`, and every line's rectangle is inside the
 *     card's face.
 *  2. **Nothing crosses an ornament.** A line of text that overlaps a `[data-ornament]` must lie
 *     entirely inside it: a line half in an oval, a tile or a band is a violation. The
 *     `[data-overlay]` ornaments are the deliberate overlaps (the figure of Grille), named in the
 *     design with their reason.
 *  3. **No break at a hyphen** (a name; an address `[data-address]` may). The two letters either side of a hyphen between letters are on the
 *     same line.
 *  4. **Nothing under the floor.** The computed font size of every `[data-text]` is at least
 *     2.35 cqw of the card's width.
 *  5. **No two texts overlap.** The lines of two `[data-text]` boxes of a card never share a pixel.
 *  7. **Nothing crosses a cartouche.** An oval drawing (`[data-oval]`, Cuvée's label, which names the width of its double rule
 *     in `data-oval-inset`, in cqw) holds the lines of the texts that start inside it: every corner of such a line is inside
 *     the inner rule, a corner of the content area included, so no letter touches the curve. A line only partly in the oval's
 *     box is rule 2's.
 *  6. **A circle holds its word.** The pen's loop of a `[data-circled]` word encloses every line of
 *     the word (its path's box contains the word's text), so it is never a stroke through half of it.
 */
export interface FitViolation {
  readonly rule:
    'clipped' | 'ornament' | 'hyphen' | 'floor' | 'attribute' | 'overlap' | 'circle' | 'oval'
  readonly design: string
  readonly text: string
  readonly detail: string
}

export const FLOOR_CQW = 2.35

/** Runs in the page: no import, no closure over the test's scope. */
function measure(floorCqw: number): FitViolation[] {
  const found: FitViolation[] = []
  const eps = 0.5
  const short = (s: string | null) => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, 40)

  /**
   * How big a card is drawn: the image to share is laid out at 1080 px and scaled down to the preview, so its rectangles
   * are smaller than its own lengths. The longest sides, for a card turned on its side.
   */
  const drawnAt = (card: HTMLElement): number => {
    const box = card.getBoundingClientRect()
    return Math.max(box.width, box.height) / Math.max(card.offsetWidth, card.offsetHeight, 1)
  }
  /** One rectangle per line of text of an element. */
  const lineRects = (element: Element): DOMRect[] => {
    const rects: DOMRect[] = []
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      if ((node.textContent ?? '').trim() === '') continue
      const range = document.createRange()
      range.selectNodeContents(node)
      for (const rect of range.getClientRects())
        if (rect.width > 0 && rect.height > 0) rects.push(rect)
    }
    return rects
  }
  /** The angle a node is turned by, summed up its ancestors (the pinned sheets of Ronéo, a typed line): radians. */
  const turnOf = (element: Element | null): number => {
    let angle = 0
    for (let e = element; e !== null; e = e.parentElement) {
      const matrix = getComputedStyle(e).transform
      if (matrix === 'none' || matrix === '') continue
      const m = new DOMMatrixReadOnly(matrix)
      angle += Math.atan2(m.b, m.a)
    }
    return angle
  }
  const inside = (inner: DOMRect, outer: DOMRect) =>
    inner.left >= outer.left - eps &&
    inner.right <= outer.right + eps &&
    inner.top >= outer.top - eps &&
    inner.bottom <= outer.bottom + eps
  const overlap = (a: DOMRect, b: DOMRect) =>
    Math.min(a.right, b.right) - Math.max(a.left, b.left) > eps &&
    Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > eps

  for (const card of document.querySelectorAll<HTMLElement>('[data-print-card]')) {
    const design = card.dataset['printCard'] ?? ''
    // 5. Two texts of the card: their lines never overlap (a household line drifting into the fallback).
    // A line's rectangle is the font's content area, taller than its glyphs: compare the middle 70 %, and
    // never more than 0.9 em, since a script face (Playwrite) has a content area of over two em whose ink
    // is no taller than the others'.
    const ink = (rect: DOMRect, size: number): DOMRect => {
      const m = Math.min(rect.width, rect.height) * 0.15
      const tall = Math.max(m, (rect.height - 0.9 * size) / 2)
      return new DOMRect(rect.x + m, rect.y + tall, rect.width - 2 * m, rect.height - 2 * tall)
    }
    const sizeOf = (element: Element): number => parseFloat(getComputedStyle(element).fontSize)
    const texts = [...card.querySelectorAll<HTMLElement>('[data-text]')]
    const linesOf = texts.map((text) => lineRects(text))
    texts.forEach((first, i) => {
      texts.slice(i + 1).forEach((second, k) => {
        if (first.contains(second) || second.contains(first)) return
        const others = linesOf[i + 1 + k] ?? []
        if (
          (linesOf[i] ?? []).some((a) =>
            others.some((b) => overlap(ink(a, sizeOf(first)), ink(b, sizeOf(second)))),
          )
        ) {
          found.push({
            rule: 'overlap',
            design,
            text: short(first.textContent),
            detail: `overlaps "${short(second.textContent)}"`,
          })
        }
      })
    })
    // 6. The loop round a word holds the whole word.
    for (const circled of card.querySelectorAll<HTMLElement>('[data-circled]')) {
      const path = circled.querySelector('path')?.getBoundingClientRect()
      const words = lineRects(circled)
      if (path === undefined || words.length === 0) continue
      const left = Math.min(...words.map((r) => r.left))
      const right = Math.max(...words.map((r) => r.right))
      if (path.left > left + eps || path.right < right - eps) {
        found.push({
          rule: 'circle',
          design,
          text: short(circled.textContent),
          detail: `the loop (${path.left.toFixed(1)}..${path.right.toFixed(1)}) does not hold the word (${left.toFixed(1)}..${right.toFixed(1)})`,
        })
      }
    }
    // 7. The cartouche: every corner of a line that is in the oval's box is inside the inner rule.
    for (const oval of card.querySelectorAll<Element>('[data-oval]')) {
      const box = oval.getBoundingClientRect()
      const inset =
        ((Number(oval.getAttribute('data-oval-inset') ?? 0) + 0.3) *
          card.offsetWidth *
          drawnAt(card)) /
        100
      const mx = (box.left + box.right) / 2
      const my = (box.top + box.bottom) / 2
      const rx = box.width / 2 - inset
      const ry = box.height / 2 - inset
      for (const text of card.querySelectorAll<HTMLElement>('[data-text]')) {
        for (const line of lineRects(text)) {
          if (!overlap(line, box)) continue
          const corners: [number, number][] = [
            [line.left, line.top],
            [line.right, line.top],
            [line.left, line.bottom],
            [line.right, line.bottom],
          ]
          const out = corners.find(([x, y]) => ((x - mx) / rx) ** 2 + ((y - my) / ry) ** 2 > 1)
          if (out !== undefined) {
            found.push({
              rule: 'oval',
              design,
              text: short(text.textContent),
              detail: `a corner of a line is outside the inner rule of the cartouche (${(((out[0] - mx) / rx) ** 2 + ((out[1] - my) / ry) ** 2).toFixed(2)} of its ellipse)`,
            })
          }
        }
      }
    }
    const face = card.firstElementChild as HTMLElement | null
    const faceRect = face?.getBoundingClientRect()
    const cardWidth = card.offsetWidth
    // 6. A code with a rule drawn outside it (`[data-qr-plate]`, Fanzine): the rule must lie inside the face, which clips.
    for (const plate of card.querySelectorAll<HTMLElement>('[data-qr-plate]')) {
      const rect = plate.getBoundingClientRect()
      const rule = 0.0035 * card.offsetWidth * drawnAt(card) - 0.05
      if (
        faceRect !== undefined &&
        (rect.left - rule < faceRect.left ||
          rect.right + rule > faceRect.right ||
          rect.top - rule < faceRect.top ||
          rect.bottom + rule > faceRect.bottom)
      ) {
        found.push({
          rule: 'clipped',
          design,
          text: 'QR',
          detail: 'the rule round the code leaves the face',
        })
      }
    }
    const ornaments = [
      ...card.querySelectorAll<Element>('[data-ornament]:not([data-overlay])'),
    ].map((element) => ({ element, rect: element.getBoundingClientRect() }))
    for (const text of card.querySelectorAll<HTMLElement>('[data-text]')) {
      const label = short(text.textContent)
      const add = (rule: FitViolation['rule'], detail: string) =>
        found.push({ rule, design, text: label, detail })
      for (const attribute of ['data-fit', 'data-fit-floor', 'data-fit-strict']) {
        if (!text.hasAttribute(attribute)) add('attribute', `${attribute} missing`)
      }
      // 1. Not clipped.
      if (text.scrollWidth > text.clientWidth + eps) {
        add('clipped', `scrollWidth ${text.scrollWidth} > clientWidth ${text.clientWidth}`)
      }
      if (text.scrollHeight > text.clientHeight + eps) {
        add('clipped', `scrollHeight ${text.scrollHeight} > clientHeight ${text.clientHeight}`)
      }
      if (text.dataset['clipped'] === 'true') add('clipped', 'data-clipped')
      const lines = lineRects(text)
      if (faceRect !== undefined) {
        for (const line of lines) {
          if (!inside(line, faceRect)) {
            add(
              'clipped',
              `a line leaves the face: line ${[line.left, line.top, line.right, line.bottom].map((n) => n.toFixed(1))} face ${[faceRect.left, faceRect.top, faceRect.right, faceRect.bottom].map((n) => n.toFixed(1))}`,
            )
          }
        }
      }
      // 2. Crossing an ornament: a line that overlaps one must lie inside it.
      for (const line of lines) {
        for (const ornament of ornaments) {
          if (overlap(line, ornament.rect) && !inside(line, ornament.rect)) {
            add('ornament', `a line crosses <${ornament.element.tagName.toLowerCase()}>`)
          }
        }
      }
      // 4. The floor.
      const size = parseFloat(getComputedStyle(text).fontSize)
      if (cardWidth > 0 && size < (floorCqw / 100) * cardWidth - 0.05) {
        add('floor', `${size.toFixed(2)}px < ${((floorCqw / 100) * cardWidth).toFixed(2)}px`)
      }
      // 3. Hyphens (a vertical text runs its lines side by side: they differ by x, not by y).
      const vertical = getComputedStyle(text).writingMode.startsWith('vertical')
      const walker = document.createTreeWalker(text, NodeFilter.SHOW_TEXT)
      // An address (the typed fallback) may break at a hyphen: only names are held to rule 3.
      const names = !text.hasAttribute('data-address')
      for (let node = names ? walker.nextNode() : null; node !== null; node = walker.nextNode()) {
        const value = node.textContent ?? ''
        for (let i = 1; i < value.length - 1; i++) {
          if (
            value[i] !== '-' ||
            !/\p{L}/u.test(value[i - 1] ?? '') ||
            !/\p{L}/u.test(value[i + 1] ?? '')
          )
            continue
          const centre = (from: number, to: number) => {
            const range = document.createRange()
            range.setStart(node, from)
            range.setEnd(node, to)
            const rect = range.getClientRects()[0]
            if (rect === undefined) return null
            const x = (rect.left + rect.right) / 2
            const y = (rect.top + rect.bottom) / 2
            // On a turned sheet two letters of one line differ in y by the slope of the line: read y in the line's own frame.
            const turn = turnOf(node.parentElement)
            return vertical ? x : y * Math.cos(turn) - x * Math.sin(turn)
          }
          const before = centre(i - 1, i)
          const after = centre(i + 1, i + 2)
          if (before !== null && after !== null && Math.abs(before - after) > 1) {
            add('hyphen', `"${value.slice(Math.max(0, i - 6), i + 7)}" breaks at its hyphen`)
          }
        }
      }
    }
  }
  return found
}

/** Every violation of the rules on the printed cards in the page, once they are settled (`cardsSettled`). */
export const fitViolations = async (
  page: Page,
  floorCqw: number = FLOOR_CQW,
): Promise<FitViolation[]> => {
  await cardsSettled(page)
  return page.evaluate(measure, floorCqw)
}
