import type { ReactNode, Ref } from 'react'
import { cx } from '../../../design-system/classNames'
import styles from './BookInspector.module.css'

export interface BookInspectorProps {
  /** The panel the host reads and acts in. Shut, it takes no room and the book keeps the whole width. */
  readonly open: boolean
  /** Which tab it answers (the tabs' `aria-controls` point at it). */
  /** `null` when there are no tabs to answer (a validated book): a plain panel. */
  readonly labelledBy: string | null
  readonly panelRef?: Ref<HTMLDivElement>
  readonly onFocusCapture?: (event: { target: EventTarget }) => void
  readonly className?: string | undefined
  readonly children: ReactNode
}

/**
 * The side panel of the editor (and of the full-page mode): about 300 px, to the right of the book, sliding in
 * when a photograph is touched and gone when it is let go. It only lays its content out; what the content is
 * (the photograph's sheet, the missions taken out) is the editor's.
 */
export function BookInspector({
  open,
  labelledBy,
  panelRef,
  onFocusCapture,
  className,
  children,
}: BookInspectorProps) {
  return (
    <div
      ref={panelRef}
      className={cx(styles['inspector'], open && styles['open'], className)}
      hidden={!open}
      onFocusCapture={onFocusCapture}
      id="book-panel"
      data-book-side
      {...(labelledBy === null ? {} : { role: 'tabpanel', 'aria-labelledby': labelledBy })}
    >
      {children}
    </div>
  )
}
