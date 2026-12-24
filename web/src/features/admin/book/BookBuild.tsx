import { Fragment } from 'react'
import { Button } from '../../../design-system/components/Button'
import buttonStyles from '../../../design-system/components/Button.module.css'
import { cx } from '../../../design-system/classNames'
import type { AlbumBookDto } from '../../../lib/api/dto'
import { formatDateTime, formatWhen } from '../../../lib/format'
import { useLocale, useTranslations } from '../../../lib/i18n/useTranslations'
import { useApi } from '../../../lib/useApi'
import { BookFiles } from './BookFiles'
import { BookMoreMenu, type BookMoreAction } from './BookMoreMenu'
import type { StoredBook } from './bookOptions'
import { BookOutdatedNote } from './BookOutdatedNote'
import { BookPhoneFiles, BookPhoneState } from './BookPhoneCard'
import phoneStyles from './BookPhoneCard.module.css'
import type { OutdatedReason } from './bookOutdated'
import styles from './BookBuild.module.css'

const storedOf = (book: AlbumBookDto): StoredBook | null => (book.status === 'none' ? null : book)

export interface BookStateProps {
  readonly slug: string
  /** The server's last word on the book, `none` when none was ever asked for. */
  readonly book: AlbumBookDto
  /** Why the finished PDF is not the book on screen; empty when it is. */
  readonly outdated: readonly OutdatedReason[]
  /** A phone says a finished book in one line, its files behind a button (spec 53). */
  readonly compact?: boolean
}

/**
 * What the server says about the book, at the top of the settings: queued, running, failed, stale, or the
 * ready card with its style, its version, its hour and its files. The server counts no pages while it works,
 * so there is no bar and no percentage, only a sentence and the promise that the page can be left.
 */
export function BookState({ slug, book, outdated, compact = false }: BookStateProps) {
  const t = useTranslations()
  const { locale } = useLocale()
  const asked = storedOf(book)
  const working = asked !== null && (asked.status === 'queued' || asked.status === 'running')
  const done = asked !== null && asked.status === 'done'

  let title = ''
  let detail: readonly string[] = []
  if (asked !== null && working) {
    title = asked.status === 'queued' ? t.bookPage.queued : t.bookPage.running
    detail = [t.bookPage.workingNote]
  } else if (asked !== null && asked.status === 'stale') {
    title = t.admin.bookStale
  } else if (asked !== null && asked.status === 'failed') {
    title = asked.failureCode === 'tooLarge' ? t.admin.bookFailedTooLarge : t.admin.bookFailed
  } else if (asked !== null && done) {
    const until = asked.expiresAt === null ? null : formatDateTime(asked.expiresAt, locale)
    const when = formatWhen(asked.doneAt ?? asked.requestedAt, locale)
    const photos = asked.photoCount ?? 0
    title = t.admin.bookReadyTitle(t.admin.bookStyleNames[asked.options.style])
    detail = [
      when === null ? '' : t.admin.bookReadyMade(asked.version, when.kind, when.day, when.time),
      t.admin.bookReadyContents(
        asked.pageCount ?? 0,
        photos,
        asked.options.selection.kind === 'best' && asked.albumCounts.photos > photos
          ? asked.albumCounts.photos
          : null,
      ),
      until === null ? '' : t.admin.bookReadyUntil(until),
    ].filter((sentence) => sentence !== '')
  }

  const sentences = detail.map((sentence) => <Fragment key={sentence}>{sentence} </Fragment>)

  // A phone says a finished book in one line. It is the same live region as before: one mounted with its words in it
  // is not announced, and the book finishes while the host is elsewhere.
  const oneLine = compact && asked !== null && done
  const lineTitle = outdated.length === 0 ? title : t.admin.bookOutdated
  const files =
    asked !== null && done ? (
      <BookFiles slug={slug} book={asked} screenLabel={t.admin.bookFileScreen} />
    ) : null
  const card = title === '' ? undefined : styles['card']

  return (
    <div className={oneLine ? undefined : styles['state']}>
      <div className={oneLine ? phoneStyles['card'] : card}>
        {/* Announced without moving focus: the book finishes while the host is elsewhere. */}
        <div
          className={oneLine ? phoneStyles['state'] : styles['status']}
          role="status"
          aria-live="polite"
        >
          {oneLine ? (
            <BookPhoneState
              title={lineTitle}
              announced={
                <>
                  {sentences}
                  <BookOutdatedNote reasons={outdated} />
                </>
              }
            />
          ) : (
            <>
              {title === '' ? null : <span className={styles['statusTitle']}>{title}</span>}
              {detail.length === 0 ? null : <span>{sentences}</span>}
            </>
          )}
        </div>
        {oneLine ? (
          <BookPhoneFiles title={lineTitle}>
            {detail.length === 0 ? null : <p>{sentences}</p>}
            <BookOutdatedNote reasons={outdated} />
            {files}
          </BookPhoneFiles>
        ) : (
          files
        )}
      </div>
      {oneLine ? null : <BookOutdatedNote reasons={outdated} />}
    </div>
  )
}

