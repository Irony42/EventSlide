import { cx } from '../classNames'
import styles from './Ornament.module.css'

export interface OrnamentProps {
  readonly className?: string | undefined
}

/**
 * The rule between a card's head and its details: a line, a small diamond, a line (spec 42).
 * Decoration only, so it is hidden from assistive technology.
 */
export function Ornament({ className }: OrnamentProps) {
  return (
    <span className={cx(styles['ornament'], className)} aria-hidden="true" data-ornament="">
      <span className={styles['diamond']} />
    </span>
  )
}
