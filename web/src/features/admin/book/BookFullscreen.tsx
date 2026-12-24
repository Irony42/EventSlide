import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Button } from '../../../design-system/components/Button'
import { cx } from '../../../design-system/classNames'
import type { BookPreviewDto } from '../../../lib/api/dto'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { RedoIcon, UndoIcon } from './BookHistoryIcons'
import { ExitIcon, PagesIcon } from './BookFsIcons'
import { BookFsToolbar } from './BookFsToolbar'
import type { BookPhotoSheetProps } from './BookPhotoSheet'
import type { PageEdit, ProofLevel } from './BookPageEdit'
import { BookViewer } from './BookViewer'
import styles from './BookFullscreen.module.css'

/** The strip of miniatures shows while the pointer is within this many pixels of the foot of the book. */
const FILM_ZONE_PX = 72

export interface BookFullscreenProps {
  readonly preview: BookPreviewDto
  readonly face: number
  readonly onFace: (face: number) => void
  readonly settled: boolean
  readonly edit: PageEdit | undefined
  readonly pageMarks: ReadonlyMap<string, ProofLevel>
  readonly overflowKeys: ReadonlySet<string>
  /** « Brouillon · 18 pages · 15 photos · style Magazine ». */
  readonly info: string
  readonly canUndo: boolean
  readonly canRedo: boolean
  readonly saving: boolean
  readonly onUndo: () => void
  readonly onRedo: () => void
  readonly validateDisabled: boolean
  readonly validateWhy: string | null
  readonly onValidate: () => void
  /** What the page under this one says and that cannot wait for the way out (a text not saved), `null` for nothing. */
  readonly notice: ReactNode
  /** The sheet's props for the photograph touched (the toolbar's own), `null` when none is. */
  readonly sheet: BookPhotoSheetProps | null
  /** True once, when the photograph was chosen with the keyboard: its tools take the focus. */
  readonly claimFocus: () => boolean
  readonly hiddenMissions: readonly { readonly id: string; readonly prompt: string }[]
  readonly onRestoreMission: (id: string) => void
  /** The drawer of the photographs left out, already told whether it is out. */
  readonly tray: ReactNode
  readonly onExit: () => void
}

/**
 * The immersive editor (direction B of the 20/12 mock-ups): the book and nothing else. A bar on top, the spread as
 * large as the screen allows, the touched photograph's tools floating by it, and the strip of pages out of sight
 * until asked. It covers the viewport (the browser's own full screen too, where it is allowed) and holds no state of
 * the book: the editor owns the face, the selection and every operation, so leaving gives back the same page.
 */
