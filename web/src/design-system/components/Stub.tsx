import { cx } from '../classNames'
import styles from './Stub.module.css'

export interface StubProps {
  /** One string a line, the first the one that matters (it is set heavier). */
  readonly lines: readonly string[]
  /**
   * `list` (the default) when the lines are items of the same kind, as a reply's recap is: a `ul`.
   * `paragraph` when they are sentences read one after the other: a `p` each.
   */
  readonly as?: 'list' | 'paragraph'
  readonly className?: string | undefined
}

/**
 * The stub torn from the card (spec 42): a dashed edge, the lines centred. What a guest keeps of
 * what they just did: their reply, a word they left.
 */
export function Stub({ lines, as = 'list', className }: StubProps) {
  if (as === 'paragraph') {
    return (
      <div className={cx(styles['stub'], className)}>
        {lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
    )
  }
  return (
    <ul className={cx(styles['stub'], styles['list'], className)}>
      {lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  )
}
