import { useCallback, useState, type ReactNode } from 'react'
import { Button } from '../../../design-system/components/Button'
import { Dialog } from '../../../design-system/components/Dialog'
import { VisuallyHidden } from '../../../design-system/components/VisuallyHidden'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { useBackHold } from '../../../lib/useBackHold'
import styles from './BookPhoneCard.module.css'

export interface BookPhoneCardProps {
  /** The state of the book in a few words. */
  readonly title: string
  /** What the screen reader hears after it, without opening anything: version, pages, date, why it is out of date. */
  readonly announced: ReactNode
  /** Everything else the wide screen's card says and offers: the files, the printing help. */
  readonly children: ReactNode
}

/**
 * The finished book on a phone, in one line, so the page, the tabs and the main button keep the first screen
 * (spec 53): its state, and one button that opens the files and the printing help.
 */
export function BookPhoneCard({ title, announced, children }: BookPhoneCardProps) {
  const t = useTranslations()
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  useBackHold(open, close)
  return (
    <div className={styles['card']}>
      {/* Announced without moving focus: the book finishes while the host is elsewhere. */}
      <div className={styles['state']} role="status" aria-live="polite">
        <span>{title}</span>
        <VisuallyHidden as="div">{announced}</VisuallyHidden>
      </div>
      <Button variant="secondary" size="sm" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {t.admin.bookFilesOpen}
      </Button>
      <Dialog open={open} title={title} onClose={close}>
        <div className={styles['content']}>{children}</div>
      </Dialog>
    </div>
  )
}
