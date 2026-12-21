import { TEXT_FLOOR_CQW } from '../lib/print/printDesigns'

/**
 * The structural half of "no text is ever cut" (spec 46 §4.2), read in jsdom, where nothing is laid
 * out: it cannot say that a text fits, it says that every text **can be made to fit and is watched**.
 *
 * A text of a design of spec 46 sits in a box that carries `data-text`, `data-fit` (it shrinks to
 * its box), `data-fit-floor` (the 2.35cqw it stops at) and `data-fit-strict` (it is never cut, only
 * reported). A glyph that is drawing is `data-ornament`. This audit lists what breaks that, so the
 * e2e (`tests/e2e/fixtures/textFit.ts`) can measure real boxes knowing that every text is one.
 * The household's name (`[data-household-name]`) must be one of them.
 */
export interface FitProblem {
  readonly kind:
    'missing-attribute' | 'floor-too-low' | 'nested-text' | 'loose-text' | 'household-not-text'
  readonly detail: string
}

const REQUIRED = ['data-fit', 'data-fit-floor', 'data-fit-strict'] as const

const describe = (element: Element): string =>
  `<${element.tagName.toLowerCase()} class="${element.getAttribute('class') ?? ''}"> "${(element.textContent ?? '').trim().slice(0, 30)}"`

/** Text nodes with something to read, not counting SVG `<title>`-like content or script. */
const readableTextNodes = (root: Element): Text[] => {
  const found: Text[] = []
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    if ((node.textContent ?? '').trim() !== '') found.push(node as Text)
  }
  return found
}

export const auditFit = (
  card: Element,
  floorCqw: number = TEXT_FLOOR_CQW,
): readonly FitProblem[] => {
  const problems: FitProblem[] = []
  for (const text of card.querySelectorAll('[data-text]')) {
    for (const attribute of REQUIRED) {
      if (!text.hasAttribute(attribute)) {
        problems.push({
          kind: 'missing-attribute',
          detail: `${attribute} missing on ${describe(text)}`,
        })
      }
    }
    const floor = Number(text.getAttribute('data-fit-floor'))
    if (text.hasAttribute('data-fit-floor') && !(floor >= floorCqw)) {
      problems.push({ kind: 'floor-too-low', detail: `${floor} on ${describe(text)}` })
    }
    if (text.parentElement?.closest('[data-text]') != null) {
      problems.push({ kind: 'nested-text', detail: describe(text) })
    }
  }
  for (const household of card.querySelectorAll('[data-household-name]')) {
    if (!household.hasAttribute('data-text')) {
      problems.push({ kind: 'household-not-text', detail: describe(household) })
    }
  }
  // Every word on the card is in a text box, or is drawing (an ornament, an SVG glyph, the QR's label).
  for (const node of readableTextNodes(card)) {
    const owner = node.parentElement
    if (owner === null) continue
    const ornament = owner.closest('[data-ornament]')
    // An ornament that holds text boxes is only a frame: a word loose in it is not covered by them.
    const drawing = ornament !== null && ornament.querySelector('[data-text]') === null
    if (owner.closest('[data-text], svg, [role="img"]') === null && !drawing) {
      problems.push({
        kind: 'loose-text',
        detail: `"${(node.textContent ?? '').trim().slice(0, 30)}"`,
      })
    }
  }
  return problems
}
