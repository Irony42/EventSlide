import { cx } from '../../../../design-system/classNames'
import { GAUGE_WARNING_RATIO } from './chartScale'
import styles from './charts.module.css'

export interface MeterProps {
  readonly used: number
  readonly total: number
  /** What a screen reader hears, for example "Disque des photos". */
  readonly label: string
  /** The reading in human units ("88 Go utilisés sur 400 Go"): what `aria-valuetext` says in place of a bare number. */
  readonly valueText: string
  /** The share of `total` from which the bar turns to the warning colour. Defaults to {@link GAUGE_WARNING_RATIO}. */
  readonly warnAt?: number
  /** A tooltip for the bar, for example "88 % utilisé". */
  readonly title?: string
}

/** A horizontal gauge: how much of a ceiling is used (spec 44). The warning colour is a hint; the numbers say it too. */
export function Meter({
  used,
  total,
  label,
  warnAt = GAUGE_WARNING_RATIO,
  title,
  valueText,
}: MeterProps) {
  const ratio = total > 0 ? Math.min(1, Math.max(0, used / total)) : 0
  return (
    <div
      className={styles['meter']}
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={Math.min(used, total)}
      aria-valuetext={valueText}
      {...(title === undefined ? {} : { title })}
    >
      <span
        className={cx(styles['meterFill'], ratio >= warnAt && styles['meterWarning'])}
        style={{ width: `${(ratio * 100).toFixed(1)}%` }}
      />
    </div>
  )
}
