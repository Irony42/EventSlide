import { Notice } from '../../../design-system/components/Notice'
import { BOOK_PRINT_MAX_PAGES } from '../../../lib/bookStyle'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { Downloads } from '../AlbumBookPanel'
import type { StoredBook } from './bookOptions'
import styles from './BookFiles.module.css'

export interface BookFilesProps {
  readonly slug: string
  /** A finished book. */
  readonly book: StoredBook
  readonly screenLabel?: string | undefined
}

/**
 * The files of a finished book, and how to have it printed beside the printer's ones: the ready card and the
 * editor's own state of a validated book say the same.
 */
export function BookFiles({ slug, book, screenLabel }: BookFilesProps) {
  const t = useTranslations()
  return (
    <>
      <Downloads book={book} slug={slug} {...(screenLabel === undefined ? {} : { screenLabel })} />

      {book.printSkipped !== null ? (
        <Notice tone="warning" variant="boxed">
          {book.printSkipped === 'tooManyPages'
            ? t.admin.bookPrintSkippedTooManyPages(book.pageCount ?? 0, BOOK_PRINT_MAX_PAGES)
            : t.admin.bookPrintSkippedTooLarge}
        </Notice>
      ) : null}

      {book.options.printVersion && book.files?.printInterior ? (
        <details className={styles['help']}>
          <summary>{t.admin.bookHelpLink}</summary>
          <p>{t.admin.bookHelpIntro}</p>
          <ol>
            <li>{t.admin.bookHelpStep1}</li>
            <li>{t.admin.bookHelpStep2}</li>
            <li>{t.admin.bookHelpStep3}</li>
          </ol>
        </details>
      ) : null}
    </>
  )
}
