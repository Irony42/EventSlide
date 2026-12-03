import { useState } from 'react'
import { cx } from '../classNames'
import { Icon, type IconName } from './Icon'
import styles from './Medallion.module.css'

export interface MedallionProps {
  readonly size?: 'md' | 'sm'
  /** The party's initials (`initialsOf`), drawn in the carton's face. */
  readonly initials?: string | undefined
  /** A glyph, for a medallion that is not a party's (a padlock, a moon). */
  readonly icon?: IconName | undefined
  /**
   * The host's logo, a path the caller has already checked (`isEventLogoUrl`). A logo that does not
   * load (the file is gone) leaves the initials or the glyph, not a broken image.
   */
  readonly logoUrl?: string | undefined
  /**
   * What it is called. Absent, the medallion is decoration: the name of the evening is read beside
   * it. With a logo it is the image's `alt`; otherwise it names the ring. A logo that fails to load
   * leaves a ring that is decoration again, as the initials beside a title always were.
   */
  readonly label?: string | undefined
  readonly className?: string | undefined
}

/**
 * The carton's seal of identity (spec 42): the initials of a party in a double ring of the event's
 * colour, or the host's logo when there is one, or a glyph.
 */
export function Medallion({
  size = 'md',
  initials,
  icon,
  logoUrl,
  label,
  className,
}: MedallionProps) {
  const [logoBroken, setLogoBroken] = useState(false)

  if (logoUrl !== undefined && !logoBroken) {
    return (
      <img
        className={cx(styles['logo'], size === 'sm' && styles['logoSm'], className)}
        src={logoUrl}
        alt={label ?? ''}
        onError={() => setLogoBroken(true)}
      />
    )
  }

  const named = label !== undefined && logoUrl === undefined
  return (
    <span
      className={cx(styles['ring'], size === 'sm' && styles['sm'], className)}
      data-icon={icon}
      {...(named ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    >
      {icon === undefined ? initials : <Icon name={icon} />}
    </span>
  )
}
