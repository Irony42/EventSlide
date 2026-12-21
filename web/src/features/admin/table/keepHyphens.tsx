import type { ReactNode } from 'react'
import styles from './TableFace.module.css'

/** A word with a hyphen between two letters: « Jean-Michel », « Marie-Claire ». */
const HYPHENATED = /(\S*\p{L}-\p{L}\S*)/u

/**
 * The text, with every hyphenated word kept on one line: a name that breaks at its hyphen reads as
 * two names (`Jean-` / `Michel`). A word too long for the box shrinks with the rest of the text,
 * down to the floor, rather than break.
 */
export const keepHyphens = (text: string): ReactNode =>
  text.split(HYPHENATED).map((part, at) =>
    at % 2 === 1 ? (
      <span key={at} className={styles['keep']}>
        {part}
      </span>
    ) : (
      part
    ),
  )