export interface BookActionsProps {
  readonly slug: string
  readonly book: AlbumBookDto
  readonly outdated: readonly OutdatedReason[]
  /** Whether the settings describe a book that can be made (a title, something published). */
  readonly ready: boolean
  readonly busy: boolean
  /** « Refaire le livre » from the « … » menu, when the main button is the download. */
  readonly onRebuild: () => void
  /** « Modifier page par page » from the « … » menu too. */
  readonly onEdit: () => void
  readonly onDelete: () => void
  /** A phone puts the menu in its head and the button at its foot (spec 53, P17); both without it. */
  readonly part?: 'main' | 'menu' | undefined
  /** Entries of the screen's own, added to the menu. */
  readonly extra?: readonly BookMoreAction[] | undefined
}

/**
 * The page's one main button (in the head on a wide page, a pinned bar on a phone): the main gesture (download an up-to-date book, otherwise ask for one) and
 * the « … » menu with the rest.
 */
export function BookActions({
  slug,
  book,
  outdated,
  ready,
  busy,
  onRebuild,
  onEdit,
  onDelete,
  part,
  extra = [],
}: BookActionsProps) {
  const t = useTranslations()
  const api = useApi()
  const asked = storedOf(book)
  const working = asked !== null && (asked.status === 'queued' || asked.status === 'running')
  const done = asked !== null && asked.status === 'done'
  const current = done && outdated.length === 0

  let label = t.admin.bookCreate
  if (asked !== null && asked.status === 'stale') label = t.admin.bookRecreate
  else if (done) label = t.admin.bookRebuild

  const more: readonly BookMoreAction[] = [
    { label: t.bookEditor.open, onSelect: onEdit, disabled: !ready || working },
    ...(current
      ? [{ label: t.admin.bookRebuild, onSelect: onRebuild, disabled: !ready || busy }]
      : []),
    ...(done ? [{ label: t.admin.bookDelete, onSelect: onDelete }] : []),
    ...extra,
  ]
  // A menu of nothing but greyed entries says nothing: it is left out.
  const menu = more.some((action) => action.disabled !== true) ? (
    <BookMoreMenu actions={more} />
  ) : null
  if (part === 'menu') return menu

  return (
    <div className={styles['actions']}>
      {current ? (
        <a
          className={cx(
            buttonStyles['button'],
            buttonStyles['primary'],
            buttonStyles['md'],
            styles['main'],
          )}
          href={api.albumBookUrl(slug)}
          download
        >
          {t.admin.bookDownload}
        </a>
      ) : (
        <Button type="submit" variant="primary" loading={busy} disabled={working || !ready}>
          {label}
        </Button>
      )}
      {part === 'main' ? null : menu}
    </div>
  )
}

export interface BookEditEntryProps {
  readonly book: AlbumBookDto
  readonly ready: boolean
  readonly editing: boolean
  /** Make the host's draft from the settings and open it. */
  readonly onEdit: () => void
}

/** The way into the page-by-page editor, in the « Textes » group. */
export function BookEditEntry({ book, ready, editing, onEdit }: BookEditEntryProps) {
  const t = useTranslations()
  const asked = storedOf(book)
  const working = asked !== null && (asked.status === 'queued' || asked.status === 'running')
  return (
    <div className={styles['entry']}>
      <Button variant="secondary" loading={editing} disabled={working || !ready} onClick={onEdit}>
        {t.bookEditor.open}
      </Button>
      {working || !ready ? null : <p className={styles['hint']}>{t.admin.bookFormNote}</p>}
    </div>
  )
}
