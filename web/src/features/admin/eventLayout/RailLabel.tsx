import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { cx } from '../../../design-system/classNames'
import { RAIL_LABEL_DELAY_MS, RAIL_LABEL_WARM_MS, type RailLabelTone } from './railLabelProps'
import styles from './RailLabel.module.css'

interface Shown {
  readonly name: string
  readonly note: string | undefined
  readonly tone: RailLabelTone | undefined
  readonly left: number
  readonly top: number
}

const entryOf = (target: EventTarget | null): HTMLElement | null =>
  target instanceof Element ? target.closest<HTMLElement>('[data-rail-label]') : null

const toneOf = (value: string | undefined): RailLabelTone | undefined =>
  value === 'warning' || value === 'success' ? value : undefined

/** What the card says and where it sits, read from the entry as it is now. */
const readEntry = (entry: HTMLElement): Shown => {
  const box = entry.getBoundingClientRect()
  return {
    name: entry.dataset['railLabel'] ?? '',
    note: entry.dataset['railNote'],
    tone: toneOf(entry.dataset['railTone']),
    left: box.right,
    top: box.top + box.height / 2,
  }
}

const sameShown = (a: Shown | null, b: Shown): boolean =>
  a !== null &&
  a.name === b.name &&
  a.note === b.note &&
  a.tone === b.tone &&
  a.left === b.left &&
  a.top === b.top

/**
 * The name of a glyph of the folded event menu, in a small card beside it (Pierre's choice of
 * 06/12, maquette A of `menu-replie-infobulle-2026-12-06`).
 *
 * It shows when a mouse rests on an entry or the keyboard reaches it, and hides when the pointer
 * leaves, the focus moves on, the page scrolls under a mouse or Escape is pressed. A finger gets
 * nothing, and neither does the focus a tap or a click leaves behind: a tap opens the page. The
 * card lives on `document.body`, fixed to the entry's place on screen, because the rail scrolls on
 * its own (`overflow-y: auto`) and would clip anything hung beside it; when the rail scrolls under
 * the keyboard's entry (the browser bringing it into view), the card follows it instead of going.
 *
 * It is `aria-hidden`: the entry's link already carries the name and the badge's sentence, and a
 * screen reader would otherwise hear them twice. It replaces the browser's own `title` bubble,
 * which took a second to come and showed nothing of the badge.
 */
export function RailLabel({
  nav,
  enabled,
}: {
  /** The rail it names the glyphs of, once it is on the page (a callback ref's element). */
  readonly nav: HTMLElement | null
  /** The rail is folded to its glyphs: a menu with its names showing needs no label. */
  readonly enabled: boolean
}) {
  const [shown, setShown] = useState<Shown | null>(null)
  const currentRef = useRef<HTMLElement | null>(null)

  // A layout effect: the rail listens from the moment it is on the page, not a frame later, so a
  // pointer that arrives with the first paint is not lost.
  useLayoutEffect(() => {
    if (!enabled || nav === null) return undefined
    let pending: ReturnType<typeof setTimeout> | undefined
    let pendingEntry: HTMLElement | null = null
    let warm = false
    let cooling: ReturnType<typeof setTimeout> | undefined
    // The last gesture on the rail was a press (mouse, pen or finger), not a key.
    let pressed = false

    const show = (entry: HTMLElement) => {
      clearTimeout(pending)
      pendingEntry = null
      clearTimeout(cooling)
      currentRef.current = entry
      setShown(readEntry(entry))
    }
    const hide = () => {
      clearTimeout(pending)
      pendingEntry = null
      if (currentRef.current !== null) {
        warm = true
        clearTimeout(cooling)
        cooling = setTimeout(() => {
          warm = false
        }, RAIL_LABEL_WARM_MS)
      }
      currentRef.current = null
      setShown(null)
    }

    const onPointerOver = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return
      const entry = entryOf(event.target)
      if (entry === null || entry === currentRef.current || entry === pendingEntry) return
      clearTimeout(pending)
      if (currentRef.current !== null || warm) show(entry)
      else {
        pendingEntry = entry
        pending = setTimeout(() => show(entry), RAIL_LABEL_DELAY_MS)
      }
    }
    const onPointerOut = (event: PointerEvent) => {
      if (entryOf(event.relatedTarget) === null) hide()
    }
    const onPointerDown = () => {
      pressed = true
    }
    const onFocusIn = (event: FocusEvent) => {
      // A click or a tap focuses the link too: the mouse's own hover answers for it, a finger gets nothing.
      if (pressed) return
      const entry = entryOf(event.target)
      if (entry !== null) show(entry)
    }
    const onFocusOut = (event: FocusEvent) => {
      if (entryOf(event.relatedTarget) === null) hide()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      pressed = false
      if (event.key === 'Escape') hide()
    }
    // The keyboard's entry moved with the scroll (brought into view): the card follows it.
    const onMove = () => {
      const entry = currentRef.current
      if (entry !== null && entry === document.activeElement && !pressed) show(entry)
      else hide()
    }

    // The menu re-rendered under the card: a badge whose count moved is read again, and an entry that
    // left the menu takes its card with it (no `pointerout` comes from an element that is gone).
    const watcher = new MutationObserver(() => {
      const entry = currentRef.current
      if (entry === null) return
      if (!entry.isConnected) {
        currentRef.current = null
        setShown(null)
      } else {
        const next = readEntry(entry)
        setShown((previous) => (sameShown(previous, next) ? previous : next))
      }
    })
    watcher.observe(nav, {
      subtree: true,
      childList: true,
      attributeFilter: ['data-rail-label', 'data-rail-note', 'data-rail-tone'],
    })

    nav.addEventListener('pointerover', onPointerOver)
    nav.addEventListener('pointerout', onPointerOut)
    nav.addEventListener('pointerdown', onPointerDown)
    nav.addEventListener('focusin', onFocusIn)
    nav.addEventListener('focusout', onFocusOut)
    nav.addEventListener('scroll', onMove)
    window.addEventListener('scroll', onMove, { passive: true })
    window.addEventListener('resize', onMove)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      watcher.disconnect()
      clearTimeout(pending)
      clearTimeout(cooling)
      nav.removeEventListener('pointerover', onPointerOver)
      nav.removeEventListener('pointerout', onPointerOut)
      nav.removeEventListener('pointerdown', onPointerDown)
      nav.removeEventListener('focusin', onFocusIn)
      nav.removeEventListener('focusout', onFocusOut)
      nav.removeEventListener('scroll', onMove)
      window.removeEventListener('scroll', onMove)
      window.removeEventListener('resize', onMove)
      document.removeEventListener('keydown', onKeyDown)
      currentRef.current = null
      setShown(null)
    }
  }, [enabled, nav])

  if (shown === null) return null
  return createPortal(
    <div
      className={styles['label']}
      style={{ left: shown.left, top: shown.top }}
      aria-hidden="true"
      data-testid="rail-label"
    >
      <span className={styles['name']}>{shown.name}</span>
      {shown.note === undefined ? null : (
        <span className={cx(styles['note'], shown.tone !== undefined && styles[shown.tone])}>
          {shown.note}
        </span>
      )}
    </div>,
    document.body,
  )
}
