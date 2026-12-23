import { useEffect, useRef, type ReactNode } from 'react'
import { Button } from '../../../design-system/components/Button'
import { Dialog } from '../../../design-system/components/Dialog'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import styles from './BookBigView.module.css'

export interface BookBigViewProps {
  readonly open: boolean
  readonly onClose: () => void
  /** The viewer of the book: it takes all the room the window leaves. */
  readonly children: ReactNode
}

/**
 * « Voir en grand » (the atelier) and « Feuilleter en grand » (the editor): the book over the whole window, so
 * it is larger than the preview it was opened from at every size. The arrow keys turn it as soon as it is open,
 * Escape closes it.
 */
export function BookBigView({ open, onClose, children }: BookBigViewProps) {
  const t = useTranslations()
  const book = useRef<HTMLDivElement>(null)
  // The dialog's own effect (a child's, so it has run) put the focus on the cross: the book takes it, for the arrows.
  useEffect(() => {
    if (!open) return
    book.current?.querySelector<HTMLElement>('[aria-roledescription="carousel"]')?.focus()
  }, [open])

  return (
    <Dialog
      open={open}
      title={t.bookPage.previewLabel}
      onClose={onClose}
      className={styles['big']}
      footer={
        // The cross at the top is small and pale on a phone: a labelled button at the foot closes it as well.
        <Button variant="secondary" className={styles['close']} onClick={onClose}>
          {t.app.close}
        </Button>
      }
    >
      <div ref={book} className={styles['book']}>
        {children}
      </div>
    </Dialog>
  )
}
