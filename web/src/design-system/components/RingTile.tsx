import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { cx } from '../classNames'
import { Icon, type IconName } from './Icon'
import styles from './RingTile.module.css'

interface CommonProps {
  readonly icon: IconName
  /** The word under the glyph: it is the tile's name. */
  readonly children: ReactNode
  readonly className?: string | undefined
}

export interface RingTileButtonProps
  extends CommonProps, Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'className'> {
  readonly as?: 'button'
  /** An answer among others: `aria-pressed`, and the ring fills when it is. Absent, a plain action. */
  readonly pressed?: boolean
}

export interface RingTileLabelProps extends CommonProps {
  readonly as: 'label'
  /**
   * The control the label sits over, rendered by the caller (an `<input type="file">`): the tile
   * keeps no state and the control keeps its role, its name and its own events. It is stretched
   * over the tile and made transparent, so pressing the tile is pressing the control.
   */
  readonly control: ReactNode
}

export type RingTileProps = RingTileButtonProps | RingTileLabelProps

/**
 * A glyph in a ring over a word (spec 42): the carton's answer tile. Two forms, because two
 * things on the guest's phone have this shape: an answer among others (`button`, `aria-pressed`
 * fills the ring) and the two photo gestures, which are a `label` over an `<input type="file">`.
 * Each keeps the role of the element that carries it, and every target is at least `--touch-min`.
 */
export function RingTile(props: RingTileProps) {
  if (props.as === 'label') {
    const { icon, children, className, control } = props
    return (
      <label className={cx(styles['tile'], styles['label'], className)}>
        <span className={styles['ring']} aria-hidden="true">
          <Icon name={icon} />
        </span>
        <span>{children}</span>
        {control}
      </label>
    )
  }
  const { icon, children, className, pressed, type = 'button', as: _as, ...rest } = props
  return (
    <button type={type} className={cx(styles['tile'], className)} {...rest} aria-pressed={pressed}>
      <span className={styles['ring']} aria-hidden="true">
        <Icon name={icon} />
      </span>
      <span>{children}</span>
    </button>
  )
}
