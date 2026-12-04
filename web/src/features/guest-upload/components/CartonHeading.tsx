import type { ReactNode, RefObject } from 'react'
import { Eyebrow } from '../../../design-system/components/Eyebrow'
import styles from './CartonHeading.module.css'

export interface CartonHeadingProps {
  /** The heading's name, read as it always was ("Vos envois"). */
  readonly name: string
  /** Drawn as the eyebrow over it; the name itself when absent. */
  readonly eyebrow?: string | undefined
  /** The title, so "see my uploads" can send focus to it (it is made focusable by a script only). */
  readonly headingRef?: RefObject<HTMLHeadingElement | null> | undefined
  /** What is drawn under the eyebrow, when the card has a line of its own (the guestbook's question). */
  readonly children?: ReactNode
}

/**
 * The head of a card of the guest's screen in the carton's vocabulary (spec 42): the title is an
 * `h2` that keeps its accessible name and is set apart from the eye, and what is drawn is the
 * eyebrow, hidden from assistive technology so the title is not read twice.
 */
export function CartonHeading({ name, eyebrow, headingRef, children }: CartonHeadingProps) {
  return (
    <div className={styles['head']}>
      <h2
        ref={headingRef}
        tabIndex={headingRef === undefined ? undefined : -1}
        className="visually-hidden"
      >
        {name}
      </h2>
      <div className={styles['eyebrow']} aria-hidden="true">
        <Eyebrow>{eyebrow ?? name}</Eyebrow>
      </div>
      {children}
    </div>
  )
}
