import type { BookDraftDto } from '../../../lib/api/dto'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { Downloads } from '../AlbumBookPanel'
import type { BookLimits, StoredBook } from './bookOptions'
import { outdatedReasons, pagesEditedSince, settingsAsMade } from './bookOutdated'
import { BookOutdatedNote } from './BookOutdatedNote'
import styles from './BookDraftPdf.module.css'

export interface BookDraftPdfProps {
  readonly slug: string
  /** A finished book: its files stay on the server while the draft is open. */
  readonly book: StoredBook
  readonly draft: BookDraftDto
  readonly limits: BookLimits
}

/** The validated PDF, still within reach while the draft is edited, and what it does not have yet (spec 53, P4). */
export function BookDraftPdf({ slug, book, draft, limits }: BookDraftPdfProps) {
  const t = useTranslations()
  const reasons = outdatedReasons({
    made: settingsAsMade(book.options, limits),
    shown: settingsAsMade(draft.options, limits),
    pagesEdited: pagesEditedSince(book, draft),
    publishedSince: book.publishedSince,
    messagesSince: book.messagesSince,
  })
  const label = book.version > 0 ? t.admin.bookVersionDownload(book.version) : t.admin.bookDownload
  return (
    <div className={styles['pdf']}>
      {book.files?.printInterior === undefined ? (
        <Downloads book={book} slug={slug} screenLabel={label} />
      ) : (
        // Three files stacked would push the book off a phone's screen: they unfold when asked.
        <details className={styles['files']}>
          <summary>{label}</summary>
          <Downloads book={book} slug={slug} screenLabel={t.admin.bookFileScreen} />
        </details>
      )}
      <BookOutdatedNote reasons={reasons} />
    </div>
  )
}
