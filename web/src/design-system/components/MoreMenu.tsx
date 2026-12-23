import { useEffect, useId, useRef, useState } from 'react'
import styles from './MoreMenu.module.css'

export interface MoreMenuItem {
  readonly label: string
  readonly onSelect: () => void
  readonly disabled?: boolean
}

export interface MoreMenuProps {
  /** The name of the "…" button: what it acts on, or a list of rows is a list of identical buttons. */
  readonly label: string
  readonly items: readonly MoreMenuItem[]
}

/**
 * The rarer actions of a row, behind a "…" button with a name (spec 54, 5.10).
 *
 * A disclosure and not an ARIA menu: the items are plain buttons reached with Tab. Escape and a press
 * elsewhere close it, and Escape gives the focus back to the button.
 */
export function MoreMenu({ label, items }: MoreMenuProps) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const listId = useId()

  useEffect(() => {
    if (!open) return
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPointer)
    return () => document.removeEventListener('pointerdown', onPointer)
  }, [open])

  return (
    <div
      ref={root}
      className={styles['root']}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return
        event.stopPropagation()
        setOpen(false)
        toggle.current?.focus()
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
    >
      <button
        ref={toggle}
        type="button"
        className={styles['toggle']}
        aria-label={label}
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((was) => !was)}
      >
        <span aria-hidden="true">…</span>
      </button>
      <ul id={listId} className={styles['list']} hidden={!open}>
        {items.map((item) => (
          <li key={item.label}>
            <button
              type="button"
              className={styles['item']}
              disabled={item.disabled}
              onClick={() => {
                setOpen(false)
                toggle.current?.focus()
                item.onSelect()
              }}
            >
              {item.label}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
