import { useCallback, useRef, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { LoadFailure, Pending } from '../../../design-system/components/Async'
import { cx } from '../../../design-system/classNames'
import { Button } from '../../../design-system/components/Button'
import { ConfirmDialog } from '../../../design-system/components/ConfirmDialog'
import { Notice } from '../../../design-system/components/Notice'
import { useToast } from '../../../design-system/components/useToast'
import type { ThemeAmbiance } from '../../../lib/api/dto'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { useEvent } from '../hooks/useEventData'
import {
  useAlbumBook,
  useCreateBookDraft,
  useDeleteAlbumBook,
  useRequestAlbumBook,
  type AlbumBookRead,
} from '../hooks/useAlbumBook'
import { BookBigView } from './BookBigView'
import { BookPhoneScreen } from './BookPhoneScreen'
import { phoneTabs } from './bookPhoneTabs'
import { useBookPhone } from './useBookPhone'
import { BookActions, BookEditEntry, BookState } from './BookBuild'
import { BookEditor, type EditorArrival } from './BookEditor'
import { BookSettings, type BookSettingGroupId } from './BookSettings'
import type { PageOpen } from './BookPageOpen'
import { BookViewer, type BookViewerFocus } from './BookViewer'
import {
  SHEET_WANTED,
  initialChoices,
  optionsOf,
  type BookChoices,
  type BookLimits,
  type LookAt,
} from './bookOptions'
import { outdatedReasons, settingsAsMade } from './bookOutdated'
import { useBookPreview } from './useBookPreview'
import type { OpenTarget } from './bookOpenTarget'
import styles from './BookPage.module.css'
import { useInsideEventLayout } from '../../../app/eventChrome'

/**
 * The photo book (spec 04, spec 26) on a page of its own: the settings on one side, the book itself on
 * the other, drawn from the plan the server makes with the code that makes the PDF.
 *
 * Audience: the host and the moderators, on a laptop or on a phone. Every setting changes the book
 * at once (debounced); the preview never scrolls away (pinned beside the settings, or on top of them
 * on a phone); the button that makes the book is always in reach. States no rule: what is possible
 * (every photograph, the printer version, the guest book) comes from the server's `offer` and the
 * album's counts, and its refusals are shown as the sentence for their code.
 */
export function BookPage() {
  const { slug = '' } = useParams<{ slug: string }>()
  // Keyed by the event: the settings are read once, when the page opens on an event.
  return <BookLoader key={slug} slug={slug} />
}

function BookLoader({ slug }: { readonly slug: string }) {
  const t = useTranslations()
  const event = useEvent(slug)
  const book = useAlbumBook(slug)
  const phone = useBookPhone()
  // Set when the draft was made on this screen: the editor says so once and opens on what was chosen.
  const [arrival, setArrival] = useState<EditorArrival | null>(null)

  if (event.error !== null || book.error !== null) {
    return (
      <div className={styles['page']}>
        <LoadFailure
          message={event.error ?? book.error ?? ''}
          onRetry={() => {
            event.reload()
            book.reload()
          }}
        />
      </div>
    )
  }
  if (event.data === null || book.data === null) {
    return (
      <div className={styles['page']}>
        <Pending label={t.app.loading} />
      </div>
    )
  }
  if (book.data === 'unsupported') {
    return (
      <div className={styles['page']}>
        <Notice tone="warning" variant="boxed">
          {t.bookPage.unsupported}
        </Notice>
      </div>
    )
  }
  // A draft takes the page: the settings are the book's automatic plan, the draft is the host's own (and the
  // settings' preview, a read of its own, is not asked for while the editor is open).
  if (book.data.draft !== null) {
    // One shape of tree for both: a screen that crosses the width (a device turned, a window narrowed) must not mount
    // another editor, or what was done can no longer be undone. A phone's screen is its own surface, fixed to the
    // window, so its wrapper takes no class: no container of the page around it.
    return (
      <div className={phone ? undefined : styles['page']}>
        <BookEditor
          slug={slug}
          book={book.data}
          arrival={arrival}
          onArrivalDone={() => setArrival(null)}
          reloadBook={book.reload}
        />
      </div>
    )
  }
  return (
    <Workspace
      slug={slug}
      event={{ name: event.data.name, ambiance: event.data.settings.theme.ambiance }}
      book={book.data}
      reload={book.reload}
      onDraft={(target) => setArrival({ target })}
    />
  )
}

interface WorkspaceProps {
  readonly slug: string
  readonly event: { readonly name: string; readonly ambiance: ThemeAmbiance }
  readonly book: Exclude<AlbumBookRead, 'unsupported'>
  readonly reload: () => void
  /** The draft is being opened from here, on `target` when one was chosen. */
  readonly onDraft: (target: OpenTarget | null) => void
}

function Workspace({ slug, event, book, reload, onDraft }: WorkspaceProps) {
  const t = useTranslations()
  const inside = useInsideEventLayout()
  const toast = useToast()
  const request = useRequestAlbumBook()
  const remove = useDeleteAlbumBook()
  const makeDraft = useCreateBookDraft()

  const limits: BookLimits = {
    photos: book.albumCounts.photos,
    messages: book.albumCounts.messages,
    maxPhotos: book.offer.maxPhotos,
    maxMessages: book.offer.maxMessages,
    printOffered: book.offer.printVersion,
  }
  const [choices, setChoices] = useState<BookChoices>(() =>
    initialChoices(book.status === 'none' ? null : book, event, limits.photos, limits.maxPhotos),
  )
  const [face, setFace] = useState(0)
  const [focus, setFocus] = useState<BookViewerFocus | undefined>(undefined)
  const [big, setBig] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const phone = useBookPhone()
  const [sheet, setSheet] = useState<BookSettingGroupId | null>(null)

  // The retouch and the printer version are drawn, not planned: they stay out of what the preview is asked.
  const { printVersion, autoRetouch, ...asked } = optionsOf(choices, limits)
  const preview = useBookPreview(slug, asked)

  const change = useCallback((patch: Partial<BookChoices>, look?: LookAt) => {
    setChoices((current) => ({ ...current, ...patch }))
    if (look !== undefined) {
      setFocus((current) => ({ nonce: (current?.nonce ?? 0) + 1, wanted: SHEET_WANTED[look] }))
    }
  }, [])

  const empty = preview.code === 'book.empty'
  const ready = !empty && choices.title.trim() !== ''

  const outdated =
    book.status === 'done'
      ? outdatedReasons({
          made: settingsAsMade(book.options, limits),
          shown: optionsOf(choices, limits),
          pagesEdited: false,
          // « Revenir au livre automatique » leaves the PDF of the pages edited by hand on the server.
          handPages: book.fromDraftRevision !== null && book.fromDraftRevision > 1,
          publishedSince: book.publishedSince,
          messagesSince: book.messagesSince,
        })
      : []

  const make = () => {
    if (!ready) return
    void request.run('request', slug, { ...asked, printVersion, autoRetouch }).then((result) => {
      if (!result.ok) {
        toast.show(result.message, { tone: 'danger' })
        return
      }
      reload()
    })
  }

  const submit = (submitted: FormEvent) => {
    submitted.preventDefault()
    make()
  }

  // A double click on a slow network must not ask for two drafts: the lock is a ref, set before any render.
  const drafting = useRef(false)
  const openDraft = (target: OpenTarget | null = null) => {
    if (!ready || drafting.current) return
    drafting.current = true
    onDraft(target)
    void makeDraft.run('draft', slug, { ...asked, printVersion, autoRetouch }).then((result) => {
      if (!result.ok) {
        drafting.current = false
        toast.show(result.message, { tone: 'danger' })
        // A draft that exists already (made in another tab) is opened all the same.
        reload()
        return
      }
      reload()
    })
  }

  const confirmDelete = () => {
    void remove.run('delete', slug).then((result) => {
      setDeleting(false)
      if (!result.ok) {
        toast.show(result.message, { tone: 'danger' })
        return
      }
      reload()
    })
  }

  const viewer = preview.preview

  const [openGroup, setOpenGroup] = useState<BookSettingGroupId | null>(
    book.status === 'done' ? null : 'style',
  )
  // Choosing on the preview opens the editor: offered while the same « Modifier page par page » is.
  const working = book.status === 'queued' || book.status === 'running'
  const canOpen = !working && ready
  const pageOpen: PageOpen | undefined = !canOpen
    ? undefined
    : {
        onOpen: (target) => openDraft(target),
        onOpenCover: () => (phone ? setSheet('cover') : setOpenGroup('cover')),
        printed: printVersion,
      }

  function settings(only?: BookSettingGroupId) {
    return (
      <BookSettings
        choices={choices}
        limits={limits}
        fromWall={book.status === 'none'}
        onChange={change}
        preview={viewer}
        only={only}
        // A book already made shows its five groups at once; choosing comes first otherwise.
        openGroup={openGroup}
        onOpenGroup={setOpenGroup}
        texts={
          <>
            <p className={styles['hint']}>{t.bookPage.groupTextsHint}</p>
            <BookEditEntry
              book={book}
              ready={ready}
              editing={makeDraft.busy}
              onEdit={() => openDraft()}
            />
          </>
        }
      />
    )
  }

  function book3d() {
    if (viewer !== null && !empty) {
      return (
        <BookViewer
          preview={viewer}
          face={face}
          onFace={setFace}
          focus={focus}
          settled={!preview.pending}
          strip={!phone}
          grouped={!phone}
          single={phone}
          pager={phone}
          open={pageOpen}
        />
      )
    }
    return (
      <div className={styles['placeholder']}>
        {empty ? (
          <p>{t.bookPage.empty}</p>
        ) : preview.error !== null ? (
          <>
            <Notice tone="danger" variant="boxed" role="alert">
              {t.bookPage.failed} {preview.error}
            </Notice>
            <Button variant="secondary" onClick={preview.retry}>
              {t.bookPage.retry}
            </Button>
          </>
        ) : (
          <p role="status">{t.bookPage.refreshing}</p>
        )}
      </div>
    )
  }

  const counts = (
    <>
      {viewer === null ? '' : t.bookPage.counts(viewer.pageCount, viewer.photoCount)}
      <span className={styles['busy']} role="status" aria-live="polite">
        {preview.pending && viewer !== null ? t.bookPage.refreshing : ''}
      </span>
    </>
  )
  const actions = (part?: 'main' | 'menu') => (
    <BookActions
      slug={slug}
      book={book}
      outdated={outdated}
      ready={ready}
      busy={request.busy}
      onRebuild={make}
      onEdit={() => openDraft()}
      onDelete={() => setDeleting(true)}
      part={part}
      extra={
        part === 'menu'
          ? [
              ...(viewer === null ? [] : [{ label: t.bookPage.big, onSelect: () => setBig(true) }]),
              { label: t.bookPage.groupPrint, onSelect: () => setSheet('print') },
            ]
          : undefined
      }
    />
  )
  const failedPreview =
    viewer !== null && !empty && preview.error !== null ? (
      <Notice tone="warning" variant="inline" role="alert">
        {t.bookPage.failed}{' '}
        <button type="button" className={styles['link']} onClick={preview.retry}>
          {t.bookPage.retry}
        </button>
      </Notice>
    ) : null
  const dialogs = (
    <>
      <BookBigView open={big} onClose={() => setBig(false)}>
        {viewer === null ? null : (
          <BookViewer
            preview={viewer}
            face={face}
            onFace={setFace}
            focus={focus}
            settled={!preview.pending}
            strip={false}
          />
        )}
      </BookBigView>

      <ConfirmDialog
        open={deleting}
        title={t.admin.bookDeleteTitle}
        description={t.admin.bookDeleteHint}
        confirmLabel={t.admin.bookDelete}
        busy={remove.busy}
        onConfirm={confirmDelete}
        onCancel={() => setDeleting(false)}
      />
    </>
  )

  if (phone) {
    const tabs = phoneTabs(t, true)
    const sheetLabel =
      sheet === 'print' ? t.bookPage.groupPrint : tabs.find((tab) => tab.id === sheet)?.label
    return (
      <form onSubmit={submit} noValidate>
        <BookPhoneScreen
          back={{ to: `/admin/events/${encodeURIComponent(slug)}`, label: t.bookPage.back }}
          title={t.admin.book}
          status={<p>{counts}</p>}
          actions={actions('menu')}
          top={
            <>
              <BookState slug={slug} book={book} outdated={outdated} compact />
              {failedPreview}
            </>
          }
          book={book3d()}
          note={!canOpen || viewer === null || empty ? undefined : <p>{t.bookPage.openHint}</p>}
          tabs={tabs}
          onTab={(id) => setSheet(tabs.find((tab) => tab.id === id)?.id ?? null)}
          sheet={
            sheet === null || sheetLabel === undefined
              ? null
              : {
                  id: sheet,
                  label: sheetLabel,
                  content: settings(sheet),
                }
          }
          onCloseSheet={() => setSheet(null)}
          primary={actions('main')}
        />
        {dialogs}
      </form>
    )
  }

  return (
    <div className={cx(styles['page'], styles['workspace'])}>
      <form className={styles['form']} onSubmit={submit} noValidate>
        <header className={styles['head']}>
          {/* Under the event's menu the way back is the menu's. */}
          {inside ? null : (
            <Link to={`/admin/events/${encodeURIComponent(slug)}`} className={styles['back']}>
              {t.bookPage.back}
            </Link>
          )}
          <h1 className={styles['title']}>{t.admin.book}</h1>
          <p className={styles['count']}>{counts}</p>
        </header>

        <div className={styles['grid']}>
          <div className={styles['settings']}>
            <BookState slug={slug} book={book} outdated={outdated} />
            {settings()}
          </div>

          {/* After the settings it submits, in the order read and tabbed; placed in the head on a wide page. */}
          <div className={styles['action']}>{actions()}</div>

          <section
            className={styles['preview']}
            aria-label={t.bookPage.previewLabel}
            aria-busy={preview.pending}
          >
            {viewer === null ? null : (
              <div className={styles['tools']}>
                <Button variant="secondary" size="sm" onClick={() => setBig(true)}>
                  {t.bookPage.big}
                </Button>
              </div>
            )}

            <div className={styles['stage']}>{book3d()}</div>

            {failedPreview}
            {!canOpen || viewer === null || empty ? null : (
              <p className={styles['note']}>{t.bookPage.openHint}</p>
            )}
            <p className={styles['note']}>{t.bookPage.previewNote}</p>
          </section>
        </div>
      </form>

      {dialogs}
    </div>
  )
}
