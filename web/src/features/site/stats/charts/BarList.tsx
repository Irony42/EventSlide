import { useLocale } from '../../../../lib/i18n/useTranslations'
import { cx } from '../../../../design-system/classNames'
import styles from './charts.module.css'

export interface BarRow {
  readonly key: string
  readonly label: string
  readonly value: number
}

export interface BarListProps {
  readonly rows: readonly BarRow[]
  /** A count as text. Defaults to the locale's number format. */
  readonly formatValue?: (value: number) => string
  /** Hide the share of the total after each value. */
  readonly hideShare?: boolean
  /** Hatched bars: a figure that is not counted yet. */
  readonly hatched?: boolean
  /** The tooltip of a row, in the reader's own punctuation. Defaults to "label : value (share)". */
  readonly tooltip?: (label: string, value: string, share: string | null) => string
}

/**
 * A horizontal bar per row, longest first as given (spec 44): label, bar scaled to the largest row, value
 * and its share of the total. Single series, so the bars take `--accent`. A list, so a screen reader hears
 * "label, value" for each row; each row has a tooltip with the same words.
 */
export function BarList({
  rows,
  formatValue,
  hideShare = false,
  hatched = false,
  tooltip,
}: BarListProps) {
  const { locale } = useLocale()
  const numbers = new Intl.NumberFormat(locale)
  const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 })
  const show = formatValue ?? ((value: number) => numbers.format(value))
  const total = rows.reduce((sum, row) => sum + row.value, 0)
  const largest = Math.max(0, ...rows.map((row) => row.value))

  return (
    <ul className={cx(styles['bars'], hatched && styles['hatched'])}>
      {rows.map((row) => {
        const share = total > 0 ? row.value / total : 0
        const shareText = hideShare ? null : percent.format(share)
        const title =
          tooltip === undefined
            ? `${row.label} : ${show(row.value)}${shareText === null ? '' : ` (${shareText})`}`
            : tooltip(row.label, show(row.value), shareText)
        return (
          <li key={row.key} className={styles['bar']} title={title}>
            <span className={styles['barLabel']}>{row.label}</span>
            <span className={styles['barTrack']}>
              <span
                className={styles['barFill']}
                style={{ width: `${largest > 0 ? (row.value / largest) * 100 : 0}%` }}
              />
            </span>
            <span className={styles['barValue']}>
              {show(row.value)}
              {hideShare ? null : (
                <span className={styles['barShare']}>{percent.format(share)}</span>
              )}
            </span>
          </li>
        )
      })}
    </ul>
  )
}
