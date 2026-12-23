import type { ReactNode } from 'react'
import { VisuallyHidden } from './VisuallyHidden'
import styles from './LearnMore.module.css'

export interface LearnMoreProps {
  /** The words of the control, "En savoir plus". */
  readonly summary: string
  /** What it says more about: several on one screen must not be told apart by their place alone. */
  readonly about: string
  readonly children: ReactNode
}

/** The rest of a help text, folded under the one sentence in view (spec 54, 5.6). A native `<details>`. */
export function LearnMore({ summary, about, children }: LearnMoreProps) {
  return (
    <details className={styles['more']}>
      <summary className={styles['summary']}>
        {summary}
        <VisuallyHidden>{` (${about})`}</VisuallyHidden>
      </summary>
      <p className={styles['text']}>{children}</p>
    </details>
  )
}
