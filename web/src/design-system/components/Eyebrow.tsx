import type { ReactNode } from 'react'
import { cx } from '../classNames'
import styles from './Eyebrow.module.css'

export interface EyebrowProps {
  readonly children: ReactNode
  /** `sm` on a phone's card, `xl` on the projected wall (nothing there is read under `--text-xl`). */
  readonly size?: 'sm' | 'xl'
  readonly id?: string | undefined
  readonly className?: string | undefined
}

/**
 * The line over a title, in spaced capitals between two short rules, in the event's colour
 * ("Invitation", "Bienvenue", "Ce soir"): the carton's way of saying what the page is (spec 42).
 *
 * A plain `p`: the rules are pseudo-elements, so nothing but the words is read. It is not a heading;
 * a page that wants its title read as one puts the words in its own `h1`.
 */
export function Eyebrow({ children, size = 'sm', id, className }: EyebrowProps) {
  return (
    <p id={id} className={cx(styles['eyebrow'], size === 'xl' && styles['xl'], className)}>
      {children}
    </p>
  )
}
