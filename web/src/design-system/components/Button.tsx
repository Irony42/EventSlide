import { forwardRef, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from 'react'
import { Spinner } from './Spinner'
import { cx } from '../classNames'
import styles from './Button.module.css'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'seal'
export type ButtonSize = 'sm' | 'md' | 'lg'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly variant?: ButtonVariant
  readonly size?: ButtonSize
  /** Full width. The guest surface is a single column, so its primary action always is. */
  readonly block?: boolean
  readonly loading?: boolean
  /** Beside the label; for `seal`, the glyph inside the seal. */
  readonly icon?: ReactNode
  /**
   * How much of the work is done, from 0 to 1, while `loading`. Only `seal` draws it: its edge
   * and its seal fill as the work goes. Without it, or while it is still 0, a `seal` that is loading
   * spins in its seal: a send that has not moved yet must still look alive.
   */
  readonly progress?: number | undefined
}

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value))

/**
 * The inside of a seal: the seal holding the glyph, then the label. A link that leads where a seal
 * button would act (a "Continuer" to the next step, a download) composes `button seal` from
 * Button.module.css and renders this, so both read the same.
 */
export function SealFace({
  icon,
  children,
}: {
  readonly icon: ReactNode
  readonly children: ReactNode
}) {
  return (
    <>
      <span className={styles['sealDisc']} aria-hidden="true">
        {icon}
      </span>
      <span className={styles['sealLabel']}>{children}</span>
    </>
  )
}

/**
 * The one button.
 *
 * `type="button"` by default: an unspecified button inside a form submits it, which is
 * how a "remove this photo" control ends up sending the whole queue.
 *
 * `seal` is the guest's send action: a gradient edge in the event's colour and a seal at the
 * start, rather than a slab of colour, so it belongs with the rings and rules of the guest
 * page. With nothing to send it stays at full strength, drawn as waiting (a neutral edge, a
 * dotted seal), not faded like a broken control.
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'secondary',
    size = 'md',
    block = false,
    loading = false,
    icon,
    progress,
    disabled,
    className,
    style,
    children,
    type = 'button',
    ...rest
  },
  ref,
) {
  const classes = cx(
    styles['button'],
    styles[variant],
    styles[size],
    block && styles['block'],
    className,
  )
  // aria-busy says the control is working, and the label stays its accessible name: the
  // spinner sits beside it and never replaces it. `disabled` while loading stops a second
  // press, and a disabled button is out of the tab order, so focus is not kept either.
  const shared = {
    ...rest,
    ref,
    type,
    className: classes,
    'aria-busy': loading || undefined,
    disabled: disabled === true || loading,
  }

  if (variant !== 'seal') {
    return (
      <button {...shared} style={style}>
        {loading ? <Spinner size="sm" /> : icon}
        {children}
      </button>
    )
  }

  const measured = loading && progress !== undefined
  return (
    <button
      {...shared}
      data-progress={measured || undefined}
      // The share done is the one value computed here; the stylesheet draws it.
      style={
        measured
          ? ({ ...style, '--button-progress': `${clamp01(progress) * 100}%` } as CSSProperties)
          : style
      }
    >
      <span className={styles['sealDisc']} aria-hidden="true">
        {loading && !(measured && progress > 0) ? <Spinner size="sm" /> : icon}
      </span>
      <span className={styles['sealLabel']}>{children}</span>
    </button>
  )
})
