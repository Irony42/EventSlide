import { useEffect, useId, useRef, useState } from 'react'
import { Button } from '../../../design-system/components/Button'
import { cx } from '../../../design-system/classNames'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import styles from './BookMoreMenu.module.css'

export interface BookMoreAction {
  readonly label: string
  readonly onSelect: () => void
  readonly disabled?: boolean | undefined
}

/**
 * The « … » button of the book's bars (spec 53, P4): the rarer gestures, out of the way of the main one. A
 * disclosure of plain buttons, so the keyboard reaches them with Tab; Escape and a touch outside close it.
 * It opens upwards, over a bar at the bottom; the page's head turns it downwards.
 */
export function BookMoreMenu({
  actions,
  className,
}: {
  readonly actions: readonly BookMoreAction[]
  readonly className?: string | undefined
}) {
  const t = useTranslations()
  const [open, setOpen] = useState(false)
  const id = useId()
  const root = useRef<HTMLSpanElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return undefined
    const outside = (event: Event): void => {
      if (event.target instanceof Node && root.current?.contains(event.target) !== true)
        setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
    }
  }, [open])

  return (
    <span
      ref={root}
      className={cx(styles['root'], className)}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return
        // Only the menu closes: the editor under it listens to Escape too.
        event.preventDefault()
        event.stopPropagation()
        setOpen(false)
        trigger.current?.focus()
      }}
    >
      <Button
        ref={trigger}
        variant="secondary"
        aria-label={t.admin.bookMore}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((now) => !now)}
      >
        <span aria-hidden="true">…</span>
      </Button>
      {open ? (
        <span id={id} className={styles['menu']} data-part="menu">
          {actions.map((action) => (
            <button
              key={action.label}
              type="button"
              className={styles['item']}
              disabled={action.disabled === true}
              onClick={() => {
                setOpen(false)
                // The button goes: the focus stays where the host was, for a dialog to give it back.
                trigger.current?.focus()
                action.onSelect()
              }}
            >
              {action.label}
            </button>
          ))}
        </span>
      ) : null}
    </span>
  )
}
