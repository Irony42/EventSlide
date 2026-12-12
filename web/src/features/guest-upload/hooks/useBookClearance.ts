import { useLayoutEffect, useState, type RefObject } from 'react'

/**
 * Where the guestbook card rests when the upload page is at its top, against the pinned pane.
 *
 * The card sits in the flow just above the pane, so on a phone the pane usually covers its lower
 * half, which is fine: it is a card that goes on underneath. What must not happen is the pane's top
 * edge, and the fade it casts upward over what is about to pass beneath it, cutting through the
 * card's heading. At 390x844 it did exactly that in every ambiance: « Un petit mot pour » above the
 * pane and the event's name half under it (art review 12/12). How tall the page above the card is,
 * how tall the pane is and how the heading wraps are all decided by the screen, the language, the
 * event's name and the guest's own text size, so the answer is measured, like `useOversizedPane`.
 *
 * A view fact and not a business rule: it only moves the card down, never hides it, and the page
 * scrolls to it as before.
 *
 * It moves the card only while the page is at its top and the guest is not writing in it: anywhere
 * else, a pane that folds or a page that grows would slide the card under the guest's eyes or thumb
 * (iOS has no scroll anchoring to hold what they were reading). A change seen meanwhile is applied
 * once the page is back at its top and the card's field has let go of the focus.
 */

/** Where things would sit with the page at its top and the card not moved, in page pixels. */
export interface RestGeometry {
  /**
   * The top of the card's heading (its eyebrow) and the bottom of its words (the question). The
   * ornament under the question may pass into the fade: it is a rule, not something to read.
   */
  readonly headTop: number
  readonly headBottom: number
  /** The bottom of the card. */
  readonly cardBottom: number
  /** The pinned pane's top edge at rest. */
  readonly paneTop: number
  /** How far above that edge the pane's fade dims a line of text enough to show. */
  readonly reach: number
}

/**
 * How far to move the card down so that, at rest, its heading is either clear of the pane and its
 * fade or starts under the pane: 0 when it already is. Moved, the heading's top meets the pane's top
 * edge, so only the card's top edge shows above the pane, in the fade: a card that goes on below.
 */
export const restClearance = ({
  headTop,
  headBottom,
  cardBottom,
  paneTop,
  reach,
}: RestGeometry): number => {
  if (cardBottom <= paneTop) return 0
  if (headBottom + reach <= paneTop) return 0
  if (headTop >= paneTop) return 0
  return Math.ceil(paneTop - headTop)
}

const px = (value: string): number => {
  const parsed = Number.parseFloat(value)
  return Number.isFinite(parsed) ? parsed : 0
}

/**
 * The clearance for the card in `slot`, in pixels, while the pane is pinned (`pinned`) and the card
 * is on the page (`shown`); 0 otherwise. The fade's reach is the slot's own `scroll-margin-block-end`
 * (GuestUploadPage.module.css), so the length lives with the other design values, and the clearance
 * is handed back as the slot's top margin (`--book-clearance`).
 */
export const useBookClearance = (
  slot: RefObject<HTMLElement | null>,
  pane: RefObject<HTMLElement | null>,
  pinned: boolean,
  shown: boolean,
): number => {
  const [clearance, setClearance] = useState(0)

  useLayoutEffect(() => {
    const card = slot.current
    const composer = pane.current
    // Not measured while the pane is in the flow or the card is away: the answer is 0 (below).
    if (!pinned || !shown || card === null || composer === null) return

    // The screen's height, taken at mount and when the width changes, as `useOversizedPane` does: a
    // keyboard opening under the guestbook's own field changes `innerHeight` and nothing else, and
    // the card must not jump under the thumb that is typing.
    let viewportHeight = window.innerHeight
    let width = window.innerWidth
    // A measure skipped while the guest was elsewhere on the page or typing in the card.
    let stale = false

    const measure = () => {
      if (window.scrollY !== 0 || card.contains(document.activeElement)) {
        stale = true
        return
      }
      stale = false
      const head = card.querySelector('h2')?.parentElement ?? card
      // Where the card would be unmoved: the clearance on screen now is the slot's own top margin.
      const moved = px(getComputedStyle(card).marginTop)
      const top = window.scrollY - moved
      const box = card.getBoundingClientRect()
      const heading = head.getBoundingClientRect()
      const words = ([...head.querySelectorAll('p')].at(-1) ?? head).getBoundingClientRect()
      const next = restClearance({
        headTop: heading.top + top,
        headBottom: words.bottom + top,
        cardBottom: box.bottom + top,
        paneTop:
          viewportHeight -
          px(getComputedStyle(composer).bottom) -
          composer.getBoundingClientRect().height,
        reach: px(getComputedStyle(card).scrollMarginBottom),
      })
      setClearance(next)
    }

    // The pane growing or folding, and the page above the card changing (a photo sent, a card
    // dismissed): both move the lines this compares.
    const observer = new ResizeObserver(() => measure())
    observer.observe(composer)
    if (card.parentElement !== null) observer.observe(card.parentElement)

    const onResize = () => {
      if (window.innerWidth === width) return
      width = window.innerWidth
      viewportHeight = window.innerHeight
      measure()
    }
    window.addEventListener('resize', onResize)

    const retry = () => {
      if (stale) measure()
    }
    // Back at the top of the page, or out of the card's field (once the focus has moved on).
    window.addEventListener('scroll', retry, { passive: true })
    let later: ReturnType<typeof setTimeout> | null = null
    const onFocusOut = () => {
      if (later !== null) clearTimeout(later)
      later = setTimeout(retry, 0)
    }
    card.addEventListener('focusout', onFocusOut)

    measure()
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', onResize)
      window.removeEventListener('scroll', retry)
      card.removeEventListener('focusout', onFocusOut)
      if (later !== null) clearTimeout(later)
    }
  }, [slot, pane, pinned, shown])

  return pinned && shown ? clearance : 0
}
