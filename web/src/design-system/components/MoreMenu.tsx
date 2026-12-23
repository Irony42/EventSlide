import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react'
import { Button } from './Button'
import { cx } from '../classNames'
import styles from './MoreMenu.module.css'

export interface MoreMenuItem {
  readonly label: string
  readonly onSelect: () => void
  readonly disabled?: boolean
}

export interface MoreMenuProps {
  /** The name of the button. Say what it acts on, or a list of rows is a list of identical buttons. */
  readonly label: string
  readonly items: readonly MoreMenuItem[]
  /** Writes `label` on the button, instead of "…". */
  readonly showLabel?: boolean
  /** An action chosen here is running. */
  readonly busy?: boolean
}

/** The room kept between the list and the edges of the window. */
const EDGE = 8

/**
 * The rarer actions of a thing, behind one button with a name (spec 54, 5.5, 5.9 and 5.10).
 *
 * A disclosure and not an ARIA menu: the actions are plain buttons, reached with Tab or walked with the
 * arrows, Home and End. Escape and a press elsewhere close it, and Escape gives the focus back to the button.
 *
 * The list is placed against the window (and in the top layer where the browser has one), so a scrolling
 * table never clips it. It stays where it is in the tree, so it keeps the event's colour.
 */
export function MoreMenu({ label, items, showLabel = false, busy = false }: MoreMenuProps) {
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState<CSSProperties>()
  const root = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLUListElement>(null)
  /** Where the focus goes once the list is on screen, when the keyboard opened it. */
  const enter = useRef<'first' | 'last' | null>(null)
  /** The last thing done here was a press on Tab, so a focus gone nowhere has left the page. */
  const tabbing = useRef(false)
  const listId = useId()

  const actions = () => [...(list.current?.querySelectorAll('button:not(:disabled)') ?? [])]
  const focusAction = (index: number) => {
    const all = actions()
    ;(all[(index + all.length) % all.length] as HTMLElement | undefined)?.focus()
  }

  const place = useCallback(() => {
    const button = toggle.current?.getBoundingClientRect()
    const box = list.current?.getBoundingClientRect()
    if (button === undefined || box === undefined) return
    const below = button.bottom + EDGE / 2
    const above = button.top - EDGE / 2 - box.height
    const fitsBelow = below + box.height <= window.innerHeight - EDGE
    setAt({
      top: fitsBelow || above < EDGE ? below : above,
      left: Math.max(
        EDGE,
        Math.min(button.right - box.width, window.innerWidth - box.width - EDGE),
      ),
    })
  }, [])

  useLayoutEffect(() => {
    if (!open) return
    // The top layer, where there is one: nothing on the page can then paint over the list or hold it in.
    const box = list.current
    const lifted = typeof box?.showPopover === 'function'
    if (lifted) {
      box.setAttribute('popover', 'manual')
      box.showPopover()
    }
    place()
    if (enter.current !== null) focusAction(enter.current === 'first' ? 0 : -1)
    enter.current = null
    return () => {
      if (lifted && box.isConnected) box.hidePopover()
    }
  }, [open, place])

  useEffect(() => {
    if (!open) return
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPointer)
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
    }
  }, [open, place])

  const onKeyDown = (event: KeyboardEvent) => {
    tabbing.current = event.key === 'Tab'
    if (event.key === 'Escape') {
      if (!open) return
      event.stopPropagation()
      setOpen(false)
      toggle.current?.focus()
      return
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    if (!open) {
      if (event.key === 'Home' || event.key === 'End') return
      event.preventDefault()
      enter.current = event.key === 'ArrowDown' ? 'first' : 'last'
      setOpen(true)
      return
    }
    event.preventDefault()
    const here = actions().indexOf(document.activeElement as Element)
    if (event.key === 'Home') focusAction(0)
    else if (event.key === 'End') focusAction(-1)
    else if (event.key === 'ArrowDown') focusAction(here + 1)
    else focusAction(here < 0 ? -1 : here - 1)
  }

  return (
    <div
      ref={root}
      className={styles['root']}
      onKeyDown={onKeyDown}
      onPointerDown={() => {
        tabbing.current = false
      }}
      onBlur={(event) => {
        // No new target is "elsewhere" after Tab only: Safari gives a pressed button no focus, and the press is ours.
        const next = event.relatedTarget
        if (next === null ? tabbing.current : !event.currentTarget.contains(next)) setOpen(false)
      }}
    >
      <Button
        ref={toggle}
        variant="ghost"
        size="sm"
        className={cx(styles['toggle'], !showLabel && styles['dots'])}
        loading={busy}
        aria-label={showLabel ? undefined : label}
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((was) => !was)}
      >
        {showLabel ? label : <span aria-hidden="true">…</span>}
      </Button>
      <ul ref={list} id={listId} className={styles['list']} hidden={!open} style={at}>
        {items.map((action) => (
          <li key={action.label}>
            <button
              type="button"
              className={styles['item']}
              disabled={action.disabled}
              onClick={() => {
                setOpen(false)
                // First, so a dialog the action opens gives the focus back here.
                toggle.current?.focus()
                action.onSelect()
              }}
            >
              {action.label}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
