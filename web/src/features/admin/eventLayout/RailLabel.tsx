import { useEffect, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { cx } from '../../../design-system/classNames'
import type { RailLabelTone } from './railLabelProps'
import styles from './RailLabel.module.css'

/** How long a mouse rests on a glyph before its name shows. */
const DELAY_MS = 250
/** After a name hides, the next glyph shows its own at once for this long: sliding down the rail. */
const WARM_MS = 400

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

/**
 * The name of a glyph of the folded event menu, in a small card beside it (Pierre's choice of
 * 06/12, maquette A of `menu-replie-infobulle-2026-12-06`).
 *
 * It shows when a mouse rests on an entry or the keyboard reaches it, and hides when the pointer
 * leaves, the focus moves on, the rail scrolls or Escape is pressed. A finger gets nothing: a tap
 * opens the page. The card lives on `document.body`, fixed to the entry's place on screen, because
 * the rail scrolls on its own (`overflow-y: auto`) and would clip anything hung beside it.
 *
 * It is `aria-hidden`: the entry's link already carries the name and the badge's sentence, and a
 * screen reader would otherwise hear them twice. It replaces the browser's own `title` bubble,
 * which took a second to come and showed nothing of the badge.
 */
export function RailLabel({
  navRef,
  enabled,
}: {
  readonly navRef: RefObject<HTMLElement | null>
  /** The rail is folded to its glyphs: a menu with its names showing needs no label. */
  readonly enabled: boolean
}) {
  const [shown, setShown] = useState<Shown | null>(null)

  useEffect(() => {
    const nav = navRef.current
    if (!enabled || nav === null) {
      setShown(null)
      return undefined
    }
    let current: HTMLElement | null = null
    let pending: ReturnType<typeof setTimeout> | undefined
    let warm = false
    let cooling: ReturnType<typeof setTimeout> | undefined

    const show = (entry: HTMLElement) => {
      clearTimeout(pending)
      clearTimeout(cooling)
      current = entry
      const box = entry.getBoundingClientRect()
      setShown({
        name: entry.dataset['railLabel'] ?? '',
        note: entry.dataset['railNote'],
        tone: toneOf(entry.dataset['railTone']),
        left: box.right,
        top: box.top + box.height / 2,
      })
    }
    const hide = () => {
      clearTimeout(pending)
      if (current !== null) {
        warm = true
        clearTimeout(cooling)
        cooling = setTimeout(() => {
          warm = false
        }, WARM_MS)
      }
      current = null
      setShown(null)
    }

    const onPointerOver = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return
      const entry = entryOf(event.target)
      if (entry === null || entry === current) return
      clearTimeout(pending)
      if (current !== null || warm) show(entry)
      else pending = setTimeout(() => show(entry), DELAY_MS)
    }
    const onPointerOut = (event: PointerEvent) => {
      if (entryOf(event.relatedTarget) === null) hide()
    }
    const onFocusIn = (event: FocusEvent) => {
      const entry = entryOf(event.target)
      if (entry !== null) show(entry)
    }
    const onFocusOut = (event: FocusEvent) => {
      if (entryOf(event.relatedTarget) === null) hide()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') hide()
    }

    nav.addEventListener('pointerover', onPointerOver)
    nav.addEventListener('pointerout', onPointerOut)
    nav.addEventListener('focusin', onFocusIn)
    nav.addEventListener('focusout', onFocusOut)
    nav.addEventListener('scroll', hide)
    window.addEventListener('scroll', hide, { passive: true })
    window.addEventListener('resize', hide)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      clearTimeout(pending)
      clearTimeout(cooling)
      nav.removeEventListener('pointerover', onPointerOver)
      nav.removeEventListener('pointerout', onPointerOut)
      nav.removeEventListener('focusin', onFocusIn)
      nav.removeEventListener('focusout', onFocusOut)
      nav.removeEventListener('scroll', hide)
      window.removeEventListener('scroll', hide)
      window.removeEventListener('resize', hide)
      document.removeEventListener('keydown', onKeyDown)
      setShown(null)
    }
  }, [enabled, navRef])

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