export function BookFullscreen(props: BookFullscreenProps) {
  const { preview, sheet } = props
  const t = useTranslations()
  const e = t.bookEditor
  const rootRef = useRef<HTMLDivElement>(null)
  const [reading, setReading] = useState(false)
  const [pages, setPages] = useState(false)
  const [near, setNear] = useState(false)
  const [focused, setFocused] = useState(false)
  const [label, setLabel] = useState('')
  const [missionsOpen, setMissionsOpen] = useState(false)
  const { onExit } = props

  // The browser's full screen where it exists (the page itself, so the toasts stay in sight); the overlay alone
  // otherwise. Leaving the browser's full screen by Escape or F11 leaves the mode too.
  useEffect(() => {
    const doc = document
    let entered = false
    let cancelled = false
    const root = doc.documentElement
    void Promise.resolve(root.requestFullscreen?.())
      .then(() => {
        entered = doc.fullscreenElement === root
        if (!entered) return
        // The mode was left before the browser answered: the browser's full screen goes with it.
        if (cancelled) {
          entered = false
          void doc.exitFullscreen().catch(() => undefined)
          return
        }
        // Where the page may hold Escape (Chrome), it is the page that decides what it closes first.
        void (
          navigator as Navigator & { keyboard?: { lock?: (k: string[]) => Promise<void> } }
        ).keyboard
          ?.lock?.(['Escape'])
          ?.catch(() => undefined)
      })
      .catch(() => undefined)
    const onChange = (): void => {
      if (entered && doc.fullscreenElement === null) {
        entered = false
        onExit()
      }
    }
    doc.addEventListener('fullscreenchange', onChange)
    return () => {
      cancelled = true
      doc.removeEventListener('fullscreenchange', onChange)
      if (entered && doc.fullscreenElement !== null)
        void doc.exitFullscreen().catch(() => undefined)
      ;(navigator as Navigator & { keyboard?: { unlock?: () => void } }).keyboard?.unlock?.()
    }
  }, [onExit])

  useEffect(() => rootRef.current?.focus(), [])

  const onMove = useCallback((event: React.PointerEvent<HTMLElement>): void => {
    // A finger has no hover: a tap near the foot must not pull the strip up under the toolbar.
    if (event.pointerType !== 'mouse') return
    const rect = event.currentTarget.getBoundingClientRect()
    const inFilm = (event.target as Element).closest('[data-part="strip"]') !== null
    setNear(inFilm || event.clientY >= rect.bottom - FILM_ZONE_PX)
  }, [])

  const filmOpen = pages || near || focused

  return createPortal(
    <div
      ref={rootRef}
      className={styles['root']}
      role="group"
      aria-label={t.admin.book}
      tabIndex={-1}
      data-book-fullscreen
    >
      <header className={styles['bar']}>
        <Button
          variant="secondary"
          className={styles['quit']}
          onClick={onExit}
          aria-label={e.fsExit}
        >
          <span className={styles['glyph']}>
            <ExitIcon />
          </span>
          <span className={styles['quitLabel']}>{e.fsExit}</span>
        </Button>
        <p className={styles['info']} role="status">
          <strong>{label}</strong>
          <span className={styles['rest']}> · {props.info}</span>
        </p>
        <div className={styles['actions']}>
          <div className={styles['modes']} role="group" aria-label={e.fsModes}>
            <button
              type="button"
              className={styles['mode']}
              aria-pressed={!reading}
              onClick={() => setReading(false)}
            >
              {e.fsEdit}
            </button>
            <button
              type="button"
              className={styles['mode']}
              aria-pressed={reading}
              onClick={() => setReading(true)}
            >
              {e.fsBrowse}
            </button>
          </div>
          {props.hiddenMissions.length > 0 && !reading ? (
            <div className={styles['missions']}>
              <button
                type="button"
                className={styles['plain']}
                aria-expanded={missionsOpen}
                onClick={() => setMissionsOpen((now) => !now)}
              >
                {e.fsMissions} ({props.hiddenMissions.length})
              </button>
              {missionsOpen ? (
                <ul className={styles['missionList']}>
                  {props.hiddenMissions.map((hidden) => (
                    <li key={hidden.id}>
                      <span>{hidden.prompt}</span>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={props.saving}
                        onClick={() => props.onRestoreMission(hidden.id)}
                      >
                        {e.restoreMission}
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
          <button
            type="button"
            className={styles['icon']}
            onClick={props.onUndo}
            disabled={!props.canUndo || props.saving}
            aria-label={e.undo}
            title={e.undo}
          >
            <UndoIcon />
          </button>
          <button
            type="button"
            className={styles['icon']}
            onClick={props.onRedo}
            disabled={!props.canRedo || props.saving}
            aria-label={e.redo}
            title={e.redo}
          >
            <RedoIcon />
          </button>
          <button
            type="button"
            className={cx(styles['plain'], styles['pagesButton'])}
            aria-pressed={pages}
            aria-label={e.fsPages}
            onClick={() => setPages((now) => !now)}
          >
            <span className={styles['glyph']}>
              <PagesIcon />
            </span>
            <span className={styles['pagesLabel']}>{e.fsPages}</span>
          </button>
          <Button
            variant="primary"
            disabled={props.validateDisabled}
            onClick={props.onValidate}
            title={props.validateWhy ?? undefined}
          >
            {e.validate}
          </Button>
        </div>
      </header>
      {props.notice === null ? null : <div className={styles['notice']}>{props.notice}</div>}

      <div
        className={styles['book']}
        onPointerMove={onMove}
        onPointerLeave={() => setNear(false)}
        onFocusCapture={(event) =>
          setFocused((event.target as Element).closest('[data-part="strip"]') !== null)
        }
        onBlurCapture={() => setFocused(false)}
      >
        <BookViewer
          preview={preview}
          face={props.face}
          onFace={props.onFace}
          settled={props.settled}
          strip
          immersive
          stripOpen={filmOpen}
          onSpreadLabel={setLabel}
          edit={reading ? undefined : props.edit}
          pageMarks={props.pageMarks}
          overflowKeys={props.overflowKeys}
          overlay={
            reading || sheet === null ? null : (
              <BookFsToolbar
                key={`${sheet.place.photo.id}-${sheet.place.pageId}`}
                sheet={sheet}
                claimFocus={props.claimFocus}
                face={props.face}
              />
            )
          }
        />
        {reading ? null : props.tray}
      </div>
    </div>,
    document.body,
  )
}
