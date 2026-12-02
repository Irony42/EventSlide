import { cx } from '../classNames'
import { Icon, type IconName } from './Icon'
import styles from './Seal.module.css'

export interface SealProps {
  /**
   * Required, and not blank: what the seal says. A seal is a state drawn (a reply is kept, a photo is
   * waiting), and a state nobody can read aloud is colour and a shape alone (DESIGN-SYSTEM.md §8).
   */
  readonly name: string
  /** `done`: a full disc of the event's colour. `pending`: a dotted ring and a clock. */
  readonly state?: 'done' | 'pending'
  /** The glyph of a `done` seal: a check by default, a heart for a "yes". A pending seal is always a clock. */
  readonly icon?: Extract<IconName, 'check' | 'heart'>
  readonly size?: 'lg' | 'sm'
  readonly className?: string | undefined
}

/**
 * The carton's seal (spec 42): an accepted state as a full disc, a waiting one as a dotted ring.
 * The glyph differs with the state (check or heart, then clock), so the two are told apart without
 * colour, and the name is the text a screen reader hears.
 */
export function Seal({ name, state = 'done', icon = 'check', size = 'lg', className }: SealProps) {
  if (name.trim() === '') throw new Error('Seal needs an accessible name')
  return (
    <span
      role="img"
      aria-label={name}
      data-state={state}
      className={cx(styles['seal'], styles[state], size === 'sm' && styles['sm'], className)}
    >
      <Icon name={state === 'pending' ? 'clock' : icon} size={size === 'sm' ? 'sm' : 'md'} />
    </span>
  )
}
