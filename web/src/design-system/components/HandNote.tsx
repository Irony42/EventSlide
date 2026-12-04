import type { ReactNode } from 'react'
import { cx } from '../classNames'
import styles from './HandNote.module.css'

export interface HandNoteProps {
  /** A person's own words: printed as a text node, never translated and never markup. */
  readonly children: ReactNode
  /** `md` on a phone's card, `xl` on the projected wall. */
  readonly size?: 'md' | 'xl'
  /** The language the quote mark follows (`quotes: auto`): the host's own language, not the viewer's. */
  readonly lang?: string | undefined
  readonly className?: string | undefined
}

/**
 * A word written by hand (spec 42): the italic of the carton's face, under an opening quote. The
 * quote is drawn by CSS (`open-quote`, `quotes: auto`, the language the page already carries, as the
 * wall's guestbook card does) and given an empty alternative, so a screen reader reads the words
 * and no mark.
 */
export function HandNote({ children, size = 'md', lang, className }: HandNoteProps) {
  return (
    <p lang={lang} className={cx(styles['note'], size === 'xl' && styles['xl'], className)}>
      {children}
    </p>
  )
}
