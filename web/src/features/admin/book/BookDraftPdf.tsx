import { useTranslations } from '../../../lib/i18n/useTranslations'
import { Downloads } from '../AlbumBookPanel'
import type { BookDraftDto } from '../../../lib/api/dto'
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
  })
  return (
    <div className={styles['pdf']}>
      <Downloads
        book={book}
        slug={slug}
        {...(book.version > 0 ? { screenLabel: t.admin.bookVersionDownload(book.version) } : {})}
      />
      <BookOutdatedNote reasons={reasons} />
    </div>
  )
}
