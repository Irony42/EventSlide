import { useEffect, useRef, useState, type FocusEvent } from 'react'
import { Button } from '../design-system/components/Button'
import styles from './RemovalNotice.module.css'

/** How long "Annuler" stays on screen after a photo is taken off it (spec 39). */
export const REMOVAL_UNDO_MS = 10_000

export interface RemovalNoticeProps {
  readonly message: string
  readonly actionLabel: string
  readonly onAction: () => void
  /** The time is up: the owner stops showing the notice. */
  readonly onExpire: () => void
  readonly durationMs?: number
}

/**
 * The line that says a photo came off the screen, with the way back in reach of the thumb.
 *
 * It does not live in the toast stack: the toast's undo is four seconds and cannot wait for a
 * hand that is aiming at it. Here the clock **stops while the pointer is over the notice or
 * focus is inside it** and resumes with what was left, so the button a host is reaching for is
 * never taken away under the finger. The live region is the owner's (it must exist before its
 * content does, or the first announcement is swallowed), which is why this renders no
 * `role="status"` of its own.
 */
export function RemovalNotice({
  message,
  actionLabel,
  onAction,
  onExpire,
  durationMs = REMOVAL_UNDO_MS,
}: RemovalNoticeProps) {
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const paused = hovered || focused
  const remaining = useRef(durationMs)
  const expire = useRef(onExpire)
  useEffect(() => {
    expire.current = onExpire
  })

  useEffect(() => {
    if (paused) return undefined
    const startedAt = Date.now()
    const timer = setTimeout(() => expire.current(), remaining.current)
    return () => {
      clearTimeout(timer)
      remaining.current = Math.max(0, remaining.current - (Date.now() - startedAt))
    }
  }, [paused])

  const leaveFocus = (event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false)
  }

  return (
    <div
      className={styles['notice']}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={leaveFocus}
    >
      <span className={styles['message']}>{message}</span>
      <Button variant="secondary" size="lg" onClick={onAction}>
        {actionLabel}
      </Button>
    </div>
  )
}
